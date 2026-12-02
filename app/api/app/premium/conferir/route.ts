import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { registrar } from "@/lib/app-registro";
import { planoDe } from "@/lib/app-painel";

/**
 * abcPremium — confere na Stripe quem RENOVOU, quem está com a cobrança em
 * andamento e quem CANCELOU, e atualiza a conta do app (AppCliente) e o registro
 * (AppEvento). Sem isto, o Premium acabava no fim do 1º mês mesmo com a Stripe
 * cobrando o 2º: o portal só sabia a data que o funil mandou na assinatura.
 *
 *   POST /api/app/premium/conferir              header x-callback-secret
 *   POST /api/app/premium/conferir?simular=1    só diz o que faria, sem gravar
 *
 * Chamado de hora em hora pelo Power Automate ("abcMusic - APP - Confere
 * Assinaturas": Recurrence → este HTTP), o mesmo esquema do /api/es/reprocessar.
 *
 * O portal não fala com a Stripe: quem pergunta é a função /api/premium-situacao
 * do QUIZ ES V3 (ela tem a chave), e devolve a situação de cada assinatura. A
 * REGRA fica toda aqui:
 *
 *   entram: contas com Premium "ativa", com assinatura, que vencem em até 90 min
 *           (ou já venceram)
 *   Stripe diz                                   o portal faz
 *   ativa, mês novo já pago                      validade = fim do mês novo; registra "renovou"
 *   ativa, cobrança ainda em andamento           validade provisória de 3 h, sem registrar
 *     (a Stripe leva ~1 h pra fechar a fatura     (pra quem paga não ficar sem Premium
 *      depois que o mês vira)                      enquanto a cobrança não fecha)
 *   cobrança recusada, tentando de novo          nada: o Premium vence sozinho e a conta
 *     (past_due / incomplete)                      continua sendo conferida — se passar, renova
 *   cancelada / não paga / não existe            "cancelada"; registra "cancelou"
 *
 * Variáveis: o segredo é o mesmo do reprocessamento (ES_N8N_SECRET…); APP_SECRET
 * (o que o quiz já usa pra falar com o portal); ES_PREMIUM_URL só se o endereço
 * do quiz V3 mudar.
 */
export const dynamic = "force-dynamic";

const QUIZ = (process.env.ES_PREMIUM_URL || "https://abcmusic-es-quiz-v3.netlify.app").replace(/\/+$/, "");
const LOTE = 25;                     // por execução; o resto fica pra hora seguinte
const ANTES_MIN = 90;                // pega quem vence até a próxima execução
const PROVISORIO_MIN = 180;
const MES_NOVO_MIN = 120;            // "fim do período" mais longe que isto = o mês já virou

type Situacao = {
  id: string; achou: boolean; status?: string; fim?: string | null;
  fatura?: { id?: string; status?: string; motivo?: string } | null;
  usd?: number | null; cobrado?: string | null;
  intervalo?: string | null; cada?: number | null;   // de quanto em quanto a Stripe cobra → o plano (planoDe)
};

function autorizado(req: NextRequest): boolean {
  const secret = process.env.ES_N8N_SECRET || process.env.ES_CHECKOUT_SECRET || process.env.US_N8N_SECRET || process.env.US_CHECKOUT_SECRET;
  const token = req.headers.get("x-callback-secret") ?? req.headers.get("x-checkout-secret") ?? "";
  return !!secret && token === secret;   // mexe em assinatura: sem segredo configurado, recusa
}

const daqui = (min: number) => new Date(Date.now() + min * 60000);
/* o motivo do cancelamento como a equipe lê no painel */
const MOTIVO: Record<string, string> = { canceled: "cancelada na Stripe", unpaid: "a Stripe desistiu da cobrança", incomplete_expired: "a 1ª cobrança não passou" };

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const simular = req.nextUrl.searchParams.get("simular") === "1";

  const contas = await prisma.appCliente.findMany({
    where: { premium_status: "ativa", stripe_assinatura: { not: null }, premium_ate: { lte: daqui(ANTES_MIN) } },
    orderBy: { premium_ate: "asc" }, take: LOTE,
    select: { email: true, stripe_assinatura: true, premium_ate: true },
  });
  if (!contas.length) return NextResponse.json({ ok: true, simular, conferidas: 0, feito: [] });

  let itens: Situacao[] = [];
  try {
    const r = await fetch(QUIZ + "/api/premium-situacao", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-app-secret": process.env.APP_SECRET || "" },
      body: JSON.stringify({ assinaturas: contas.map((c) => c.stripe_assinatura) }),
      signal: AbortSignal.timeout(20000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(d.itens)) throw new Error("quiz respondeu " + r.status + (d.motivo ? " · " + d.motivo : ""));
    itens = d.itens;
  } catch (e: any) {
    console.error("[app/premium/conferir] não consegui a situação na Stripe:", e?.message ?? e);
    return NextResponse.json({ ok: false, motivo: "stripe", erro: String(e?.message ?? e).slice(0, 200) }, { status: 502 });
  }

  const feito: { email: string; acao: string; ate?: string; valor?: number }[] = [];
  for (const c of contas) {
    const s = itens.find((i) => i.id === c.stripe_assinatura);
    const fim = s?.fim ? new Date(s.fim) : null;
    if (!s) { feito.push({ email: c.email, acao: "sem_resposta" }); continue; }   // a Stripe não respondeu por esta: tenta na próxima hora

    if (!s.achou || ["canceled", "incomplete_expired", "unpaid"].includes(s.status ?? "")) {
      feito.push({ email: c.email, acao: "cancelou" });
      if (simular) continue;
      await prisma.appCliente.update({ where: { email: c.email }, data: { premium_status: "cancelada" } });
      await registrar({ email: c.email, tipo: "cancelou", ref: c.stripe_assinatura + ":cancelou", detalhe: s.achou ? MOTIVO[s.status ?? ""] ?? s.status : "assinatura não existe na Stripe" });
      continue;
    }

    if (["active", "trialing"].includes(s.status ?? "")) {
      /* o plano vai junto em toda conferência: conserta conta sem plano e acompanha troca de plano na Stripe */
      const p = planoDe(s.intervalo, s.cada), plano = p ? { premium_plano: p } : {};
      const mesNovoPago = !!fim && fim > daqui(MES_NOVO_MIN) && s.fatura?.status === "paid";
      if (mesNovoPago) {
        const valor = Number(s.usd) || 0;
        feito.push({ email: c.email, acao: "renovou", ate: fim!.toISOString(), valor });
        if (simular) continue;
        await prisma.appCliente.update({ where: { email: c.email }, data: { premium_ate: fim!, ...plano } });
        /* a 1ª fatura só aparece aqui se o aviso da assinatura nova se perdeu: entra como "assinou" */
        await registrar({ email: c.email, tipo: s.fatura?.motivo === "subscription_create" ? "assinou" : "renovou", valor, detalhe: s.cobrado, ref: s.fatura?.id });
      } else {
        const ate = daqui(PROVISORIO_MIN);
        feito.push({ email: c.email, acao: "cobranca_em_andamento", ate: ate.toISOString() });
        if (!simular) await prisma.appCliente.update({ where: { email: c.email }, data: { premium_ate: ate, ...plano } });
      }
      continue;
    }

    feito.push({ email: c.email, acao: "cobranca_recusada" });   // past_due, incomplete, paused: vence sozinho e segue sendo conferida
  }

  const conta = (a: string) => feito.filter((f) => f.acao === a).length;
  return NextResponse.json({
    ok: true, simular, conferidas: contas.length,
    renovou: conta("renovou"), em_andamento: conta("cobranca_em_andamento"), recusada: conta("cobranca_recusada"), cancelou: conta("cancelou"),
    feito,
  });
}
