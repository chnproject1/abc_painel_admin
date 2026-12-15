import { intervalo } from "@/lib/painel/periodo";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { uuidDoLink } from "@/lib/presentes";
import { librosDe } from "@/lib/libro";
import { eventoDeTeste, arred, soma, nomeBonito, estadoPremium, inicioDoMes, tipoCancao, extraEntregue, SEL_EXTRAS, PLANOS } from "@/lib/app-painel";

/**
 * Painel do APP (/dashboard/app) — só admin.
 *   GET /api/es/app?de=YYYY-MM-DD&ate=YYYY-MM-DD   (sem datas = tudo)
 *
 * Junta as três fontes do que acontece no app:
 *   AppCliente  as contas e o abcPremium de cada uma (estado de agora)
 *   AppEvento   o registro: assinou, renovou, cancelou e os extras (vídeo, outro ritmo, livro)
 *   PedidoEs    as canções: canal "app" (compradas dentro do app) e "premium" (incluídas)
 * e, à parte, o quiz V3 (funil "abc-es-v3", sem canal): quem completou o quiz, comprou ou não,
 * e a situação da conta de cada comprador: "sim" (com senha), "sem_senha" (só a linha do Premium) ou "nao".
 *
 * Os pedidos pelo app saem POR PRODUTO, como no painel ES (pedido do João, 2026-12-02): a
 * canção é uma categoria só — paga ou incluída no Premium, é uma canção — e a separação
 * (pagos × Premium) fica dentro de cada produto, ao lado do que já foi entregue:
 *   canção   entregue = e-mail da música enviado (entrega_email)
 *   vídeo    entregue = e-mail do vídeo enviado (PedidoVideoEs.entrega_email)
 *   ritmo    entregue = e-mail do outro ritmo enviado (up_entrega_email)
 *   livro    entregue = livro pronto (tem páginas com foto, no Supabase)
 * "Pendente" é o resto: em produção, esperando fotos ou com erro — o detalhe está no pedido.
 *
 * O NOME do cliente: a conta do app só tem o e-mail, então o nome vem do pedido mais recente
 * dele que tenha o nome impresso no cartão (`comprador`). O `nome` do pedido não serve: é o
 * de quem RECEBE a canção. Quem não tem pedido pago com cartão aparece pelo e-mail.
 *
 * Os NÚMEROS e o MOVIMENTO são do período; a lista de CLIENTES é a de agora (os pedidos
 * de cada um ficam na página dele: /api/es/app/cliente). Valores em US$, como o resto do painel.
 * Se a tabela AppEvento ainda não existe (SQL não rodado), devolve sem_registro: true
 * e o resto da tela funciona.
 */
export const dynamic = "force-dynamic";

const CLIENTES = 300, MOVIMENTO = 500;

type Linha = { quando: Date; email: string; tipo: string; valor: number; detalhe: string | null; pedido_id: string | null; nome?: string | null };

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  if ((session.user as any).role !== "ADMIN") return NextResponse.json({ error: "Só admin" }, { status: 403 });

  const de = req.nextUrl.searchParams.get("de") || "", ate = req.nextUrl.searchParams.get("ate") || "";
  const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  let periodo: { gte?: Date; lt?: Date } = {};
  try {
    if (ok(de) || ok(ate)) periodo = intervalo("es", "intervalo", ok(de) ? de : "", ok(ate) ? ate : "");
  } catch {
    return NextResponse.json({ error: "Confira o período escolhido." }, { status: 400 });
  }
  const noPeriodo = (q: Date) => (!periodo.gte || q >= periodo.gte) && (!periodo.lt || q < periodo.lt);
  const agora = new Date();

  const ativo = { premium_status: "ativa", OR: [{ premium_ate: null }, { premium_ate: { gt: agora } }] };
  const [contas, totalContas, comSenha, ativos, vencidos, semanal, mensal, trimestral] = await Promise.all([
    prisma.appCliente.findMany({ orderBy: { criado_em: "desc" }, take: CLIENTES }),
    prisma.appCliente.count(),
    prisma.appCliente.count({ where: { senha_hash: { not: null } } }),
    prisma.appCliente.count({ where: ativo }),
    prisma.appCliente.count({ where: { premium_status: "ativa", premium_ate: { lte: agora } } }),
    /* os assinantes ativos, por plano (pedido do João, 2026-12-02) */
    ...PLANOS.map((p) => prisma.appCliente.count({ where: { ...ativo, premium_plano: p } })),
  ]);
  const emails = contas.map((c) => c.email);

  /* o registro: do período (números e movimento) e o dos clientes da lista (histórico) */
  let sem_registro = false;
  let evPeriodo: Linha[] = [], evClientes: Linha[] = [];
  const emTeste = new Set<string>();
  try {
    const sel = { criado_em: true, email: true, tipo: true, valor: true, detalhe: true, pedido_id: true } as const;
    const [a, b, ultimas] = await Promise.all([
      prisma.appEvento.findMany({ where: { criado_em: periodo, tipo: { notIn: ["uso_dia", "lembrete"] } }, orderBy: { criado_em: "desc" }, take: 5000, select: sel }),
      prisma.appEvento.findMany({ where: { email: { in: emails }, tipo: { notIn: ["uso_dia", "lembrete"] } }, orderBy: { criado_em: "desc" }, take: 5000, select: sel }),
      // Mesma evidência do portal LATAM. Um pagamento posterior encerra o teste.
      prisma.appEvento.findMany({
        where: { email: { in: emails }, tipo: { in: ["assinou", "renovou"] } },
        select: { email: true, valor: true, tipo: true, detalhe: true },
        orderBy: [{ criado_em: "desc" }, { id: "desc" }], distinct: ["email"],
      }),
    ]);
    const linha = (e: (typeof a)[number]): Linha => ({ quando: e.criado_em, email: e.email, tipo: e.tipo, valor: e.valor, detalhe: e.detalhe, pedido_id: e.pedido_id });
    evPeriodo = a.map(linha); evClientes = b.map(linha);
    for (const u of ultimas) {
      if (eventoDeTeste(u)) emTeste.add(u.email);
    }
  } catch (e: any) {
    sem_registro = true;
    console.error("[es/app] registro indisponível (rodou o SQL da AppEvento?):", e?.message ?? e);
  }

  /* as canções: as do app no período, e todas as pagas dos clientes da lista */
  const selCancao = { id: true, email: true, nome: true, canal: true, valor: true, estilo: true, criado_em: true, entrega_email: true, comprador: true } as const;
  const [cancoesPeriodo, cancoesClientes] = await Promise.all([
    prisma.pedidoEs.findMany({ where: { status: "pago", canal: { in: ["app", "premium"] }, criado_em: periodo }, orderBy: { criado_em: "desc" }, take: 5000, select: selCancao }),
    emails.length
      ? prisma.pedidoEs.findMany({ where: { status: "pago", email: { in: emails, mode: "insensitive" } }, orderBy: { criado_em: "desc" }, take: 5000, select: selCancao })
      : Promise.resolve([]),
  ]);
  const cancao = (p: (typeof cancoesPeriodo)[number]): Linha => ({
    quando: p.criado_em, email: p.email.trim().toLowerCase(),
    tipo: tipoCancao(p.canal),
    valor: Number(p.valor ?? 0), detalhe: [p.nome && "para " + p.nome, p.estilo].filter(Boolean).join(" · ") || null, pedido_id: p.id,
  });

  /* o quiz V3 no período (pedido do João, 2026-12-07): todo mundo que completou o quiz — quem
     comprou e quem não comprou (o pedido nasce "pendente" quando a canção é pedida, antes do
     pagamento). Quem pagou e não criou a conta no app não entra na lista de clientes: aqui entra,
     com a situação da conta de cada um. */
  const pedidosV3 = await prisma.pedidoEs.findMany({
    where: { status: { in: ["pago", "pendente"] }, funil: "abc-es-v3", canal: null, criado_em: periodo }, orderBy: { criado_em: "desc" }, take: 5000,
    select: { ...selCancao, status: true, song_id: true, link_audio: true },
  });
  const pagosV3 = pedidosV3.filter((p) => p.status === "pago");
  const contasV3 = pagosV3.length
    ? await prisma.appCliente.findMany({ where: { email: { in: pagosV3.map((p) => p.email.trim().toLowerCase()) } }, select: { email: true, senha_hash: true } })
    : [];
  const quiz_v3 = pedidosV3.map((p) => {
    const l = cancao(p), pago = p.status === "pago", c = contasV3.find((x) => x.email === l.email);
    return {
      ...l, valor: pago ? l.valor : 0, nome: nomeBonito(p.comprador) || null, pago,
      musica: !!(p.link_audio || p.song_id),   // a canção do quiz ficou pronta? (sem crédito no Suno, não fica)
      entregue: !!p.entrega_email, conta: !pago ? null : !c ? "nao" : c.senha_hash ? "sim" : "sem_senha",
    };
  });
  const comprasV3 = quiz_v3.filter((c) => c.pago);

  /* o nome de cada cliente: o do cartão, no pedido mais recente que tiver (as listas já vêm do mais novo pro mais antigo) */
  const nomes: Record<string, string> = {};
  for (const p of [...cancoesClientes, ...cancoesPeriodo]) {
    const e = p.email.trim().toLowerCase(), n = nomeBonito(p.comprador);
    if (n && !nomes[e]) nomes[e] = n;
  }

  /* ---- números do período, por produto ---- */
  const doTipo = (t: string) => evPeriodo.filter((e) => e.tipo === t);
  const produto = (itens: { valor: number; premium: boolean; entregue: boolean }[]) => ({
    pedidos: itens.length, pagos: itens.filter((i) => !i.premium).length, receita: soma(itens.filter((i) => !i.premium)),
    premium: itens.filter((i) => i.premium).length,
    entregues: itens.filter((i) => i.entregue).length, pendentes: itens.filter((i) => !i.entregue).length,
  });
  /* os extras do período: o estado de cada um está no pedido dele (e o do livro, no Supabase) */
  const idsExtras = [...new Set(evPeriodo.filter((e) => ["video", "estilo", "libro"].includes(e.tipo) && e.pedido_id).map((e) => e.pedido_id as string))];
  const pedidosExtras = idsExtras.length
    ? await prisma.pedidoEs.findMany({ where: { id: { in: idsExtras } }, select: SEL_EXTRAS })
    : [];
  const doPedido = (id: string | null) => pedidosExtras.find((p) => p.id === id);
  const libros = await librosDe(doTipo("libro").map((e) => uuidDoLink(doPedido(e.pedido_id)?.link_pagina)));
  const extra = (t: string) => produto(doTipo(t).map((e) => ({ valor: e.valor, premium: !(e.valor > 0), entregue: extraEntregue(e.tipo, doPedido(e.pedido_id), libros) })));
  const produtos = {
    cancion: produto(cancoesPeriodo.map((p) => ({ valor: Number(p.valor ?? 0), premium: p.canal === "premium", entregue: !!p.entrega_email }))),
    video: extra("video"), estilo: extra("estilo"), libro: extra("libro"),
  };
  const receita_assinatura = arred(soma(doTipo("assinou")) + soma(doTipo("renovou")));
  const numeros = {
    contas: totalContas, com_senha: comSenha, premium_ativos: ativos, premium_vencidos: vencidos,
    planos: { semanal, mensal, trimestral },
    assinaram: doTipo("assinou").length, renovaram: doTipo("renovou").length, cancelaram: doTipo("cancelou").length, receita_assinatura,
    produtos,
    /* fora da receita do app: é a venda do funil, que já está no painel ES */
    v3: { quiz: quiz_v3.length, pendentes: quiz_v3.length - comprasV3.length, compras: comprasV3.length, receita: soma(comprasV3), sem_conta: comprasV3.filter((c) => c.conta !== "sim").length },
    receita_total: arred(receita_assinatura + produtos.cancion.receita + produtos.video.receita + produtos.estilo.receita + produtos.libro.receita),
  };

  /* ---- movimento do período: o registro + as canções do app + as contas criadas ---- */
  const contasNovas: Linha[] = contas.filter((c) => noPeriodo(c.criado_em))
    .map((c) => ({ quando: c.criado_em, email: c.email, tipo: "conta", valor: 0, detalhe: null, pedido_id: null }));
  const movimento = [...evPeriodo, ...cancoesPeriodo.map(cancao), ...contasNovas]
    .sort((a, b) => +b.quando - +a.quando).slice(0, MOVIMENTO).map((l) => ({ ...l, nome: nomes[l.email] ?? null }));

  /* ---- clientes: o estado de agora (os pedidos de cada um ficam na página dele) ---- */
  const clientes = contas.map((c) => {
    const ev = evClientes.filter((e) => e.email === c.email);
    const cs = cancoesClientes.filter((p) => p.email.trim().toLowerCase() === c.email);
    const premium = estadoPremium(c, agora), inicio = inicioDoMes(c, agora);
    return {
      email: c.email, nome: nomes[c.email] ?? null, criado_em: c.criado_em, senha: !!c.senha_hash,
      premium, premium_ate: c.premium_ate, plano: c.premium_plano, teste: premium === "ativo" && emTeste.has(c.email),
      cancoes: cs.length,
      cancoes_mes: premium === "ativo" ? cs.filter((p) => p.canal === "premium" && p.criado_em >= inicio).length : null,
      extras: { video: ev.filter((e) => e.tipo === "video").length, estilo: ev.filter((e) => e.tipo === "estilo").length, libro: ev.filter((e) => e.tipo === "libro").length },
      gasto: arred(soma(ev) + cs.filter((p) => p.canal === "app").reduce((t, p) => t + Number(p.valor ?? 0), 0)),
    };
  });

  return NextResponse.json({ numeros, clientes, movimento, quiz_v3: quiz_v3.slice(0, MOVIMENTO), mais_v3: quiz_v3.length > MOVIMENTO, sem_registro, mais_clientes: totalContas > contas.length });
}
