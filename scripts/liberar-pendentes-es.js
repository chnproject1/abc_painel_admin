/**
 * Libera no fluxo principal (geração da música) os pedidos ES pagos que ficaram parados.
 * Faz o mesmo que o botão "principal" do painel: POST /api/es/trigger/<id>.
 *
 * Uso:
 *   node scripts/liberar-pendentes-es.js                 → só lista (não dispara nada)
 *   ES_CHECKOUT_SECRET=... node scripts/liberar-pendentes-es.js --enviar
 *
 * Opções: --desde=2026-11-26T00:30:00Z (padrão: início da parada de 25/11) · --intervalo=30 (segundos entre pedidos)
 *         --pular=id1,id2 (pedidos já disparados à mão que ainda estão gerando — senão saem em dobro)
 *
 * Entra só pedido pago, com nome e letra, que nunca tentou gerar (gerou_musica, erro_geracao e
 * tentativa_geracao zerados) e criado há mais de 15 min. Antes de cada disparo confere de novo no
 * banco: se a música começou a sair por outro caminho (reenvio da Stripe, botão do painel), pula.
 */
require("dotenv").config({ path: ".env" });

const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const arg = (nome, padrao) => (process.argv.find((a) => a.startsWith(`--${nome}=`)) || "").split("=")[1] || padrao;
const ENVIAR = process.argv.includes("--enviar");
const DESDE = new Date(arg("desde", "2026-11-26T00:30:00Z"));
const INTERVALO = Number(arg("intervalo", "30")) * 1000;
const PULAR = arg("pular", "").split(",").map((s) => s.trim()).filter(Boolean);   // ids já disparados à mão (ainda gerando)
const PAINEL = (process.env.PAINEL_URL || "https://abc-music-database-abc-painel-admin.coxcaz.easypanel.host").replace(/\/$/, "");
const SEGREDO = process.env.ES_CHECKOUT_SECRET;
const WEBHOOK = arg("webhook", "");
const LIMITE = Number(arg("limite", "0"));   // só os N primeiros (pra testar com 1)

/* --tipo=envio: reenvia o e-mail de quem já tem a música gerada e não recebeu (fluxo "Envio Somente",
   botão "envio" do painel). Padrão: principal, gera a música de quem nunca tentou. */
const TIPO = arg("tipo", "principal");
/* --tipo=pagina: manda a página Premium de quem comprou (up1, ds1 ou ds3), já tem a música e não recebeu
   a página (fluxo "ES - Página Premium"; só com --webhook). Mesma regra de lib/es-ofertas.ts → liberacoes(). */
const PARADO = TIPO === "envio"
  ? { status: "pago", gerou_musica: true, entrega_email: false }
  : TIPO === "pagina"
  ? { status: "pago", gerou_musica: true, pagina_entrega_email: false, link_pagina: { not: null } }
  /* --tipo=estilo: gera a música do estilo extra (up2, ds2 ou ds3 com estilo2) de quem já tem a principal
     e nunca gerou o estilo (fluxo "ES - Up Estilo"; só com --webhook) */
  : TIPO === "estilo"
  ? { status: "pago", link_audio: { not: null }, estilo2: { not: null }, up_gerou_musica: false, up_entrega_email: false, up_erro_geracao: false }
  : { status: "pago", gerou_musica: false, erro_geracao: false, tentativa_geracao: 0 };
function comprouEstilo(o) {
  const ds = o.ds_status === "pago";
  const dsNome = (String(o.upsell || "").match(/\bds[123]\b/) || [])[0];
  const dsExtra = ds && (dsNome ? dsNome !== "ds1" : o.up2_status !== "pago");
  return !!o.estilo2 && (o.up2_status === "pago" || dsExtra);
}
function comprouPagina(o) {
  const ds = o.ds_status === "pago";
  const dsNome = (String(o.upsell || "").match(/\bds[123]\b/) || [])[0];
  const dsPagina = ds && (dsNome ? dsNome !== "ds2" : o.up1_status !== "pago");
  return o.up1_status === "pago" || dsPagina;
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  if (ENVIAR && !SEGREDO && !WEBHOOK) throw new Error("Falta ES_CHECKOUT_SECRET (o mesmo do painel no Easypanel)");
  if (ENVIAR && ["pagina", "estilo"].includes(TIPO) && !WEBHOOK) throw new Error(`--tipo=${TIPO} precisa de --webhook=<URL do fluxo no n8n>`);

  let pedidos = await prisma.pedidoEs.findMany({
    where: { ...PARADO, id: { notIn: PULAR }, criado_em: { gte: DESDE, ...(TIPO === "envio" ? {} : { lt: new Date(Date.now() - 15 * 60000) }) },
             // envio: a música ficou pronta há 5+ min (senão o fluxo principal ainda pode estar mandando o e-mail)
             ...(TIPO === "envio" ? { atualizado_em: { lt: new Date(Date.now() - 5 * 60000) } } : {}), nome: { not: "" }, letra: { not: null } },
    select: { id: true, nome: true, plano: true, criado_em: true, link_pagina: true, up1_status: true, up2_status: true, ds_status: true, upsell: true,
              email: true, idioma: true, letra: true, estilo: true, estilo2: true },
    orderBy: { criado_em: "asc" },
  });
  if (TIPO === "pagina") pedidos = pedidos.filter(comprouPagina);
  if (TIPO === "estilo") pedidos = pedidos.filter(comprouEstilo);
  if (LIMITE) pedidos = pedidos.slice(0, LIMITE);

  console.log(`[${TIPO}] ${pedidos.length} pedido(s) parados desde ${DESDE.toISOString()}${ENVIAR ? "" : "  (simulação: nada foi disparado)"}`);
  pedidos.forEach((p) => console.log(`  ${p.criado_em.toISOString().slice(0, 16)}  ${p.id}  ${p.plano}  ${p.nome}`));
  if (!ENVIAR || !pedidos.length) return;

  let ok = 0, pulados = 0, falhas = 0;
  for (const [i, p] of pedidos.entries()) {
    if (i) await esperar(INTERVALO);
    const ainda = await prisma.pedidoEs.findFirst({ where: { id: p.id, ...PARADO }, select: { id: true } });
    if (!ainda) { pulados++; console.log(`pulado  ${p.id} (já ${TIPO === "envio" ? "recebeu o e-mail" : "começou a gerar"})`); continue; }

    /* --webhook=URL chama o fluxo do n8n direto (mesmo corpo que o painel manda), sem depender da variável do painel */
    const r = await (WEBHOOK
      ? fetch(WEBHOOK, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedido_id: p.id, payment_id: p.id, tipo: TIPO, ...(TIPO === "pagina" ? { link_pagina: p.link_pagina, reenvio: false } : {}),
          // mesmo corpo do dispararEstiloEs (lib/video-es-producao.ts)
          ...(TIPO === "estilo" ? { nome: p.nome, email: String(p.email || "").split("?")[0], idioma: p.idioma || "es", letra: p.letra, estilo: p.estilo, estilo2: p.estilo2 } : {}) }) })
      : fetch(`${PAINEL}/api/es/trigger/${encodeURIComponent(p.id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-checkout-secret": SEGREDO },
          body: JSON.stringify({ tipo: TIPO }),
        })).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
    if (r.ok) { ok++; console.log(`ok      ${p.id}`); }
    else { falhas++; console.log(`FALHOU  ${p.id}  HTTP ${r.status}  ${(await r.text()).slice(0, 200)}`); }
  }
  console.log(`\nDisparados: ${ok} · pulados: ${pulados} · falhas: ${falhas}`);
}

main()
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
