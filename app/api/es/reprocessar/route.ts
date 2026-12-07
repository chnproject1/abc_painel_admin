import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { FILTROS_ES } from "@/lib/es-resumo";
import { refazerVideoEs, dispararEstiloEs, dispararCartoonEs, versaoDoVideo } from "@/lib/video-es-producao";
import { ESPERA_FOTOS_MIN } from "@/lib/es-ofertas";

/**
 * Reprocessa geração e envio da operação ES — o que travou no caminho.
 *
 *   POST /api/es/reprocessar              header x-callback-secret
 *   POST /api/es/reprocessar?simular=1    só lista o que faria, sem disparar
 *   POST /api/es/reprocessar?liberar=1    zera as tentativas de quem está NO LIMITE e roda
 *                                         a rodada na hora (botão do painel ES; com
 *                                         &simular=1 só conta). Aceita o login ADMIN do painel.
 *
 * Chamado a cada 10 min pelo Power Automate ("abcMusic - ES - Reprocessa
 * Geração e Envio": Recurrence → este HTTP). A regra fica toda aqui:
 *
 *   etapa   travado quando                                   espera    limite
 *   musica  pago e sem música (inclusive erro de geração)    30 min    2 (gasta Suno)
 *   smtp    algo pronto e não entregue (música, página, estilo  30 min    2
 *           ou vídeo): envio geral pelo e-mail de suporte (SMTP,
 *           fluxo "ES - Envio SMTP"). O Resend fica só no envio
 *           inicial: erro nele quase sempre é a caixa do cliente.
 *   estilo comprou o estilo, música 1 pronta, estilo não     30 min    2 (gasta Suno)
 *           gerado nem entregue (inclusive erro de geração)
 *   video   erro, ou parado em produção > VIDEO_TRAVADO_MIN   —         3
 *   cartoon vídeo com letra (Order 1) que não saiu: Plus sem    —         3
 *           fotos depois de ESPERA_FOTOS_MIN (sai sem fotos) ou
 *           esperando com a música pronta há > 30 min (disparo perdido)
 *
 * "Espera" conta da compra e também do último reprocesso da mesma etapa, pra
 * não disparar de novo antes do fluxo anterior terminar. Passou do limite,
 * para de tentar e fica na visão geral como pendência pra resolver na mão.
 * A confirmação do vídeo não entra aqui: tem o reenvio próprio
 * (/api/es/video/confirmacoes).
 */

const ETAPAS = {
  musica: { espera: 30, limite: 2, coluna: "reprocesso_musica" },
  smtp:   { espera: 30, limite: 2, coluna: "reprocesso_envio" },
  video: { espera: 0,  limite: 3, coluna: "reprocesso_video" },
  estilo: { espera: 30, limite: 2, coluna: "up_tentativa_geracao" },
  cartoon: { espera: 0, limite: 3, coluna: "reprocesso_video" },
} as const;
type Etapa = keyof typeof ETAPAS;

const LOTE = 20;   // por etapa, por execução

async function autorizado(req: NextRequest): Promise<boolean> {
  const secret = process.env.ES_N8N_SECRET || process.env.ES_CHECKOUT_SECRET || process.env.US_N8N_SECRET || process.env.US_CHECKOUT_SECRET;
  if (!secret) return true; // sem segredo configurado, rota aberta (igual ao /api/es/n8n)
  const token =
    req.headers.get("x-callback-secret") ??
    req.headers.get("x-checkout-secret") ??
    req.nextUrl.searchParams.get("secret");
  if (token === secret) return true;
  // Botão do painel: só ADMIN
  const session = await getServerSession(authOptions);
  return (session?.user as any)?.role === "ADMIN";
}

const minAtras = (min: number) => new Date(Date.now() - min * 60000);

/** Pago, com a música pronta, e algo já pronto que não foi entregue: o que o envio geral resolve */
const SMTP_PENDENTE = {
  status: "pago", link_audio: { not: null },
  OR: [
    { entrega_email: false },
    { AND: [FILTROS_ES.pagina_pendente()] },
    { AND: [FILTROS_ES.estilo_pendente()], link_audio2: { not: null } },
    { video: { is: { producao: "concluido", entrega_email: false } } },
  ],
};

/** Mesmo disparo dos botões do pedido (/api/es/trigger) */
async function chamarN8n(env: string, corpo: Record<string, unknown>): Promise<string> {
  const url = process.env[env] || process.env[env.replace(/^ES_/, "US_")];
  if (!url) return "sem_url";
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? "disparado" : `n8n_${r.status}`;
  } catch (e: any) {
    return "erro: " + (e?.message ?? "rede");
  }
}

/** O que cada etapa dispara */
const DISPARO: Record<Etapa, (id: string) => Promise<string>> = {
  musica: (id) => chamarN8n("ES_N8N_WEBHOOK_URL", { pedido_id: id, payment_id: id, tipo: "principal" }),
  smtp:   (id) => chamarN8n("ES_N8N_ENVIO_SMTP_WEBHOOK_URL", { pedido_id: id, payment_id: id, tipo: "envio_smtp" }),
  video: (id) => refazerVideoEs(id),
  estilo: (id) => dispararEstiloEs(id, true),
  cartoon: (id) => dispararCartoonEs(id),
};

/** Quem está travado em cada etapa (as regras de "pendente"/"erro" do painel + espera e limite) */
function ondeTravado(etapa: Etapa) {
  const { espera, limite, coluna } = ETAPAS[etapa];
  const naoRecente = espera
    ? [{ criado_em: { lt: minAtras(espera) } }, { OR: [{ reprocesso_em: null }, { reprocesso_em: { lt: minAtras(espera) } }] }]
    : [];
  const regra =
    etapa === "musica" ? { status: "pago", link_audio: null, gerou_musica: false }
    // atualizado_em: o e-mail do estilo/vídeo sai logo depois de gerar — espera ele antes de mandar de novo
    : etapa === "smtp" ? { AND: [SMTP_PENDENTE], atualizado_em: { lt: minAtras(espera) } }
    // atualizado_em: o music_ready (que dispara o estilo) mexe na linha — sem
    // isto, um estilo disparado há 2 min seria disparado de novo (Suno em dobro)
    : etapa === "cartoon" ? { status: "pago", link_audio: { not: null }, video: { is: {
        opcoes: { path: ["modelo"], equals: "cartoon" },
        OR: [
          { producao: "aguardando_fotos", criado_em: { lt: minAtras(ESPERA_FOTOS_MIN) } },
          { producao: { in: ["aguardando_musica", "fotos_enviadas"] }, atualizado_em: { lt: minAtras(30) } },
        ],
      } } }
    : etapa === "estilo" ? { AND: [FILTROS_ES.estilo()], status: "pago", link_audio: { not: null }, up_gerou_musica: false, up_entrega_email: false, atualizado_em: { lt: minAtras(espera) } }
    : { AND: [FILTROS_ES.video_erro()], link_audio: { not: null } };
  return { AND: [regra, ...naoRecente, { [coluna]: { lt: limite } }] };
}

/* Quem esgotou as tentativas, por etapa: a contagem do fim da rodada e o "liberar" do painel */
const NO_LIMITE = {
  musica: { coluna: "reprocesso_musica",    where: { status: "pago", link_audio: null, gerou_musica: false, reprocesso_musica: { gte: ETAPAS.musica.limite } } },
  envio:  { coluna: "reprocesso_envio",     where: { AND: [SMTP_PENDENTE], reprocesso_envio: { gte: ETAPAS.smtp.limite } } },
  video:  { coluna: "reprocesso_video",     where: { AND: [FILTROS_ES.video_erro()], reprocesso_video: { gte: ETAPAS.video.limite } } },
  estilo: { coluna: "up_tentativa_geracao", where: { AND: [FILTROS_ES.estilo()], status: "pago", up_gerou_musica: false, up_entrega_email: false, up_tentativa_geracao: { gte: ETAPAS.estilo.limite } } },
} as const;
type NoLimite = keyof typeof NO_LIMITE;

async function contarNoLimite() {
  const chaves = Object.keys(NO_LIMITE) as NoLimite[];
  const n = await Promise.all(chaves.map((k) => prisma.pedidoEs.count({ where: NO_LIMITE[k].where as any })));
  return Object.fromEntries(chaves.map((k, i) => [k, n[i]])) as Record<NoLimite, number>;
}

export async function POST(req: NextRequest) {
  if (!(await autorizado(req))) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const simular = req.nextUrl.searchParams.get("simular") === "1";

  /* LIBERAR (botão do painel): depois de resolver a causa (ex.: crédito da Suno), quem
     esgotou as tentativas volta a ter as mesmas tentativas de um pedido novo. Só zera
     o contador; quem dispara é a rodada abaixo (e as próximas, a cada 10 min). */
  let liberados: Record<NoLimite, number> | null = null;
  if (req.nextUrl.searchParams.get("liberar") === "1") {
    if (simular) return NextResponse.json({ success: true, simulado: true, no_limite: await contarNoLimite() });
    liberados = {} as Record<NoLimite, number>;
    for (const k of Object.keys(NO_LIMITE) as NoLimite[]) {
      const r = await prisma.pedidoEs.updateMany({ where: NO_LIMITE[k].where as any, data: { [NO_LIMITE[k].coluna]: 0, reprocesso_em: null } });
      liberados[k] = r.count;
    }
  }

  const saida: Record<string, { id: string; tentativa: number; resultado: string }[]> = {};
  for (const etapa of Object.keys(ETAPAS) as Etapa[]) {
    const { coluna } = ETAPAS[etapa];
    const pedidos = await prisma.pedidoEs.findMany({
      where: ondeTravado(etapa) as any,
      select: { id: true, [coluna]: true, link_audio2: true, video: { select: { opcoes: true } } } as any,
      orderBy: { criado_em: "asc" },
      take: LOTE,
    }) as any[];

    saida[etapa] = [];
    for (const p of pedidos) {
      /* vídeo pedido com a música do outro ritmo (versão 2) que ainda não chegou: não está travado,
         está esperando — quem dispara é o up_music_ready. (No código e não no filtro: o filtro de
         JSON do banco deixa de fora as linhas sem a marca "versao", que são quase todas.) */
      if (etapa === "cartoon" && !p.link_audio2 && versaoDoVideo(p.video?.opcoes) === 2) continue;
      const tentativa = Number(p[coluna] ?? 0) + 1;
      if (simular) { saida[etapa].push({ id: p.id, tentativa, resultado: "simulado" }); continue; }
      // Conta antes de disparar: se o n8n travar, não fica tentando pra sempre
      await prisma.pedidoEs.update({ where: { id: p.id }, data: { [coluna]: { increment: 1 }, reprocesso_em: new Date() } });
      saida[etapa].push({ id: p.id, tentativa, resultado: await DISPARO[etapa](p.id) });
    }
  }

  // Quem esgotou as tentativas: fica pra resolver na mão (visão geral / botão do painel)
  return NextResponse.json({
    success: true, simulado: simular,
    ...(liberados ? { liberados } : {}),
    ...saida,
    no_limite: await contarNoLimite(),
  });
}
