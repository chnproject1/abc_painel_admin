import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Lembrete de criar a conta no app — para quem comprou pelo quiz V3 e ainda não criou a senha.
 *
 *   POST /api/es/app/lembrete                     header x-callback-secret
 *   POST /api/es/app/lembrete?simular=1           só lista quem receberia (e qual e-mail), sem enviar
 *   POST /api/es/app/lembrete?id=<pedido>&etapa=2 teste: envia só esse e-mail desse pedido, sem registrar
 *                                                 (vale mesmo com a conta já criada; o pedido tem de ser pago, do quiz V3)
 *
 * Chamado de hora em hora pelo Power Automate ("abcMusic - ES - Lembrete do app":
 * Recurrence → este HTTP). Quem recebe:
 *   - pedido `pago` do quiz V3 (funil 'abc-es-v3', sem canal), com a música pronta e o link do app;
 *   - comprado há mais de 24 h e há menos de JANELA_DIAS;
 *   - cujo e-mail ainda não tem senha no app (AppCliente.senha_hash vazio, ou sem linha).
 *
 * São 3 e-mails, um por dia: 24 h, 48 h e 72 h depois da compra. Para quando a pessoa cria a
 * senha ou depois do terceiro. Quem comprou antes de JA_NA_BASE começa pelo SEGUNDO (pedido do
 * João, 2026-12-15) e recebe só dois.
 *
 * O que já foi enviado fica no registro do app (AppEvento, tipo "lembrete", detalhe = o número
 * do e-mail, ref = lembrete:<e-mail>:<número>): a ref é única, então o mesmo e-mail nunca sai
 * duas vezes. Grava ANTES de chamar o n8n e apaga se o n8n não confirmar — a próxima rodada tenta
 * de novo. O fluxo "ES - Lembrete do app" (ES_N8N_LEMBRETE_WEBHOOK_URL) monta e envia, e só
 * responde depois de o Resend aceitar o e-mail.
 */
export const dynamic = "force-dynamic";

const TIPO = "lembrete";
const ETAPAS = 3;
const DIA = 24 * 3600 * 1000;
const FOLGA_MS = 20 * 3600 * 1000;                    // nunca dois lembretes no mesmo dia
const JANELA_DIAS = 30;
const JA_NA_BASE = new Date("2026-12-16T00:00:00Z");  // quem comprou antes começa pelo 2º e-mail
const LOTE = 20;
const INTERVALO_MS = 1000;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const limpaEmail = (e?: string | null) => String(e || "").split("?")[0].trim().toLowerCase();
const pausa = (ms: number) => new Promise(r => setTimeout(r, ms));

function autorizado(req: NextRequest): boolean {
  const secret = process.env.ES_N8N_SECRET || process.env.ES_CHECKOUT_SECRET || process.env.US_N8N_SECRET || process.env.US_CHECKOUT_SECRET;
  if (!secret) return true; // sem segredo configurado, rota aberta (igual ao /api/es/recuperacao)
  const token =
    req.headers.get("x-callback-secret") ??
    req.headers.get("x-checkout-secret") ??
    req.nextUrl.searchParams.get("secret");
  return token === secret;
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const simular = req.nextUrl.searchParams.get("simular") === "1";
  const soId = req.nextUrl.searchParams.get("id");

  const webhook = process.env.ES_N8N_LEMBRETE_WEBHOOK_URL;
  if (!webhook && !simular) {
    return NextResponse.json({ error: "Webhook não configurado (falta a variável ES_N8N_LEMBRETE_WEBHOOK_URL)" }, { status: 500 });
  }

  const agora = Date.now();
  const pedidos = await prisma.pedidoEs.findMany({
    where: {
      status: "pago", funil: "abc-es-v3", canal: null, gerou_musica: true, link_app: { not: null },
      ...(soId ? { id: soId } : { data_pedido: { lt: new Date(agora - DIA), gte: new Date(agora - JANELA_DIAS * DIA) } }),
    },
    select: { id: true, nome: true, email: true, link_app: true, data_pedido: true },
    orderBy: { data_pedido: "asc" },
  });

  // Um por e-mail (o pedido mais antigo), só e-mail que dá para enviar
  const porEmail = new Map<string, (typeof pedidos)[number]>();
  for (const p of pedidos) {
    const email = limpaEmail(p.email);
    if (EMAIL_RE.test(email) && !email.includes("..") && !porEmail.has(email)) porEmail.set(email, p);
  }
  const emails = [...porEmail.keys()];
  const [comSenha, jaEnviados] = await Promise.all([
    prisma.appCliente.findMany({ where: { email: { in: emails }, senha_hash: { not: null } }, select: { email: true, senha_hash: true } }),
    prisma.appEvento.findMany({ where: { email: { in: emails }, tipo: TIPO }, select: { email: true, detalhe: true, criado_em: true } }),
  ]);
  const temConta = new Set(comSenha.filter(c => c.senha_hash).map(c => c.email));

  const fila: { p: (typeof pedidos)[number]; email: string; etapa: number }[] = [];
  for (const [email, p] of porEmail) {
    if (soId) { fila.push({ p, email, etapa: Math.min(ETAPAS, Math.max(1, Number(req.nextUrl.searchParams.get("etapa")) || 1)) }); continue; }
    if (temConta.has(email)) continue;
    const meus = jaEnviados.filter(e => e.email === email);
    const etapa = meus.length ? Math.max(...meus.map(e => Number(e.detalhe) || 0)) + 1 : p.data_pedido! < JA_NA_BASE ? 2 : 1;
    const ultimo = Math.max(0, ...meus.map(e => e.criado_em.getTime()));
    if (etapa > ETAPAS) continue;                                               // já recebeu todos
    if (agora < p.data_pedido!.getTime() + (meus.length + 1) * DIA) continue;   // ainda não é a hora deste
    if (agora - ultimo < FOLGA_MS) continue;                                    // já recebeu um hoje
    fila.push({ p, email, etapa });
  }

  const detalhes: { id: string; email: string; etapa: number; resultado: string }[] = [];
  for (const { p, email, etapa } of fila.slice(0, LOTE)) {
    if (simular) { detalhes.push({ id: p.id, email, etapa, resultado: "simulado" }); continue; }

    // Registra antes: a ref é única, então uma rodada que comece no meio desta não manda de novo
    const ref = `${TIPO}:${email}:${etapa}`;
    if (!soId) {
      try { await prisma.appEvento.create({ data: { email, tipo: TIPO, detalhe: String(etapa), pedido_id: p.id, ref } }); }
      catch { detalhes.push({ id: p.id, email, etapa, resultado: "já registrado" }); continue; }
    }
    let resultado: string;
    try {
      const r = await fetch(webhook!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pedido_id: p.id, email, nome: String(p.nome || "").trim().split(" ")[0], etapa, link: p.link_app }),
        signal: AbortSignal.timeout(20000),
      });
      resultado = r.ok ? "enviado" : `n8n_${r.status}`;
    } catch (e: any) {
      resultado = "erro: " + (e?.message ?? "rede");
    }
    // n8n não confirmou: tira o registro, a próxima rodada tenta de novo
    if (resultado !== "enviado" && !soId) await prisma.appEvento.deleteMany({ where: { ref } });
    detalhes.push({ id: p.id, email, etapa, resultado });
    await pausa(INTERVALO_MS);
  }

  return NextResponse.json({
    success: true,
    simulado: simular,
    sem_conta: emails.length - temConta.size,
    na_fila: fila.length,
    enviados: detalhes.filter(d => d.resultado === "enviado" || d.resultado === "simulado").length,
    restam: Math.max(0, fila.length - LOTE),
    detalhes,
  });
}
