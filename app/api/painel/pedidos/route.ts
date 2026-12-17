import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { wherePlanoEs } from "@/lib/es-resumo";
import { consultarLibros, estadoConsultado, temLibro } from "@/lib/libro";
import { uuidDoLink } from "@/lib/presentes";
import { filtrosDaConsulta, filtrosDe, incluirAnteriores, novoResumo, registrar } from "@/lib/painel/resumo";
import { intervalo } from "@/lib/painel/periodo";
import type { FontePedido } from "@/lib/painel/pedidos";

const LOTE = 1000;
const inicioAutomacao = new Date("2026-05-16T03:00:00Z");
const comuns = {
  id: true, nome: true, email: true, status: true, data_pedido: true, criado_em: true, valor: true, data_entrega: true,
  entrega_email: true, gerou_musica: true, erro_geracao: true, rastreado: true, estilo2: true,
  link_pagina: true,
} as const;
const es = {
  ...comuns, funil: true, canal: true, upsell: true, upsell_erro: true, upsell_amount: true,
  up1_status: true, up2_status: true, ds_status: true, bump1: true, bump1_valor: true, bump2: true,
  pagina_entrega_email: true, up_entrega_email: true, up_erro_geracao: true,
  up1_rastreado: true, up2_rastreado: true, ds_rastreado: true, up1_valor: true, up2_valor: true, ds_valor: true,
  video: { select: {
    producao: true, atualizado_em: true, entrega_email: true, rastreado: true, envio_confirmacao: true, aberto_em: true,
  } },
} as const;
const br = {
  ...comuns, bumps: true, bumps_enviados: true, entrega_whatsapp: true, link_audio: true, link_audio2: true,
  video: { select: {
    status: true, producao: true, atualizado_em: true, criado_em: true, pago_em: true, opcoes: true,
    entrega_whatsapp: true, rastreado: true, valor: true,
  } },
} as const;

// Pré-seleção no banco para não carregar todo o histórico a cada visita.
// A ficha e a lista usam lerPedido para decidir o que ainda está em aberto,
// inclusive quando só falta um extra ou o vídeo nem chegou a ser criado.
const candidatosEs = {
  OR: [
    { status: "pago", entrega_email: false },
    { up1_status: "pago", pagina_entrega_email: false },
    { up2_status: "pago", up_entrega_email: false },
    { ds_status: "pago", OR: [{ pagina_entrega_email: false }, { up_entrega_email: false }] },
    { video: { is: { entrega_email: false } } },
    { video: null, OR: [
      { status: "pago", bump1: { contains: "video" } }, { status: "pago", bump2: { contains: "video" } },
      { up2_status: "pago", OR: [{ estilo2: null }, { estilo2: "" }] },
      { ds_status: "pago", OR: [{ estilo2: null }, { estilo2: "" }] },
      { upsell: { contains: "video" } }, { upsell: { contains: "combo4" } },
      { upsell: { contains: "versoes" }, up_entrega_email: false },
    ] },
    { upsell: { contains: "libro_app" } },
  ],
};
const candidatosBr = {
  OR: [
    { status: "pago", entrega_email: false, entrega_whatsapp: false },
    { status: "pago", bumps: { contains: ":" } },
    { bumps_enviados: { contains: "!" } },
    { video: { is: { status: "pago", entrega_whatsapp: false } } },
  ],
};

function noPeriodo(datas: { gte?: Date; lt?: Date }) {
  return datas.gte || datas.lt ? { OR: [{ data_pedido: datas }, { data_pedido: null, criado_em: datas }] } : {};
}

// O livro do app mora na página da canção, no Supabase. Uma leitura só para a consulta
// inteira, feita enquanto o banco responde: antes era uma por faixa, em fila, com até 4 s
// de espera cada, e a lista ficava parada esperando. Sem resposta a tempo = "A confirmar".
const ESPERA_LIVROS = 2000;
type Livros = Awaited<ReturnType<typeof consultarLibros>>;
async function livrosDaConsulta(faixas: Prisma.PedidoEsWhereInput[]): Promise<Livros> {
  const pedidos = await prisma.pedidoEs.findMany({
    where: { upsell: { contains: "libro_app" }, OR: faixas }, select: { upsell: true, link_pagina: true },
  });
  const uuids = pedidos.filter(p => temLibro(p.upsell)).map(p => uuidDoLink(p.link_pagina)).filter(Boolean);
  const partes: Promise<Livros>[] = [];
  for (let i = 0; i < uuids.length; i += 60) partes.push(consultarLibros(uuids.slice(i, i + 60), ESPERA_LIVROS));
  return Object.assign({}, ...(await Promise.all(partes)));
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Entre novamente para consultar os pedidos." }, { status: 401 });
  if ((session.user as { role?: string }).role !== "ADMIN") {
    return NextResponse.json({ error: "Acesso restrito à administração." }, { status: 403 });
  }
  const sp = req.nextUrl.searchParams;
  const regiao = sp.get("regiao");
  if (regiao !== "es" && regiao !== "br") return NextResponse.json({ error: "Região inválida." }, { status: 400 });
  const f = filtrosDaConsulta(filtrosDe(sp));
  let datas;
  try {
    datas = intervalo(regiao, f.periodo, f.desde, f.ate);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Confira as datas." }, { status: 400 });
  }
  const q = f.q;
  const numero = /^[+(). \d-]+$/.test(q) ? q.replace(/\D/g, "") : "";
  const contem = { contains: q, mode: "insensitive" as const };
  // Pedidos antigos do BR continuam acessíveis pela busca e pelo intervalo manual.
  if (!q && regiao === "br" && f.periodo === "geral") datas = { gte: inicioAutomacao };
  const busca = q ? { OR: [
    { nome: contem }, { email: contem }, { id: contem },
    ...(numero && regiao === "br" ? [{ telefone: { contains: numero } }] : []),
  ] } : {};
  const plano = regiao === "es" ? wherePlanoEs(f.plano) : f.plano ? { plano: f.plano } : {};
  const resumo = novoResumo(f.page === 1 && f.view === "todos" && sp.get("filas") === "1");
  // São intervalos disjuntos com a mesma meia-noite de Brasília. Processar
  // os antigos primeiro também mantém a ordem ao trocar de página ou cartão.
  const faixas = [{ anterior: false, data: noPeriodo(datas) }];
  if (incluirAnteriores(f) && datas.gte) {
    faixas.unshift({ anterior: true, data: noPeriodo({
      gte: regiao === "br" ? inicioAutomacao : undefined, lt: datas.gte,
    }) });
  }
  const livros = regiao === "es"
    ? livrosDaConsulta(faixas.map(x => ({ AND: [x.data, busca, plano] }))).catch((): Livros => ({})) : null;
  for (const { anterior, data } of faixas) {
    const where = { AND: [data, busca, plano] };
    const ordem: "asc" | "desc" = anterior ? "asc" : "desc";
    let cursor: string | undefined;
    do {
      if (req.signal.aborted) return new NextResponse(null, { status: 499 });
      const pagina = {
        take: LOTE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ criado_em: ordem }, { id: ordem }],
      };
      const lote: FontePedido[] = regiao === "es"
        ? await prisma.pedidoEs.findMany({ where: anterior ? { ...where, ...candidatosEs } : where, ...pagina, select: es })
        : await prisma.pedido.findMany({ where: anterior ? { ...where, ...candidatosBr } : where, ...pagina, select: br });
      if (livros) {
        const estados = await livros;
        for (const p of lote) if (temLibro(p.upsell)) p.libro = { estado: estadoConsultado(estados[uuidDoLink(p.link_pagina)]) };
      }
      for (const p of lote) registrar(resumo, regiao, f, p, anterior);
      cursor = lote.length === LOTE ? lote[lote.length - 1].id : undefined;
    } while (cursor);
  }
  return NextResponse.json(resumo, { headers: { "Cache-Control": "private, no-store" } });
}
