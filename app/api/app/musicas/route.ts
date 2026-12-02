import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";
import { uuidDoLink, capasDe } from "@/lib/presentes";
import { linkFotosEs, linkVerVideoEs } from "@/lib/video";
import { liberacoes } from "@/lib/es-ofertas";
import { versaoDoVideo } from "@/lib/video-es-producao";
import { podePedir, ESTILOS_EXTRA } from "@/lib/app-extras";
import { temLibro, librosDe, estadoLibro, linkLibro, completarLibro, porVersoes } from "@/lib/libro";

/**
 * As músicas do cliente no app: os pedidos ES pagos com esse e-mail.
 *   GET ?email= → { musicas: [{ id, para, estilo, letra, audio, pagina, pronta, data }] }
 * Pedido pago ainda sem áudio aparece como "en producción" (pronta: false) — exceto na V3,
 * que manda previa_task: o app busca a música da prévia na Suno até o n8n entregar.
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const email = emailLimpo(req.nextUrl.searchParams.get("email"));
  if (!email) return NextResponse.json({ error: "email" }, { status: 400 });
  const pedidos = await prisma.pedidoEs.findMany({
    where: { email: { equals: email, mode: "insensitive" }, status: "pago" },
    orderBy: { criado_em: "desc" },
    take: 50,
    select: {
      id: true, nome: true, estilo: true, letra: true, link_audio: true, link_pagina: true, link_basica: true, gerou_musica: true, data_pedido: true, criado_em: true, funil: true, suno_task_id: true, song_id: true,
      /* extras da música (vídeo com a letra e outro ritmo): o que já tem e o que ainda dá pra pedir */
      status: true, up1_status: true, up2_status: true, ds_status: true, bump1: true, bump2: true, upsell: true, upsell_erro: true,
      estilo2: true, link_audio2: true, link_pagina2: true, link_basica2: true,
      video: { select: { token: true, producao: true, opcoes: true } },
    },
  });
  /* capa atual de cada página (a pessoa pode ter trocado pelo app ou pelo painel) */
  const uuidDe = (p: any) => uuidDoLink(p.link_pagina) || uuidDoLink(p.link_basica);
  const capas = await capasDe(pedidos.map(uuidDe));
  /* o livro de cada música que comprou um (mora na linha da página, no Supabase) */
  const comLibro = pedidos.filter(p => temLibro(p.upsell));
  const libros = comLibro.length ? await librosDe(comLibro.map(p => uuidDoLink(p.link_pagina))) : {};
  const libroDe = (p: (typeof pedidos)[number]) => {
    if (!temLibro(p.upsell)) return null;
    const u = uuidDoLink(p.link_pagina), l = libros[u];
    const estado = l ? estadoLibro(l) : "fotos";
    /* com as fotos e ainda sem páginas: os textos não saíram (IA fora do ar na hora) — tenta de novo, sem esperar */
    if (estado === "criando") void completarLibro(u, p.letra || "", p.nome);
    /* a outra versão da canção (outro ritmo) no livro: confere e só grava se mudou */
    if (l) void porVersoes(u, p, l);
    return { estado, link: linkLibro(p.link_pagina || "", u) };
  };
  return NextResponse.json({
    musicas: pedidos.map(p => ({
      id: p.id, para: p.nome, estilo: p.estilo || "", letra: p.letra || "",
      audio: p.link_audio || "",
      /* o link pra compartilhar: a Premium, senão a básica (na V3 a página vem sempre) */
      pagina: p.link_pagina || p.link_basica || "",
      capa: capas[uuidDe(p)] || "",
      pode_trocar_capa: Boolean(uuidDe(p)),
      pronta: Boolean(p.link_audio),
      /* V3: a música já existe desde a prévia (Suno). Enquanto o n8n não entrega
         (link_audio vazio), o app toca direto da Suno por este código. */
      previa_task: !p.link_audio && p.funil === "abc-es-v3" && p.suno_task_id ? p.suno_task_id : null,
      previa_song: !p.link_audio && p.funil === "abc-es-v3" ? (p.song_id || null) : null,
      /* letra sincronizada (karaokê): o app pede os tempos de cada palavra à Suno */
      suno_task: p.suno_task_id || null,
      suno_song: p.song_id || null,
      data: (p.data_pedido || p.criado_em).toISOString(),
      /* EXTRAS (um de cada por música). O app só mostra o estado; a regra mora em lib/app-extras.ts.
         vídeo: fotos = esperando as fotos da pessoa · criando · pronto (erro de produção aparece
         como "criando": quem resolve é o reprocessamento, não a cliente) */
      video: p.video ? {
        estado: p.video.producao === "concluido" ? "pronto" : p.video.producao === "aguardando_fotos" ? "fotos" : "criando",
        fotos: linkFotosEs(p.video.token),
        ver: linkVerVideoEs(p.video.token),
        /* feito com a outra versão da canção: o ritmo dela ("" = com a original) */
        ritmo: versaoDoVideo(p.video.opcoes) === 2 ? (p.estilo2 || "") : "",
      } : null,
      ritmo: liberacoes(p).estilo ? {
        estilo: p.estilo2 || "",
        audio: p.link_audio2 || "",
        pagina: p.link_pagina2 || p.link_basica2 || "",
      } : null,
      /* livro da canção: fotos = esperando as fotos da pessoa · criando · pronto (lib/libro.ts) */
      libro: libroDe(p),
      pode_pedir: podePedir(p),
    })),
    /* os estilos oferecidos no "outro ritmo" (os mesmos do funil) */
    estilos: ESTILOS_EXTRA,
  });
}
