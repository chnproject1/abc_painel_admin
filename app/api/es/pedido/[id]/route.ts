import { modeloDoVideo } from "@/lib/video-modelos";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { selectPorRoleUs } from "@/lib/columns";
import { linkFotosEs, linkVerVideoEs, urlPublica } from "@/lib/video";
import { ehCartoon, versaoDoVideo } from "@/lib/video-es-producao";
import { ofertasPorProduto, liberacoes } from "@/lib/es-ofertas";
import { uuidDoLink } from "@/lib/presentes";
import { LIBRO_PRODUTO, temLibro, consultarLibros, estadoConsultado, linkLibro } from "@/lib/libro";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await params;
  const role = (session.user as any).role ?? "OPERADOR";

  const pedido = await prisma.pedidoEs.findUnique({
    where: { id },
    select: { ...selectPorRoleUs(role), ...(role === "ADMIN" ? { criado_em: true } : {}) },
  });

  if (!pedido) return NextResponse.json({ error: "Pedido não encontrado" }, { status: 404 });

  // Vídeo (upsell 2): produção fica em PedidoVideoEs; vai junto pra tela do pedido
  const v = await prisma.pedidoVideoEs.findUnique({ where: { pedido_id: id } });
  const video = v ? {
    producao: v.producao, entrega_email: v.entrega_email, erro_msg: v.erro_msg,
    fotos_qtd: Array.isArray(v.fotos) ? (v.fotos as any[]).length : 0,
    tentativas: v.tentativas, rastreado: v.rastreado,
    envio_confirmacao: v.envio_confirmacao, envio_confirmacao_em: v.envio_confirmacao_em,
    aberto_em: v.aberto_em, fotos_em: v.fotos_em, concluido_em: v.concluido_em, entregue_em: v.entregue_em,
    atualizado_em: v.atualizado_em, criado_em: v.criado_em,
    link: linkFotosEs(v.token), ver_link: linkVerVideoEs(v.token), video_url: urlPublica(v.video_path),
    // vídeo cartoon (order bump) ou vídeo com fotos (funil antigo)
    cartoon: ehCartoon(v.opcoes), lookalike: ehCartoon(v.opcoes) && !!(v.opcoes as any).lookalike,
    video_template: modeloDoVideo(v.opcoes),
    versao: versaoDoVideo(v.opcoes),   // 1 = com a canção original · 2 = com a do outro ritmo (escolha da pessoa no app)
  } : null;
  /* Por qual oferta (up1…ds4) cada produto entrou — funil novo e anterior.
     Calculado aqui porque a lista bruta (`upsell`) só vai pro admin. */
  const bruto = await prisma.pedidoEs.findUnique({ where: { id }, select: {
    status: true, up1_status: true, up2_status: true, ds_status: true, estilo2: true,
    bump1: true, bump2: true, upsell: true, upsell_erro: true, criado_em: true, upsell_amount: true, link_pagina: true, canal: true,
    funil: true, email: true, link_app: true } });
  /* Produtos que não existem mais (vídeo com fotos, "músicas 2 e 3" dos EUA)
     não cabem nos 3 quadros: esses pedidos ficam com o quadro antigo. */
  const legado = bruto && (liberacoes(bruto).video || /(^|,)versoes(,|$)/.test(bruto.upsell ?? ""));
  const ofertas_novas = bruto && !legado ? ofertasPorProduto(bruto) : null;
  /* Livro da canção (vendido pelo app): o estado mora na linha da página, no Supabase.
     valor = o da venda, na mesma posição da lista `upsell` (0 = pedido por assinante do abcPremium). */
  let libro = null;
  if (bruto && temLibro(bruto.upsell)) {
    const uuid = uuidDoLink(bruto.link_pagina), l = uuid ? (await consultarLibros([uuid]))[uuid] : undefined;
    const estado = estadoConsultado(l);
    const pos = String(bruto.upsell ?? "").split(",").map((x) => x.trim()).indexOf(LIBRO_PRODUTO);
    libro = {
      estado, fotos_qtd: l?.fotos.length ?? 0, textos_qtd: l?.textos.length ?? 0,
      link: estado === "pronto" ? linkLibro(bruto.link_pagina ?? "", uuid) : "",
      valor: Number(String(bruto.upsell_amount ?? "").split(",")[pos]) || 0,
    };
  }
  /* De qual quiz veio — a mesma regra do atendimento (lib/pedidos.ts de lá): V3 = funil "abc-es-v3",
     o resto é V2. Na V3 a Página Premium vem incluída e o cliente entra no app, então vai junto a
     conta dele (pelo e-mail): criou a senha? assina o abcPremium até quando? e o link do app
     (com senha = a entrada do app; sem senha = o link de criar a senha, guardado no pedido). */
  const versao = bruto?.funil === "abc-es-v3" ? "V3" : "V2";
  let app = null;
  if (bruto && versao === "V3" && bruto.status === "pago") {
    const conta = await prisma.appCliente.findUnique({
      where: { email: bruto.email.split("?")[0].trim().toLowerCase() },
      select: { senha_hash: true, premium_status: true, premium_ate: true },
    });
    const assina = conta?.premium_status === "ativa" && !!conta.premium_ate && conta.premium_ate > new Date();
    app = {
      senha: !!conta?.senha_hash, premium_ate: assina ? conta!.premium_ate : null,
      // o link de criar a senha dá acesso à conta: só o admin recebe
      link: role !== "ADMIN" ? null : conta?.senha_hash ? (process.env.APP_URL || "").replace(/\/$/, "") || null : bruto.link_app || null,
    };
  }
  /* canal: de onde a música nasceu ("app" | "premium"; vazio = quiz) — o selo ao lado do status */
  return NextResponse.json({ ...pedido, video, ofertas_novas, libro, canal: bruto?.canal ?? null, versao, app });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await params;
  const body = await req.json();

  // Operador e produtor só editam a letra e o estilo; admin edita os campos operacionais
  const role = (session.user as any).role ?? "OPERADOR";
  const camposPermitidos =
    role === "ADMIN"
      ? [
          "letra", "estilo", "estilo2", "idioma", "status", "nome", "email",
          "gerou_musica", "erro_geracao", "song_id",
          "link_pagina", "link_basica", "link_audio", "link_mp4",
          "data_entrega", "entrega_email",
          "up_gerou_musica", "up_erro_geracao",
          "song_id2", "link_pagina2", "link_basica2", "link_audio2",
          "song_id3", "link_pagina3", "link_basica3", "link_audio3",
          "up_data_entrega", "up_entrega_email",
        ]
      : ["letra", "estilo"]; // OPERADOR e PRODUTOR

  const update: any = {};
  for (const campo of camposPermitidos) {
    if (campo in body) update[campo] = body[campo];
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "Nenhum campo válido para atualizar" }, { status: 400 });
  }

  // Nunca criar estilo2: o preenchimento desse campo distingue o vídeo antigo do estilo extra.
  if ("estilo2" in update) {
    if (typeof update.estilo2 !== "string" || !update.estilo2.trim()) {
      return NextResponse.json({ error: "Informe o estilo extra." }, { status: 400 });
    }
    update.estilo2 = update.estilo2.trim();
  }
  const where = { id, ...("estilo2" in update ? { estilo2: { not: null }, NOT: { estilo2: "" } } : {}) };

  try {
    const pedido = await prisma.pedidoEs.update({ where, data: update, select: selectPorRoleUs(role) });
    return NextResponse.json(pedido);
  } catch (e: any) {
    if (e?.code === "P2025") {
      return NextResponse.json({ error: "Pedido ou estilo extra não encontrado." }, { status: 404 });
    }
    throw e;
  }
}
