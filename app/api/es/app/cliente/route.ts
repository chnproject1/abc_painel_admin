import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { uuidDoLink } from "@/lib/presentes";
import { librosDe, temLibro, estadoLibro, linkLibro } from "@/lib/libro";
import { liberacoes } from "@/lib/es-ofertas";
import { urlPublica } from "@/lib/video";
import { ehCartoon } from "@/lib/video-es-producao";
import { eventoDeTeste, arred, soma, nomeBonito, estadoPremium, inicioDoMes } from "@/lib/app-painel";

/**
 * A página de um cliente do app (/dashboard/app/cliente/[email]) — só admin.
 *   GET /api/es/app/cliente?email=…
 *
 * Devolve a conta, TODOS os pedidos pagos daquele e-mail (as canções: pelo app, do Premium
 * e as antigas do quiz) e as linhas da assinatura (assinou, renovou, cancelou).
 *
 * Cada pedido vai com o que o João olha no painel ES (pedido dele, 2026-12-02):
 *   entregas  uma linha por produto do pedido, com os três estados da seção "Entregas" da
 *             página de pedido: "ok" entregue · "espera" gerado e não enviado · "alarme" pago
 *             e nada gerado. Sai do PRÓPRIO pedido (vale para o que foi comprado no app e no
 *             funil); o registro do app só acrescenta quanto custou o extra (0 = do Premium).
 *   botoes    os links prontos, por grupo (a canção, o outro ritmo, vídeo e livro), como os
 *             da seção "Música" da página de pedido.
 * Ajustes (trocar capa, reprocessar, refazer textos) continuam na página do pedido.
 */
export const dynamic = "force-dynamic";

const ASSINATURA = ["assinou", "renovou", "cancelou"];
type Entrega = { rotulo: string; estado: "ok" | "espera" | "alarme"; texto: string; quando: Date | null; valor: number | null };
type Link = { rotulo: string; href: string };

const tres = (gerado: boolean, entregue: boolean): Pick<Entrega, "estado" | "texto"> =>
  entregue ? { estado: "ok", texto: "✓ Entregue" } : gerado ? { estado: "espera", texto: "● Gerado — aguardando envio" } : { estado: "alarme", texto: "✕ Pago — nada gerado" };
const LIBRO: Record<string, Pick<Entrega, "estado" | "texto">> = {
  pronto: { estado: "ok", texto: "✓ Pronto" }, criando: { estado: "espera", texto: "● Criando os textos" }, fotos: { estado: "espera", texto: "● Esperando as fotos do cliente" },
};
const audio = (url: string, nome: string) => `/api/download?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(`${nome || "audio"}.mp3`)}`;

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  if ((session.user as any).role !== "ADMIN") return NextResponse.json({ error: "Só admin" }, { status: 403 });

  const email = (req.nextUrl.searchParams.get("email") || "").trim().toLowerCase();
  const c = email ? await prisma.appCliente.findUnique({ where: { email } }) : null;
  if (!c) return NextResponse.json({ error: "Conta não encontrada" }, { status: 404 });
  const agora = new Date();

  let sem_registro = false;
  let ev: { criado_em: Date; tipo: string; valor: number; detalhe: string | null; pedido_id: string | null }[] = [];
  try {
    ev = await prisma.appEvento.findMany({ where: { email, tipo: { notIn: ["uso_dia", "lembrete"] } }, orderBy: [{ criado_em: "desc" }, { id: "desc" }], take: 1000, select: { criado_em: true, tipo: true, valor: true, detalhe: true, pedido_id: true } });
  } catch (e: any) {
    sem_registro = true;
    console.error("[es/app/cliente] registro indisponível (rodou o SQL da AppEvento?):", e?.message ?? e);
  }

  const pedidos = await prisma.pedidoEs.findMany({
    where: { status: "pago", email: { in: [email], mode: "insensitive" } }, orderBy: { criado_em: "desc" }, take: 300,
    select: {
      id: true, nome: true, comprador: true, canal: true, plano: true, valor: true, estilo: true, estilo2: true, criado_em: true,
      status: true, up1_status: true, up2_status: true, ds_status: true, bump1: true, bump2: true, upsell: true, upsell_erro: true,
      gerou_musica: true, entrega_email: true, data_entrega: true, link_pagina: true, link_basica: true, link_audio: true,
      pagina_entrega_email: true, pagina_data_entrega: true,
      up_gerou_musica: true, up_entrega_email: true, up_data_entrega: true, link_pagina2: true, link_basica2: true, link_audio2: true,
      video: { select: { entrega_email: true, entregue_em: true, video_path: true, opcoes: true } },
    },
  });
  const libros = await librosDe(pedidos.filter((p) => temLibro(p.upsell)).map((p) => uuidDoLink(p.link_pagina)));
  /* quanto custou o extra pedido pelo app (0 = do Premium); sem registro = não foi pelo app */
  const peloApp = (id: string, tipo: string) => ev.find((e) => e.pedido_id === id && e.tipo === tipo)?.valor ?? null;

  const premium = estadoPremium(c, agora), inicio = inicioDoMes(c, agora);
  const assinou = [...ev].reverse().find((e) => e.tipo === "assinou");
  return NextResponse.json({
    cliente: {
      email, nome: nomeBonito(pedidos.find((p) => nomeBonito(p.comprador))?.comprador) || null,
      teste: premium === "ativo" && eventoDeTeste(ev.find(e => e.tipo === "assinou" || e.tipo === "renovou")),
      criado_em: c.criado_em, senha: !!c.senha_hash, premium, premium_ate: c.premium_ate, plano: c.premium_plano,
      assinou_em: assinou?.criado_em ?? null, origem: assinou?.detalhe ?? null,
      cancoes_mes: premium === "ativo" ? pedidos.filter((p) => p.canal === "premium" && p.criado_em >= inicio).length : null,
      gasto: arred(soma(ev) + pedidos.filter((p) => p.canal === "app").reduce((t, p) => t + Number(p.valor ?? 0), 0)),
    },
    pedidos: pedidos.map((p) => {
      const lib = liberacoes(p), uuid = uuidDoLink(p.link_pagina), livro = temLibro(p.upsell) ? libros[uuid] : null;
      const videoUrl = urlPublica(p.video?.video_path);
      const entregas: Entrega[] = [{ rotulo: "🎵 Canção", ...tres(p.gerou_musica || !!p.link_audio, p.entrega_email), quando: p.data_entrega, valor: null }];
      if (lib.pagina) entregas.push({ rotulo: "🔗 Página Premium", ...tres(!!p.link_pagina, p.pagina_entrega_email), quando: p.pagina_data_entrega, valor: null });
      if (lib.estilo) entregas.push({ rotulo: `🎶 Outro ritmo (${p.estilo2})`, ...tres(p.up_gerou_musica || !!p.link_audio2, p.up_entrega_email), quando: p.up_data_entrega, valor: peloApp(p.id, "estilo") });
      if (p.video) entregas.push({ rotulo: ehCartoon(p.video.opcoes) ? "🎬 Vídeo com a letra" : "🎬 Vídeo com fotos", ...tres(!!videoUrl, p.video.entrega_email), quando: p.video.entregue_em, valor: peloApp(p.id, "video") });
      if (temLibro(p.upsell)) entregas.push({ rotulo: "📖 Livro de recuerdos", ...LIBRO[livro ? estadoLibro(livro) : "fotos"], quando: null, valor: peloApp(p.id, "libro") });

      const links = (pagina: string | null, basica: string | null, mp3: string | null, nome: string): Link[] => [
        pagina && { rotulo: "🔗 Página Premium", href: pagina }, basica && { rotulo: "🔗 Página Básica", href: basica }, mp3 && { rotulo: "🎵 Áudio", href: audio(mp3, nome) },
      ].filter(Boolean) as Link[];
      const botoes = [
        { grupo: "Canção", links: links(p.link_pagina, p.link_basica, p.link_audio, p.nome) },
        { grupo: `Outro ritmo${p.estilo2 ? ` (${p.estilo2})` : ""}`, links: lib.estilo ? links(p.link_pagina2, p.link_basica2, p.link_audio2, `${p.nome} - ${p.estilo2}`) : [] },
        { grupo: "Extras", links: [
          videoUrl && { rotulo: "🎬 Ver o vídeo", href: videoUrl },
          livro && estadoLibro(livro) === "pronto" && { rotulo: "📖 Ver o livro", href: linkLibro(p.link_pagina ?? "", uuid) },
        ].filter(Boolean) as Link[] },
      ].filter((g) => g.links.length);

      return { id: p.id, para: p.nome, canal: p.canal, plano: p.plano, estilo: p.estilo, valor: Number(p.valor ?? 0), quando: p.criado_em, entregas, botoes };
    }),
    assinatura: ev.filter((e) => ASSINATURA.includes(e.tipo))
      .map((e) => ({ quando: e.criado_em, email, tipo: e.tipo, valor: e.valor, detalhe: e.detalhe, pedido_id: null })),
    sem_registro,
  });
}
