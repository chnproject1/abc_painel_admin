import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";
import { garantirLinkApp } from "@/lib/app-link";

/**
 * Música INCLUÍDA no abcPremium — sem pagamento, pedida pelo quiz em modo app.
 *   GET  ?email=  → { premium, usadas, limite, restantes }
 *   POST { email, id, name, estilo, letra, suno_task_id?, song_id?, pais?, ip? }
 *        → { ok: true, restantes } | { ok: false, motivo: "sem_premium" | "limite" | "dados" | "id_em_uso" }
 *
 * Quem chama é a função /api/app-cancion do funil V3, DEPOIS de conferir o passe
 * assinado do app (o e-mail vem do passe, nunca da tela). Header x-app-secret.
 *
 * O pedido nasce em PedidoEs como qualquer música (é dali que o n8n produz e o app
 * lista): pago, valor 0, canal "premium". O limite do mês é a contagem dessas linhas.
 * Produção: o mesmo fluxo da venda da frente (ES_N8N_WEBHOOK_URL). Se o disparo
 * falhar, o reprocessamento automático (/api/es/reprocessar) pega em 30 min.
 */
export const dynamic = "force-dynamic";
const LIMITE_MES = 15;

async function situacao(email: string) {
  const c = await prisma.appCliente.findUnique({ where: { email } });
  /* mesma regra do app (eu.mjs): ativa e dentro do período pago; sem data = vale até cancelar */
  const premium = !!c && c.premium_status === "ativa" && (!c.premium_ate || c.premium_ate > new Date());
  if (!premium) return { premium: false, usadas: 0, limite: LIMITE_MES, restantes: 0 };
  /* o mês da assinatura (do último vencimento ao próximo); sem data, o mês do calendário */
  const agora = new Date();
  let inicio = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1));
  if (c!.premium_ate) { inicio = new Date(c!.premium_ate); inicio.setUTCMonth(inicio.getUTCMonth() - 1); }
  const usadas = await prisma.pedidoEs.count({
    where: { email: { equals: email, mode: "insensitive" }, canal: "premium", criado_em: { gte: inicio } },
  });
  return { premium: true, usadas, limite: LIMITE_MES, restantes: Math.max(0, LIMITE_MES - usadas) };
}

export async function GET(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const email = emailLimpo(req.nextUrl.searchParams.get("email"));
  if (!email.includes("@")) return NextResponse.json({ error: "email" }, { status: 400 });
  return NextResponse.json(await situacao(email));
}

async function dispararProducao(id: string): Promise<string> {
  const url = process.env.ES_N8N_WEBHOOK_URL || process.env.US_N8N_WEBHOOK_URL;
  if (!url) return "sem_url";
  try {
    const r = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pedido_id: id, payment_id: id, tipo: "principal" }),
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? "disparado" : `n8n_${r.status}`;
  } catch (e: any) { return "erro: " + (e?.message ?? "rede"); }
}

export async function POST(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const b = await req.json().catch(() => ({}));
  const email = emailLimpo(b.email);
  const id = String(b.id ?? "").trim();
  const nome = String(b.name ?? "").trim().slice(0, 80);
  const letra = String(b.letra ?? "").slice(0, 5000);
  if (!email.includes("@") || !/^[A-Za-z0-9_-]{6,80}$/.test(id) || !nome || !letra.trim()) {
    return NextResponse.json({ ok: false, motivo: "dados" }, { status: 400 });
  }

  /* Dois toques no botão (ou um reenvio de rede) chegam com o MESMO id: não cria
     nem dispara de novo. Id de outro pedido qualquer: recusa. */
  const existente = await prisma.pedidoEs.findUnique({ where: { id }, select: { canal: true, email: true } });
  if (existente) {
    const meu = existente.canal === "premium" && existente.email.trim().toLowerCase() === email;
    if (!meu) return NextResponse.json({ ok: false, motivo: "id_em_uso" }, { status: 409 });
    return NextResponse.json({ ok: true, repetido: true, restantes: (await situacao(email)).restantes });
  }

  const s = await situacao(email);
  if (!s.premium) return NextResponse.json({ ok: false, motivo: "sem_premium" }, { status: 403 });
  if (s.restantes <= 0) return NextResponse.json({ ok: false, motivo: "limite", limite: s.limite }, { status: 403 });

  const txt = (v: unknown, n: number) => { const t = String(v ?? "").trim().slice(0, n); return t || null; };
  await prisma.pedidoEs.create({
    data: {
      id, nome, email, letra,
      plano: "silver", status: "pago", valor: 0, data_pedido: new Date(),
      idioma: "es", pais: txt(b.pais, 10) || "LATAM", estilo: txt(b.estilo, 60), ip: txt(b.ip, 60),
      funil: "abc-es-v3", canal: "premium",
      /* a música da prévia (já gravada na Suno): o n8n entrega essa, sem gerar outra */
      suno_task_id: txt(b.suno_task_id, 80), song_id: txt(b.song_id, 80),
      /* sem ofertas depois: o funil já nasce fechado */
      up1_status: "recusado", up2_status: "recusado", ds_status: "recusado",
    },
  });
  await garantirLinkApp(id);
  const disparo = await dispararProducao(id);
  if (disparo !== "disparado") console.error("[app/cancion] produção não disparada (o reprocesso pega em 30 min):", id, disparo);
  return NextResponse.json({ ok: true, restantes: s.restantes - 1, disparo });
}
