import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Recuperação de pedidos ES (LATAM) — um e-mail só, já com o desconto.
 *
 *   POST /api/es/recuperacao              header x-callback-secret
 *   POST /api/es/recuperacao?simular=1    só lista quem receberia, sem enviar
 *   POST /api/es/recuperacao?id=<pedido>  teste: envia só pra esse pedido (pendente)
 *
 * Chamado a cada 10 min pelo Power Automate ("abcMusic - ES - Recuperação":
 * Recurrence → este HTTP). Quem recebe:
 *   - pedido `pendente`, que não é ele mesmo uma recuperação (recovery_id vazio);
 *   - criado há mais de ESPERA_MIN e há menos de JANELA_DIAS;
 *   - que nunca recebeu (`recuperacao` = 0);
 *   - com e-mail válido, e sem outro pedido PAGO do mesmo e-mail depois dele
 *     (quem refez o quiz e pagou não recebe desconto do pedido abandonado).
 *
 * Para cada um: marca `recuperacao` = 1 ANTES de chamar o n8n (nunca manda dois)
 * e chama o fluxo "ES - Recuperação" (ES_N8N_RECUPERACAO_WEBHOOK_URL), que monta
 * e envia o e-mail. O link leva ao funil de recuperação do site (?p=<id>):
 * "¿Qué te detuvo?" → resolve o motivo (letra, estilo, dúvida...) → oferta
 * única (Silver, entrega hoje, US$9) → upsells.
 *
 * V3 COM A PRÉVIA (2026-12-03): pedido do quiz V3 que já tem a música gravada
 * (funil 'abc-es-v3' + suno_task_id) vai com `previa: true` e o link do PRÓPRIO
 * quiz V3 (?p=<id>): abre na prévia que a pessoa ouviu, com o mesmo desconto, e
 * ela recebe essa música (e o app). V3 sem música gravada segue o caminho de cima.
 *
 * PREÇO NO E-MAIL: `preco` / `preco_de` vão escritos na moeda do país do pedido
 * ("$169 MXN" / "$229 MXN"), lidos do mesmo site que vai cobrar (/api/precos).
 * Sem país ou sem resposta do site, vão VAZIOS — e o e-mail sai sem número.
 *
 * Se o n8n não responder, volta pra 0 e tenta de novo na próxima rodada.
 *
 * SEGUNDO E-MAIL (2026-12-15): quem recebeu o primeiro e continua `pendente` recebe um
 * segundo entre 24 h e 48 h depois (`recuperacao` 1 → 2, `recuperacao_em` = a hora dele),
 * com o mesmo link e `etapa: 2` no corpo — o n8n escolhe o texto. Não vai para quem o
 * primeiro voltou (endereço inválido ou bloqueado). O primeiro e-mail tem prioridade no
 * lote; o segundo usa o que sobrar. Passou de 48 h, não vai mais (sem acúmulo ao ligar).
 * Teste do segundo: ?id=<pedido>&etapa=2.
 */

const ESPERA_MIN = 30;
const JANELA_DIAS = 7;
const HORA = 3600000;
const ESPERA_2_H = 24, JANELA_2_H = 48;                 // o segundo e-mail: entre 24 h e 48 h depois do primeiro
const VOLTOU = /bounced|suppressed|invalid|failed/i;    // resultado do primeiro que não adianta insistir
const LOTE = 10;            // por rodada — cada um vira uma execução do n8n que fica viva ~40s
                            // (Wait + consulta ao Resend); o plano tem limite de execuções simultâneas
const INTERVALO_MS = 3000;  // entre um disparo e outro: no máximo ~10 execuções da recuperação ao mesmo tempo

/* Oferta da recuperação — a mesma de create-checkout-session.mjs (site ES):
   o Silver (entrega hoje) pelo preço do Basic, pra todo mundo. Aqui é só o
   que vai escrito no e-mail; quem cobra é o site (o de recuperação, ou o quiz V3). */
const SITE = (process.env.ES_SITE_URL || "https://abcmusic-quiz-es.netlify.app").replace(/\/+$/, "");
const QUIZ_V3 = (process.env.ES_PREMIUM_URL || "https://abcmusic-es-quiz-v3.netlify.app").replace(/\/+$/, "");
const FUNIL_V3 = "abc-es-v3";
/* Um site do quiz V3 por conta de anúncio (2026-12-09): a variável
   ES_PREMIUM_URL_<id do pixel> diz o endereço do site daquela conta, e o e-mail leva a
   pessoa de volta ao MESMO site em que ela entrou. Pixel sem a variável: o quiz V3 de sempre. */
const quizV3De = (pixel?: string | null) =>
  (process.env["ES_PREMIUM_URL_" + String(pixel || "").trim()] || QUIZ_V3).replace(/\/+$/, "");

/* Como o site escreve cada moeda (MOEDAS_TELA / dinheiro() do index.html do quiz). */
const MOEDAS: Record<string, { antes?: string; depois?: string; loc: string; codigo?: boolean }> = {
  usd: { antes: "US$", loc: "en-US" }, brl: { antes: "R$", loc: "pt-BR" }, eur: { depois: " €", loc: "es-ES" },
  mxn: { antes: "$", loc: "es-MX", codigo: true }, cop: { antes: "$", loc: "es-CO", codigo: true },
  clp: { antes: "$", loc: "es-CL", codigo: true }, ars: { antes: "$", loc: "es-AR", codigo: true },
  uyu: { antes: "$", loc: "es-UY", codigo: true }, pen: { antes: "S/ ", loc: "es-PE" },
  pyg: { antes: "₲ ", loc: "es-PY" }, bob: { antes: "Bs ", loc: "es-BO" }, gtq: { antes: "Q", loc: "es-GT" },
  hnl: { antes: "L ", loc: "es-HN" }, nio: { antes: "C$", loc: "es-NI" }, crc: { antes: "₡", loc: "es-CR" },
  dop: { antes: "RD$", loc: "es-DO" },
};
function dinheiro(valor: number, moeda: string): string {
  const m = MOEDAS[moeda];
  const inteiro = Math.abs(valor - Math.round(valor)) < 0.005;
  const num = new Intl.NumberFormat(m.loc, { minimumFractionDigits: inteiro ? 0 : 2, maximumFractionDigits: 2 }).format(valor);
  return (m.antes || "") + num + (m.depois || "") + (m.codigo ? " " + moeda.toUpperCase() : "");
}

/* O preço da recuperação (basic) e o cheio (silver) no país do pedido, perguntados ao
   site que vai cobrar. Qualquer dúvida — país que não é um código de 2 letras ('LATAM'),
   site fora, moeda que não sabemos escrever — devolve vazio: melhor sem número que errado. */
const SEM_PRECO = { preco: "", preco_de: "" };
async function precosDe(site: string, pais: string | null, vistos: Map<string, typeof SEM_PRECO>) {
  const cc = String(pais || "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return SEM_PRECO;
  const chave = site + "|" + cc;
  if (!vistos.has(chave)) {
    let achado = SEM_PRECO;
    try {
      const r = await fetch(`${site}/api/precos?previa=1&pais=${cc}`, { signal: AbortSignal.timeout(6000) });
      const d = await r.json();
      const por = Number(d?.precos?.basic), de = Number(d?.precos?.silver);
      if (r.ok && d?.pais === cc && MOEDAS[d.moeda] && por > 0 && de > por) achado = { preco: dinheiro(por, d.moeda), preco_de: dinheiro(de, d.moeda) };
    } catch { /* fica sem número */ }
    vistos.set(chave, achado);
  }
  return vistos.get(chave)!;
}
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const limpaEmail = (e?: string | null) => String(e || "").split("?")[0].trim().toLowerCase();
const pausa = (ms: number) => new Promise(r => setTimeout(r, ms));

function autorizado(req: NextRequest): boolean {
  const secret = process.env.ES_N8N_SECRET || process.env.ES_CHECKOUT_SECRET || process.env.US_N8N_SECRET || process.env.US_CHECKOUT_SECRET;
  if (!secret) return true; // sem segredo configurado, rota aberta (igual ao /api/es/n8n)
  const token =
    req.headers.get("x-callback-secret") ??
    req.headers.get("x-checkout-secret") ??
    req.nextUrl.searchParams.get("secret");
  return token === secret;
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const simular = req.nextUrl.searchParams.get("simular") === "1";

  const webhook = process.env.ES_N8N_RECUPERACAO_WEBHOOK_URL;
  if (!webhook && !simular) {
    return NextResponse.json({ error: "Webhook não configurado (falta a variável ES_N8N_RECUPERACAO_WEBHOOK_URL)" }, { status: 500 });
  }

  const agora = Date.now();
  /* ?id=<pedido>: teste com UM pedido só — ignora a espera, a janela e o
     "já recebeu" (dá pra repetir). Continua exigindo pedido pendente. */
  const soId = req.nextUrl.searchParams.get("id");
  const etapaTeste = req.nextUrl.searchParams.get("etapa") === "2" ? 2 : 1;
  const sel = { id: true, nome: true, email: true, plano: true, data_pedido: true, pais: true, funil: true, suno_task_id: true, pixel_id: true, recuperacao_em: true, recuperacao_entrega: true } as const;
  const primeiros = await prisma.pedidoEs.findMany({
    where: soId ? { id: soId, status: "pendente", recovery_id: null } : {
      status: "pendente",
      recovery_id: null,
      recuperacao: 0,
      data_pedido: { lt: new Date(agora - ESPERA_MIN * 60000), gte: new Date(agora - JANELA_DIAS * 86400000) },
    },
    select: sel,
    orderBy: { data_pedido: "asc" },
  });
  const segundos = soId ? [] : await prisma.pedidoEs.findMany({
    where: {
      status: "pendente", recovery_id: null, recuperacao: 1,
      recuperacao_em: { lt: new Date(agora - ESPERA_2_H * HORA), gte: new Date(agora - JANELA_2_H * HORA) },
    },
    select: sel,
    orderBy: { recuperacao_em: "asc" },
  });
  const candidatos = [...primeiros.map(c => ({ ...c, etapa: soId ? etapaTeste : 1 })), ...segundos.map(c => ({ ...c, etapa: 2 }))];

  // Quem pagou depois com o mesmo e-mail (refez o quiz) fica de fora
  const pagos = await prisma.pedidoEs.findMany({
    where: { status: "pago", data_pedido: { gte: new Date(agora - (JANELA_DIAS + 3) * 86400000) } },
    select: { email: true, data_pedido: true },
  });
  const pagouDepois = (email: string, quando: Date | null) =>
    pagos.some(p => limpaEmail(p.email) === email && p.data_pedido && quando && p.data_pedido >= quando);

  const pulados: { id: string; motivo: string }[] = [];
  const fila = candidatos.filter(c => {
    const email = limpaEmail(c.email);
    if (!EMAIL_RE.test(email) || email.includes("..")) { pulados.push({ id: c.id, motivo: "e-mail inválido" }); return false; }
    if (c.etapa === 2 && !soId && VOLTOU.test(c.recuperacao_entrega || "")) { pulados.push({ id: c.id, motivo: "o primeiro e-mail voltou" }); return false; }
    if (pagouDepois(email, c.data_pedido)) { pulados.push({ id: c.id, motivo: "pagou depois com o mesmo e-mail" }); return false; }
    return true;
  });

  const enviados: { id: string; email: string; etapa: number; resultado: string; previa?: boolean; preco?: string }[] = [];
  const precosVistos = new Map<string, typeof SEM_PRECO>();
  for (const c of fila.slice(0, LOTE)) {
    const email = limpaEmail(c.email);
    const previa = c.funil === FUNIL_V3 && !!c.suno_task_id;   // V3 com a música já gravada
    const site = previa ? quizV3De(c.pixel_id) : SITE;
    const corpo = {
      pedido_id: c.id,
      email,
      nome: String(c.nome || "").trim().split(" ")[0],   // homenageado
      ...(await precosDe(site, c.pais, precosVistos)),
      entrega: "hoy",
      previa,
      etapa: c.etapa,
      link: `${site}/?p=${encodeURIComponent(c.id)}`,
    };
    if (simular) { enviados.push({ id: c.id, email, etapa: c.etapa, resultado: "simulado", previa, preco: corpo.preco }); continue; }

    // Marca antes: se a rodada seguinte começar no meio desta, não manda de novo
    await prisma.pedidoEs.update({ where: { id: c.id }, data: { recuperacao: c.etapa, recuperacao_em: new Date() } });
    let resultado: string;
    try {
      const r = await fetch(webhook!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(8000),
      });
      resultado = r.ok ? "enviado" : `n8n_${r.status}`;
    } catch (e: any) {
      resultado = "erro: " + (e?.message ?? "rede");
    }
    if (resultado !== "enviado") {
      // n8n fora: devolve pra fila, a próxima rodada tenta de novo
      await prisma.pedidoEs.update({ where: { id: c.id }, data: c.etapa === 2 ? { recuperacao: 1, recuperacao_em: c.recuperacao_em } : { recuperacao: 0, recuperacao_em: null } });
    }
    enviados.push({ id: c.id, email, etapa: c.etapa, resultado });
    await pausa(INTERVALO_MS);
  }

  return NextResponse.json({
    success: true,
    simulado: simular,
    na_fila: fila.length,
    enviados: enviados.filter(e => e.resultado === "enviado" || e.resultado === "simulado").length,
    restam: Math.max(0, fila.length - LOTE),
    detalhes: enviados,
    pulados,
  });
}
