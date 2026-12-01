import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";
import { linkFotosEs } from "@/lib/video";
import { dispararEstiloEs, garantirVideoCartoonEs } from "@/lib/video-es-producao";
import { PRODUTO_APP, ESTILOS_EXTRA, podePedir, premiumAtivo, anexar, type ExtraApp } from "@/lib/app-extras";

/**
 * Um EXTRA de uma música, pedido pelo app: o vídeo com a letra ou a mesma
 * canção em outro ritmo.
 *   POST { email, pedido_id, produto: "video" | "estilo", estilo2? }   (x-app-secret)
 *     → { ok: true, produto, fotos_link? }
 *     → { ok: false, motivo: "dados" | "nao_encontrado" | "sem_musica" | "sem_premium" | "ja_tem" | "estilo" }
 *
 * É a MESMA porta do upsell do funil V2: grava nos campos que o create-upsell
 * grava (vídeo: bump1; estilo: up2 + estilo2) e chama os mesmos disparos. Daí
 * em diante nada muda: o portal cria a linha do vídeo e manda o e-mail das
 * fotos, e os fluxos do n8n ("ES - Vídeo Letra", "ES - Up Estilo") produzem e
 * entregam. O reprocessamento automático também enxerga estes pedidos.
 *
 * Assinante do abcPremium: sem cobrança (valor 0). Quem não assina: a função
 * /api/app-extra do funil cobra o cartão guardado e chama esta rota com `pago`.
 * Sem `pago` e sem assinatura, quem chama
 * recebe "sem_premium".
 * Um de cada por música; não conta na cota de 15 canções (lib/app-extras.ts).
 * O e-mail vem da SESSÃO do app, nunca da tela.
 */
export const dynamic = "force-dynamic";

/* `error` repete o motivo: é o campo que o app lê quando o portal responde 4xx */
const nao = (motivo: string, status: number) => NextResponse.json({ ok: false, motivo, error: motivo }, { status });

export async function POST(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const b = await req.json().catch(() => ({}));
  const email = emailLimpo(b.email);
  const id = String(b.pedido_id ?? "").slice(0, 200);
  const produto = String(b.produto ?? "") as ExtraApp;
  if (!email.includes("@") || !id || !(produto in PRODUTO_APP)) return nao("dados", 400);

  const p = await prisma.pedidoEs.findUnique({
    where: { id },
    select: {
      email: true, status: true, link_audio: true, estilo: true, estilo2: true,
      up1_status: true, up2_status: true, ds_status: true, bump1: true, bump2: true,
      upsell: true, upsell_erro: true, upsell_amount: true, upsell_payment_id: true, criado_em: true,
      video: { select: { pedido_id: true, token: true } },
    },
  });
  if (!p || p.status !== "pago" || p.email.trim().toLowerCase() !== email) return nao("nao_encontrado", 404);

  /* COMPRA PAGA (quem não é Premium): só a função /api/app-extra do funil manda `pago`,
     DEPOIS de cobrar o cartão — a função do app que o navegador chama nunca repassa este
     campo. `conferir` = a mesma função perguntando, ANTES de cobrar, se pode. */
  const conferir = b.conferir === true;
  const pago = b.pago && typeof b.pago === "object"
    ? { id: String(b.pago.payment_id ?? "").slice(0, 100), valor: Number(b.pago.valor) }
    : null;
  if (pago && !/^pi_[A-Za-z0-9_]+$/.test(pago.id)) return nao("dados", 400);
  /* a mesma cobrança chegando de novo (o funil repete o registro se não teve resposta): já está feito */
  if (pago && String(p.upsell_payment_id ?? "").split(",").includes(pago.id)) {
    return NextResponse.json({ ok: true, produto, repetido: true, ...(produto === "video" && p.video ? { fotos_link: linkFotosEs(p.video.token) } : {}) });
  }

  if (!p.link_audio) return nao("sem_musica", 409);          // só depois de a música principal ser entregue
  if (!podePedir(p)[produto]) return nao("ja_tem", 409);
  const estilo2 = String(b.estilo2 ?? "").trim();
  /* na conferência de preço (cotar) o ritmo ainda não foi escolhido: só valida quando vier */
  if (produto === "estilo" && !(conferir && !estilo2)) {
    const atual = String(p.estilo ?? "").split("·")[0].trim().toLowerCase();
    if (!ESTILOS_EXTRA.includes(estilo2) || estilo2.toLowerCase() === atual) return nao("estilo", 400);
  }
  if (conferir) return NextResponse.json({ ok: true, produto, conferido: true });
  /* sem cobrança só pra assinante */
  if (!pago && !(await premiumAtivo(email))) return nao("sem_premium", 403);

  /* registro bruto, igual ao do funil: o produto com nome próprio, o valor (em US$) e a
     cobrança na mesma posição das listas */
  const valor = pago && Number.isFinite(pago.valor) && pago.valor > 0 ? Math.round(pago.valor * 100) / 100 : 0;
  const bruto = {
    upsell: anexar(p.upsell, PRODUTO_APP[produto]),
    upsell_amount: anexar(p.upsell_amount, valor.toFixed(2)),
    upsell_status: "pago",
    ...(pago ? { upsell_payment_id: anexar(p.upsell_payment_id, pago.id) } : {}),
  };

  if (produto === "estilo") {
    await prisma.pedidoEs.update({
      where: { id },
      // up2_rastreado: venda pelo app não vai pro rastreio de anúncios — não é pendência
      data: { ...bruto, estilo2, up2_status: "pago", up2_valor: valor, up2_rastreado: true },
    });
    const disparo = await dispararEstiloEs(id);
    if (disparo !== "disparado") console.error("[app/extra] estilo não disparado (o reprocesso pega em 30 min):", id, disparo);
    return NextResponse.json({ ok: true, produto, disparo });
  }

  /* vídeo com a letra: bump1 = "video" é o que o portal lê pra criar a linha do vídeo */
  await prisma.pedidoEs.update({ where: { id }, data: { ...bruto, bump1: "video", bump1_valor: valor } });
  const criado = await garantirVideoCartoonEs(id);            // cria a linha, manda o e-mail das fotos e tenta disparar
  const v = await prisma.pedidoVideoEs.findUnique({ where: { pedido_id: id }, select: { token: true } });
  if (!v) { console.error("[app/extra] vídeo não criado:", id, criado); return nao("erro", 502); }
  await prisma.pedidoVideoEs.update({ where: { pedido_id: id }, data: { rastreado: true } });   // fora do rastreio de anúncios
  return NextResponse.json({ ok: true, produto, fotos_link: linkFotosEs(v.token) });
}
