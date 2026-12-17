import { ehModeloVideo, modeloDoVideo } from "@/lib/video-modelos";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { gerarToken, linkFotosEs, linkVerVideoEs, urlPublica } from "@/lib/video";
import { liberacoes, dsFoiOfertado, montarPlanoEs, dsTipoDe, OFERTA_DO_PRODUTO, funilNovoEs } from "@/lib/es-ofertas";
import { avisarVideoLiberadoEs, dispararPaginaEs, dispararEstiloEs, garantirVideoCartoonEs, ehCartoon, versaoDoVideo } from "@/lib/video-es-producao";
import { marcarRastreio } from "@/lib/es-rastreio";
import { corrigirEmail } from "@/lib/email-corrigir";
import { garantirLinkApp } from "@/lib/app-link";

/**
 * Entrada de pedidos da operação ES (LATAM) (model PedidoEs).
 *
 * O checkout chama esta rota uma vez por etapa do funil, sempre com o mesmo
 * `id` do Stripe. Todas as escritas são absolutas (nunca incrementam), então
 * reenviar a mesma ação reescreve os mesmos valores em vez de duplicar.
 *
 * Funil: venda inicial -> up1 (página Premium) -> up2 (estilo extra)
 *        -> ds1 (comprou só o estilo: oferece a página), ds2 (comprou só a
 *           página: oferece o estilo) ou ds3 (recusou os dois: os dois juntos).
 *           O estilo escolhido chega em `estilo2`, junto com a compra. Pedido
 *           sem `estilo2` é do funil antigo, em que o up2/ds2/ds3 era o vídeo.
 *           Os três gravam em ds_status; qual foi se deduz pelo que já estava
 *           pago. Regras em lib/es-ofertas.ts.
 *
 * Vídeo (up2 ou ds que inclui o vídeo): a produção fica em PedidoVideoEs. A
 * linha é criada aqui, na hora em que a venda libera o vídeo, e a resposta
 * devolve `video_token` / `video_link` pro funil mandar o cliente pra página
 * de fotos (e pro n8n pôr o mesmo link no e-mail).
 *
 * Proteção: se ES_CHECKOUT_SECRET (ou a antiga US_CHECKOUT_SECRET) estiver definida no ambiente, exige o header
 * `x-checkout-secret`. Sem a variável a rota fica aberta — mesmo padrão do
 * /api/n8n, para permitir configurar depois sem quebrar quem já chama.
 */

const TIERS = ["basic", "silver"];

const ACOES = [
  "update",
  "pago",
  "up1_pago", "up1_recusado",
  "up2_pago", "up2_recusado",
  "ds_pago",  "ds_recusado",
  "finalizar",
];

/**
 * Nomes que o funil (Netlify) manda -> colunas do model PedidoEs.
 * Ver CONTRATO-PAINEL.md do repositório do funil.
 * `phone`, `cpf` e `currency` chegam mas são ignorados: a operação ES não coleta
 * telefone nem documento, e a moeda é sempre USD nesta tabela.
 */
const MAPA_FUNIL: Record<string, string> = {
  name: "nome",       nome: "nome",
  email: "email",     mail: "email",
  plan: "plano",      plano: "plano",
  status: "status",
  estilo: "estilo",   letra: "letra",   idioma: "idioma",
  estilo2: "estilo2",
  // V3: a música da prévia (gravada antes do pagamento) — o n8n entrega essa, sem gerar outra
  suno_task_id: "suno_task_id", song_id: "song_id",
  // order bumps do checkout: produto marcado em cada um ("video", "lookalike") e o valor em US$
  bump1: "bump1", bump1_valor: "bump1_valor",
  bump2: "bump2", bump2_valor: "bump2_valor",
  nomefiscal: "nomefiscal",
  comprador: "comprador",
  zip: "zip_code",    zip_code: "zip_code",
  pais: "pais",
  utm_source: "utm_source",     utm_campaign: "utm_campaign",
  utm_medium: "utm_medium",     utm_content: "utm_content",
  utm_term: "utm_term",         utm_id: "utm_id",
  fbclid: "fbclid",   ttclid: "ttclid",   pixel_id: "pixel_id",
  fbp: "fbp",         ttp: "ttp",         user_agent: "user_agent",
  ip: "ip",           funil: "funil",     recovery_id: "recovery_id",
  canal: "canal",     // "app" | "premium" (ver CANAIS)
  // Trava de duplicado da central de webhooks: o cs_ da Stripe que JÁ foi processado (produção avisada).
  // Só a central escreve, no marcarPago; os sites e a volta da Stripe nunca mandam este campo.
  stripe_session: "stripe_session",
  recuperacao_motivo: "recuperacao_motivo",
  upsell: "upsell",
  upsell_status: "upsell_status",
  upsell_amount: "upsell_amount",
  upsell_payment_id: "upsell_payment_id",
  upsell_erro: "upsell_erro",
  upsell_n8n: "upsell_n8n",
};

/** Valores aceitos em PedidoEs.canal. Qualquer outro é ignorado (vazio = quiz). */
const CANAIS = ["app", "premium"];

const lista = (v: unknown): string[] =>
  String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/**
 * Traduz o registro bruto do funil para os status e valores por oferta que o
 * portal usa. Nomes que o funil manda: pagina = up1, estilo = up2 (o `video` e o
 * antigo `versoes` ainda são aceitos), ds / ds1 / ds2 / ds3 = downsell
 * (o antigo `combo` também). Qual downsell foi se deduz pelo que já estava pago.
 *
 * No funil ES, `upsell` lista os PRODUTOS pagos ('video,ds1'), alinhados com
 * `upsell_amount`. Nos pedidos antigos do US ela listava entregáveis, e só o
 * sufixo `_ds` do plano identificava o combo.
 */
function derivarOfertas(linha: {
  plano?: string | null;
  upsell?: string | null;
  upsell_status?: string | null;
  upsell_amount?: string | null;
  upsell_erro?: string | null;
}) {
  const out: Record<string, unknown> = {};
  const plano = linha.plano ?? "";

  if (linha.upsell_status === "recusado") {
    // O produto recusado vem no início do upsell_erro, no formato "produto:codigo"
    const produto = String(linha.upsell_erro ?? "").split(":")[0].replace("-teste", "");
    // Funil de 2026-10-30 (lib/es-ofertas.ts): página → coluna up1, estilo → coluna up2
    if (produto === "pagina_up" || produto === "pagina_ds") { out.up1_status = "recusado"; return out; }
    if (produto === "estilo_up" || produto === "estilo_ds") { out.up2_status = "recusado"; return out; }
    if (produto in OFERTA_DO_PRODUTO) return out;   // vídeo / ds4: nada a marcar
    if (produto === "pagina")  out.up1_status = "recusado";
    if (produto === "estilo" || produto === "versoes" || produto === "video") out.up2_status = "recusado";
    if (produto === "combo"   || /^ds[123]?$/.test(produto)) out.ds_status  = "recusado";
    return out;
  }

  if (linha.upsell_status !== "pago") return out;

  const entregues = lista(linha.upsell);
  const valores   = lista(linha.upsell_amount);
  const soma = (arr: string[]) => arr.reduce((t, v) => t + (parseFloat(v) || 0), 0);

  const ehDs = (e: string) => /^ds[123]?$/.test(e) || e === "combo";

  // Pedido antigo do funil US: o combo gravava os entregáveis ('pagina,versoes')
  // e só o `_ds` do plano dizia que foi downsell — uma cobrança só, valor somado.
  if (/_ds$/.test(plano) && !entregues.some(ehDs)) {
    out.ds_status = "pago";
    const total = soma(valores);
    if (total > 0) out.ds_valor = total;
    return out;
  }

  // Funil ES: um produto por cobrança ('video,ds1'), na mesma posição do
  // valor ('23.00,9.00'). O downsell pode vir depois de um upsell pago, então
  // cada valor fica com a oferta dele — nunca somar.
  entregues.forEach((produto, i) => {
    const v = parseFloat(valores[i] ?? "");
    /* Funil de 2026-10-30: registro por PRODUTO, sem downsell deduzido. O vídeo
       (video_up / video_ds) vai no bump1, que o create-upsell grava junto. O ds4
       entrega os três: o valor se divide em 3 (vídeo, página e estilo). */
    const p = produto.replace(/-teste$/, "");
    if (p === "pagina_up" || p === "pagina_ds") {
      out.up1_status = "pago";
      if (Number.isFinite(v)) out.up1_valor = v;
      return;
    }
    if (p === "estilo_up" || p === "estilo_ds") {
      out.up2_status = "pago";
      if (Number.isFinite(v)) out.up2_valor = v;
      return;
    }
    if (p === "combo4") {
      out.up1_status = "pago";
      out.up2_status = "pago";
      if (Number.isFinite(v)) { out.up1_valor = Math.round((v / 3) * 100) / 100; out.up2_valor = Math.round((v / 3) * 100) / 100; }
      return;
    }
    /* Extras pedidos PELO APP (lib/app-extras.ts): o estilo fica na coluna up2, como o
       do funil; o vídeo vai no bump1, que a rota /api/app/extra grava junto. Sem isto,
       um `update` qualquer neste pedido rederivava os status e apagava o extra. */
    if (p === "estilo_app") {
      out.up2_status = "pago";
      if (Number.isFinite(v)) out.up2_valor = v;
      return;
    }
    if (p === "video_app") return;
    if (p === "libro_app") return;   // livro da canção (lib/libro.ts): mora no Supabase, não mexe em coluna nenhuma daqui
    if (p in OFERTA_DO_PRODUTO) return;   // video_up / video_ds: bump1
    if (produto === "pagina") {
      out.up1_status = "pago";
      if (Number.isFinite(v)) out.up1_valor = v;
    }
    if (produto === "estilo" || produto === "versoes" || produto === "video") {
      out.up2_status = "pago";
      if (Number.isFinite(v)) out.up2_valor = v;
    }
    if (ehDs(produto)) {
      out.ds_status = "pago";
      if (Number.isFinite(v)) out.ds_valor = v;
    }
  });

  return out;
}

function ok(data: object) {
  return NextResponse.json({ success: true, ...data });
}

function erro(msg: string, status = 500) {
  return NextResponse.json({ success: false, error: msg }, { status });
}

function autorizado(req: NextRequest): boolean {
  const secret = process.env.ES_CHECKOUT_SECRET || process.env.US_CHECKOUT_SECRET;   // US_ aceito até a troca no Easypanel
  if (!secret) return true; // sem segredo configurado, rota aberta
  const token =
    req.headers.get("x-checkout-secret") ?? req.nextUrl.searchParams.get("secret");
  return token === secret;
}

// Aviso devolvido no corpo enquanto a rota estiver sem segredo configurado
function avisoSeguranca() {
  return (process.env.ES_CHECKOUT_SECRET || process.env.US_CHECKOUT_SECRET)
    ? undefined
    : "ES_CHECKOUT_SECRET não configurada — rota aberta a qualquer chamador";
}

/** Extrai o tier (basic|silver) de um plano já montado, ex: "basic_up1_up2" */
function tierDe(plano: string | null | undefined): string {
  return plano?.startsWith("silver") ? "silver" : "basic";
}

/* O plano é derivado em lib/es-ofertas.ts (montarPlanoEs): o `_ds` se soma
   aos sufixos de upsell, porque agora o downsell pode vir junto com um deles. */

/** Garante a linha de produção do vídeo quando a venda libera o vídeo. Idempotente. */
async function garantirVideo(id: string, ofertas: { up1_status?: string | null; up2_status?: string | null; ds_status?: string | null; estilo2?: string | null }) {
  if (!liberacoes(ofertas).video) return null;
  let v = await prisma.pedidoVideoEs.findUnique({ where: { pedido_id: id }, select: { token: true, producao: true, video_path: true } });
  if (!v) {
    v = await prisma.pedidoVideoEs.create({ data: { pedido_id: id, token: gerarToken() }, select: { token: true, producao: true, video_path: true } });
    // Vídeo acabou de ser liberado: e-mail com o link das fotos, na hora
    await avisarVideoLiberadoEs(id, v.token);
  }
  return { video_token: v.token, video_link: linkFotosEs(v.token), video_producao: v.producao, video_ver_link: linkVerVideoEs(v.token), video_url: urlPublica(v.video_path) };
}

function valorNumerico(v: any): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : undefined;
}

/* ─────────────── GET — dados do pedido para as automações ─────────────── */

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return erro("Não autorizado", 401);

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return erro("id obrigatório", 400);

  const p = await prisma.pedidoEs.findUnique({ where: { id }, include: { video: true } });
  if (!p) return NextResponse.json({ data: {} });

  // O n8n usa isto para decidir o que entregar
  const lib = liberacoes(p);
  const entrega_pagina = lib.pagina;
  const entrega_video  = lib.video;
  const entrega_estilo = lib.estilo;

  // O funil fechou quando todas as ofertas que chegaram a ser exibidas
  // têm resposta. O ds é exibido se alguma das duas foi recusada.
  const funil_completo =
    p.up1_status !== null &&
    p.up2_status !== null &&
    (!dsFoiOfertado(p) || p.ds_status !== null);

  return NextResponse.json({
    data: {
      id: p.id,
      status:     p.status,
      // a central e a fila de pedidos leem isto pra saber se o pagamento já foi processado
      stripe_session: p.stripe_session,
      up1_status: p.up1_status,
      up2_status: p.up2_status,
      ds_status:  p.ds_status,
      // Devolvido com os MESMOS nomes usados na escrita, e também com os
      // nomes das colunas — o funil lê `plan`/`email`/`zip`, o n8n lê os dois.
      plano:      p.plano,
      plan:       p.plano,
      nome:       p.nome,
      name:       p.nome,
      email:      p.email,
      mail:       p.email,
      valor:      p.valor,
      amount:     p.valor,
      zip_code:   p.zip_code,
      zip:        p.zip_code,
      nomefiscal: p.nomefiscal,
      comprador:  p.comprador,
      pais:       p.pais,
      idioma:     p.idioma,
      estilo:     p.estilo,
      estilo2:    p.estilo2,
      letra:      p.letra,

      // Registro bruto do funil
      upsell:            p.upsell,
      upsell_status:     p.upsell_status,
      upsell_amount:     p.upsell_amount,
      upsell_payment_id: p.upsell_payment_id,
      upsell_erro:       p.upsell_erro,
      upsell_n8n:        p.upsell_n8n,
      up1_valor:  p.up1_valor,
      up2_valor:  p.up2_valor,
      ds_valor:   p.ds_valor,

      // Sinais de controle para a automação
      entrega_pagina,
      entrega_video,
      entrega_estilo,
      // Vídeo cartoon (order bump) — só da música principal
      bump1: p.bump1, bump1_valor: p.bump1_valor,
      bump2: p.bump2, bump2_valor: p.bump2_valor,
      entrega_video_cartoon: lib.video_cartoon && !!p.video && ehCartoon(p.video.opcoes),
      video_template:        modeloDoVideo(p.video?.opcoes),
      video_lookalike:       lib.lookalike,
      /* Com qual versão da canção o vídeo é feito (1 = original, 2 = a do outro ritmo) e os
         dados DELA — é isto que o fluxo "ES - Vídeo Letra" usa. Na versão 2 não há o código
         da tarefa da Suno (o portal não guarda): o fluxo tira os tempos da letra pelo áudio. */
      ...(() => {
        const v2 = versaoDoVideo(p.video?.opcoes) === 2;
        return {
          video_versao:       v2 ? 2 : 1,
          video_musica_url:   v2 ? p.link_audio2 : p.link_audio,
          video_estilo:       v2 ? p.estilo2 : p.estilo,
          video_song_id:      v2 ? p.song_id2 : p.song_id,
          video_suno_task_id: v2 ? null : p.suno_task_id,
        };
      })(),
      video_fotos:           p.video && ehCartoon(p.video.opcoes) && Array.isArray(p.video.fotos)
                               ? (p.video.fotos as any[]).map((f) => urlPublica(f.path)).filter(Boolean) : [],
      ds_tipo: p.ds_status === "pago" ? dsTipoDe(p) : null,
      funil_completo,

      // Vídeo (upsell 2) — produção em PedidoVideoEs
      video_token:    p.video?.token ?? null,
      video_link:     p.video ? linkFotosEs(p.video.token) : null,      // página de fotos
      video_ver_link: p.video ? linkVerVideoEs(p.video.token) : null,   // página do vídeo pronto
      video_producao: p.video?.producao ?? null,
      video_url:      urlPublica(p.video?.video_path),
      video_entrega_email: p.video?.entrega_email ?? false,

      // Produção — música 1
      gerou_musica: p.gerou_musica,
      song_id:      p.song_id,
      suno_task_id: p.suno_task_id,   // vídeo cartoon: letra com tempos pela API do Suno; V3: a música da prévia
      funil:        p.funil,          // abc-es-v3 = V3 (a música já existe: o n8n não gera outra)
      link_pagina:  p.link_pagina,
      link_basica:  p.link_basica,
      link_audio:   p.link_audio,
      link_mp4:     p.link_mp4,
      // app (abcmusic-app): link com token pra criar a senha. Pedido pago sem link (o e-mail foi
      // corrigido e o link antigo, que leva o e-mail dentro, foi apagado): nasce aqui, com o e-mail de agora.
      link_app:     p.link_app || (await garantirLinkApp(p.id)),
      // Era o link de EDIÇÃO da página (…?editar=<token>). Desde 2026-12-01 a foto se troca
      // só no app, e a página não tem modo de edição: o campo continua existindo, com o link
      // comum, pra um e-mail do n8n que ainda o use não sair com link vazio.
      link_pagina_editar: p.link_pagina || p.link_basica || null,
      data_entrega: p.data_entrega,
      entrega_email: p.entrega_email,
      pagina_entrega_email: p.pagina_entrega_email,

      // Produção — música 2 (estilo extra; nos pedidos antigos do US, músicas 2 e 3)
      up_gerou_musica: p.up_gerou_musica,
      song_id2:     p.song_id2,
      link_pagina2: p.link_pagina2,
      link_basica2: p.link_basica2,
      link_audio2:  p.link_audio2,
      song_id3:     p.song_id3,
      link_pagina3: p.link_pagina3,
      link_basica3: p.link_basica3,
      link_audio3:  p.link_audio3,
      up_data_entrega:  p.up_data_entrega,
      up_entrega_email: p.up_entrega_email,

      // Rastreamento
      utm_source:   p.utm_source,
      utm_campaign: p.utm_campaign,
      utm_medium:   p.utm_medium,
      utm_content:  p.utm_content,
      utm_term:     p.utm_term,
      utm_id:       p.utm_id,
      fbclid:       p.fbclid,
      ttclid:       p.ttclid,
      pixel_id:     p.pixel_id,
      ip:           p.ip,
      fbp:          p.fbp,
      ttp:          p.ttp,
      user_agent:   p.user_agent,

      // Rastreio por oferta (UTMify/Meta/TikTok) — o fluxo pode checar antes de reenviar
      rastreado:     p.rastreado,
      up1_rastreado: p.up1_rastreado,
      up2_rastreado: p.up2_rastreado,
      ds_rastreado:  p.ds_rastreado,
    },
  });
}

/* Pedido de recuperação pago (recovery_id = original): o original vira
   'recuperado', igual ao BR. Só mexe se ele ainda estiver pendente. */
async function marcarOriginalRecuperado(id: string) {
  const filho = await prisma.pedidoEs.findUnique({ where: { id }, select: { status: true, recovery_id: true } });
  if (filho?.status !== "pago" || !filho.recovery_id) return;
  await prisma.pedidoEs.updateMany({ where: { id: filho.recovery_id, status: "pendente" }, data: { status: "recuperado" } });
}

/* ─────────────── POST — criação e etapas do funil ─────────────── */

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return erro("Não autorizado", 401);

  let data: any;
  try {
    data = await req.json();
  } catch {
    return erro("JSON inválido", 400);
  }

  if (!data.id) return erro("id obrigatório", 400);
  if (data.video_template != null && !ehModeloVideo(data.video_template)) return erro("video_template inválido", 400);
  const aviso = avisoSeguranca();

  /* ── Sem action: cria ou atualiza o pedido vindo do checkout ── */
  if (!data.action) {
    const tier = TIERS.includes(data.plan) ? data.plan : "basic";

    const base = {
      nome:         data.name        || "",
      email:        corrigirEmail(data.mail || data.email),
      nomefiscal:   data.nomefiscal  || null,
      zip_code:     data.zip_code    || null,
      idioma:       data.idioma      || "es",
      // O checkout novo pode ou não mandar o país; sem ele fica LATAM (venda pra toda a região)
      pais:         data.pais        || "LATAM",
      estilo:       data.estilo      || null,
      letra:        data.letra       || null,
      utm_source:   data.utm_source  || null,
      utm_campaign: data.utm_campaign|| null,
      utm_medium:   data.utm_medium  || null,
      utm_content:  data.utm_content || null,
      utm_term:     data.utm_term    || null,
      utm_id:       data.utm_id      || null,
      fbclid:       data.fbclid      || null,
      ttclid:       data.ttclid      || null,
      pixel_id:     data.pixel_id    || null,
      ip:           data.ip          || null,
      funil:        data.funil       || null,
      canal:        CANAIS.includes(data.canal) ? data.canal : null,
      // V3: música da prévia (o n8n entrega essa em vez de gerar outra)
      suno_task_id: data.suno_task_id || null,
      song_id:      data.song_id      || null,
      recovery_id:  data.recovery_id || null,
      // order bump marcado na oferta (vai na mesma cobrança da Stripe)
      bump1:        data.bump1       || null,
      bump1_valor:  valorNumerico(data.bump1_valor) ?? null,
      bump2:        data.bump2       || null,
      bump2_valor:  valorNumerico(data.bump2_valor) ?? null,
    };

    const pedido = await prisma.pedidoEs.upsert({
      where: { id: data.id },
      create: {
        id:          data.id,
        plano:       tier,
        status:      data.status || "pendente",
        valor:       valorNumerico(data.amount) ?? null,
        data_pedido: new Date(),
        ...base,
      },
      // Na reentrada do checkout, não sobrescreve o que já foi decidido
      // no funil (status das ofertas, plano, valores).
      update: Object.fromEntries(
        Object.entries(base).filter(([, v]) => v !== null && v !== ""),
      ),
    });

    return ok({ message: "Pedido registrado", plano: pedido.plano, aviso });
  }

  /* ── action 'rastreado': venda da frente registrada na UTMify/Meta/TikTok ──
     Mesmo formato do /api/checkout do BR, pra o fluxo de rastreio (Power
     Automate) ser copiado trocando só a URL e o segredo. O /api/es/n8n
     aceita a mesma ação. Não passa pelo switch: não mexe em status nem plano. */
  if (data.action === "rastreado") {
    // `oferta` = front | up1 | up2 | ds1 | ds2 | ds3 (sem ela, a frente) — ver lib/es-rastreio.ts
    const r = await marcarRastreio(String(data.id), String(data.oferta || "front"), data.rastreado !== false);
    if (!r.success && /não encontrado/.test(String(r.error))) return ok({ message: "Pedido não encontrado, ignorado" });
    return NextResponse.json(r, { status: r.success ? 200 : 400 });
  }

  /* ── Com action: etapas do funil ── */
  if (!ACOES.includes(data.action)) {
    return erro(`action desconhecida: ${data.action}. Válidas: ${ACOES.join(", ")}`, 400);
  }

  const atual = await prisma.pedidoEs.findUnique({
    where: { id: data.id },
    select: {
      plano: true, status: true,
      up1_status: true, up2_status: true, ds_status: true, estilo2: true,
      upsell: true, upsell_status: true, upsell_amount: true, upsell_erro: true,
    },
  });

  if (!atual) return erro("Pedido não encontrado", 404);

  /* ── update: merge genérico dos campos que o funil mandar ──
     Regra do contrato: mescla no registro só as colunas presentes no corpo e
     deixa as outras intactas. Nunca insere — se o id não existe, o 404 acima
     já respondeu. */
  if (data.action === "update") {
    const merge: any = {};
    const ignorados: string[] = [];

    for (const [chave, valor] of Object.entries(data)) {
      if (chave === "action" || chave === "id" || chave === "video_template") continue; // modelo fica em PedidoVideoEs.opcoes
      if (valor === undefined || valor === null || valor === "") continue;

      // amount vira Decimal na coluna valor
      if (chave === "amount") {
        const n = valorNumerico(valor);
        if (n !== undefined) merge.valor = n;
        continue;
      }
      // O funil manda estes por compatibilidade com o BR, mas a operação ES não usa
      if (chave === "phone" || chave === "cpf" || chave === "currency") continue;

      const coluna = MAPA_FUNIL[chave];
      if (coluna === "canal" && !CANAIS.includes(String(valor))) { ignorados.push(chave); continue; }
      if (coluna) merge[coluna] = coluna === "email" ? corrigirEmail(valor) : String(valor);
      else ignorados.push(chave);
    }

    if (Object.keys(merge).length === 0) {
      return erro("Nenhum campo conhecido para atualizar", 400);
    }

    // Deriva os status e valores por oferta a partir do estado já mesclado
    Object.assign(merge, derivarOfertas({
      plano:         merge.plano         ?? atual.plano,
      upsell:        merge.upsell        ?? atual.upsell,
      upsell_status: merge.upsell_status ?? atual.upsell_status,
      upsell_amount: merge.upsell_amount ?? atual.upsell_amount,
      upsell_erro:   merge.upsell_erro   ?? atual.upsell_erro,
    }));

    const pedido = await prisma.pedidoEs.update({
      where: { id: data.id },
      data: merge,
      select: {
        id: true, plano: true, status: true,
        up1_status: true, up2_status: true, ds_status: true, estilo2: true,
        valor: true, up1_valor: true, up2_valor: true, ds_valor: true,
      },
    });
    if (merge.status === "pago") await marcarOriginalRecuperado(pedido.id);
    const app_link = await garantirLinkApp(pedido.id);
    // pagamento com order bump de vídeo: cria a linha do vídeo cartoon (idempotente)
    if (merge.status === "pago" || merge.bump1 || merge.bump2) await garantirVideoCartoonEs(pedido.id, [], 1, modeloDoVideo(data));
    const video = await garantirVideo(pedido.id, pedido);
    // Compra da página / do estilo acabou de entrar: se a música já existe, sai agora
    if (!liberacoes(atual).pagina && liberacoes(pedido).pagina) await dispararPaginaEs(pedido.id);
    if (!liberacoes(atual).estilo && liberacoes(pedido).estilo) await dispararEstiloEs(pedido.id);

    return ok({
      message: `${Object.keys(merge).length} campo(s) atualizado(s)`,
      pedido,
      entrega_pagina: liberacoes(pedido).pagina,
      entrega_video:  liberacoes(pedido).video,
      entrega_estilo: liberacoes(pedido).estilo,
      ...(video ?? {}),
      ...(app_link ? { app_link } : {}),
      ...(ignorados.length ? { ignorados } : {}),
      aviso,
    });
  }

  const tier = tierDe(atual.plano);
  let { up1_status, up2_status, ds_status } = atual;
  const update: any = {};
  let alerta: string | undefined;

  switch (data.action) {
    case "pago":
      update.status = "pago";
      update.valor = valorNumerico(data.amount) ?? undefined;
      break;

    case "up1_pago":
      up1_status = "pago";
      update.up1_status = "pago";
      update.up1_valor = valorNumerico(data.amount) ?? undefined;
      break;

    case "up1_recusado":
      up1_status = "recusado";
      update.up1_status = "recusado";
      break;

    case "up2_pago":
      up2_status = "pago";
      update.up2_status = "pago";
      update.up2_valor = valorNumerico(data.amount) ?? undefined;
      break;

    case "up2_recusado":
      up2_status = "recusado";
      update.up2_status = "recusado";
      break;

    case "ds_pago":
      // Pode vir com up1 ou up2 já pago: é o downsell da oferta que faltou
      if (atual.up1_status === "pago" && atual.up2_status === "pago") {
        alerta = "downsell registrado com up1 e up2 já pagos — não havia o que ofertar";
      }
      ds_status = "pago";
      update.ds_status = "pago";
      update.ds_valor = valorNumerico(data.amount) ?? undefined;
      break;

    case "ds_recusado":
      ds_status = "recusado";
      update.ds_status = "recusado";
      break;

    // Cliente viu todas as ofertas: o que não foi comprado vira recusado,
    // deixando o funil fechado e a automação livre para começar.
    case "finalizar": {
      if (up1_status === null) { up1_status = "recusado"; update.up1_status = "recusado"; }
      if (up2_status === null) { up2_status = "recusado"; update.up2_status = "recusado"; }
      // O ds é ofertado a quem recusou pelo menos uma das duas
      if (!funilNovoEs(atual) && dsFoiOfertado({ up1_status, up2_status }) && ds_status === null) {
        ds_status = "recusado";
        update.ds_status = "recusado";
      }
      break;
    }
  }

  // O plano acompanha os status das ofertas
  /* Funil de 2026-10-30: o plano (silver_up1_ds2) vem pronto do create-upsell
     e não é recalculado. Nos antigos, o nome do downsell em `upsell` decide. */
  if (!funilNovoEs(atual)) update.plano = montarPlanoEs(tier, { up1_status, up2_status, ds_status, upsell: atual.upsell });

  const pedido = await prisma.pedidoEs.update({
    where: { id: data.id },
    data: update,
    select: {
      id: true, plano: true, status: true,
      up1_status: true, up2_status: true, ds_status: true, estilo2: true, bump1: true, bump2: true,
      valor: true, up1_valor: true, up2_valor: true, ds_valor: true,
    },
  });

  if (data.action === "pago") { await marcarOriginalRecuperado(pedido.id); await garantirVideoCartoonEs(pedido.id, [], 1, modeloDoVideo(data)); }
  // link do app: gerado quando fica pago, devolvido em todas as etapas (o funil usa no obrigado)
  const app_link = await garantirLinkApp(pedido.id);
  const lib = liberacoes(pedido);
  // vídeo de fotos (funil antigo) ou, no bump com lookalike, a página de fotos do vídeo cartoon
  let video: Record<string, unknown> | null = await garantirVideo(pedido.id, pedido);
  if (!video && lib.lookalike) {
    const v = await prisma.pedidoVideoEs.findUnique({ where: { pedido_id: pedido.id }, select: { token: true, opcoes: true } });
    if (v && ehCartoon(v.opcoes)) video = { video_token: v.token, video_link: linkFotosEs(v.token) };
  }
  // Compra da página acabou de entrar: se a música já existe, envia agora
  if (!liberacoes(atual).pagina && lib.pagina) await dispararPaginaEs(pedido.id);
  if (!liberacoes(atual).estilo && lib.estilo) await dispararEstiloEs(pedido.id);

  return ok({
    message: `Ação "${data.action}" aplicada`,
    pedido,
    entrega_pagina: lib.pagina,
    // true = o cliente tem fotos pra subir (vídeo de fotos, ou lookalike do vídeo cartoon)
    entrega_video:  lib.video || lib.lookalike,
    entrega_estilo: lib.estilo,
    ds_tipo: lib.ds_tipo,
    // Quando a venda libera o vídeo: pra onde mandar o cliente subir as fotos
    ...(video ?? {}),
    ...(app_link ? { app_link } : {}),
    ...(alerta ? { alerta } : {}),
    aviso,
  });
}
