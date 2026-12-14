// Operação LATAM. Gerado por ferramentas/preparar-portal.mjs a partir das consultas do painel.
// rota-latam.js
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// web/funis.mjs
var V3 = "abc-es-v3";
var V2 = "abc-es-v2";
var SEM = "sem-atribuicao";
var HIST = "historico-abc";
var modelos = Object.freeze({ upsell: "Música + assinatura", direta: "Assinatura direta", avulsa: "Música sem assinatura" });
var baseABC = Object.freeze([
  Object.freeze({ id: V3, nome: "Quiz V3", modelo: "upsell" }),
  Object.freeze({ id: V2, nome: "Quiz V2", modelo: "avulsa" })
]);
var fixo = (id) => baseABC.some((f) => f.id === id);
var idValido = (id) => typeof id === "string" && id !== "abc-es-aplicativo" && /^abc-es-[a-z0-9][a-z0-9_-]{0,35}$/.test(id);
function validarFunil(f) {
  if (!idValido(f?.id) || !Object.hasOwn(modelos, f?.modelo) || typeof f?.modelo !== "string" || typeof f?.nome !== "string" || !/^[\p{L}\p{N}][\p{L}\p{N} ._+()\-]{1,39}$/u.test(f.nome.trim())) throw new RangeError("funil");
  return { id: f.id, nome: f.nome.trim(), modelo: f.modelo };
}
function catalogoABC(itens2 = []) {
  if (!Array.isArray(itens2) || itens2.length > 20) throw new RangeError("funis");
  const mapa = new Map(baseABC.map((f) => [f.id, f]));
  for (const f of itens2) {
    const item = validarFunil(f);
    if (!fixo(f.id)) mapa.set(f.id, item);
  }
  if (mapa.size > 20) throw new RangeError("funis");
  return [...mapa.values()];
}
var obter = (id, lista = baseABC) => lista.find((f) => f.id === id);
var escolhido = (r) => obter(r?.filtro, r?.funis) || baseABC[0];
function escopo(params, lista = baseABC) {
  const funis = catalogoABC(lista), filtro = params.get("funil") || "";
  if (filtro && filtro !== SEM && filtro !== HIST && !obter(filtro, funis)) throw new RangeError("funil");
  return { funis, filtro };
}
var apelido = (r, id) => id === HIST ? "Histórico ABC" : id === SEM ? "Sem atribuição" : obter(id, r.funis)?.nome || "ABC Music";

// src/quiz-v2.mjs
var legadoV2 = "joybox-es";
var sessaoV2 = "abcesv2";

// src/consultas.mjs
async function ler(r, sql, lista) {
  const linhas = (s, ...args) => lista(sql(s, ...args));
  const inicio = new Date(r.inicio), fim = new Date(r.limite), antes = new Date(r.antes);
  const anteriores = sql`data_pedido >= ${antes} AND data_pedido < ${fim}`;
  const ids = r.funis.map((f) => f.id), filtro = r.filtro || "";
  const ativos = filtro ? r.funis.filter((f) => f.id === filtro) : r.funis;
  const alvo = filtro || escolhido(r).id;
  const linkABC = "https://abcmusic-app.netlify.app/%";
  const daV2 = sql`(p.funil=${legadoV2} AND p.id LIKE ${sessaoV2 + "%"} AND p.canal IS NULL
        AND (p.link_app LIKE ${linkABC} OR p.status='pendente'))`;
  const origem = sql`CASE WHEN ${daV2} THEN ${V2} WHEN funil=ANY(${ids}::text[]) THEN funil
       WHEN nullif(funil,'') IS NOT NULL AND link_app LIKE ${linkABC} THEN ${HIST} ELSE ${SEM} END`;
  const doABC = sql`(funil=ANY(${ids}::text[]) OR link_app LIKE ${linkABC} OR canal IN ('app','premium'))`;
  const pedidos = await lista(sql`
    SELECT data_pedido AS t,valor::float8, pais,canal,upsell,upsell_status,upsell_amount,
      up1_status,up2_status,ds_status,up1_valor::float8,up2_valor::float8,ds_valor::float8,bump1_valor::float8,
      ${origem} AS origem
    FROM "PedidoEs" p WHERE status IN ('pago','cancelado') AND ${anteriores} AND ${doABC}
      AND (${filtro}::text='' OR ${origem}=${filtro})`);
  const fonte = sql`SELECT data_pedido t, status IN ('pago','cancelado') AND valor>0 pago,
        valor, utm_source FROM "PedidoEs" p
        WHERE data_pedido>=${inicio} AND data_pedido<${fim} AND ${origem}=${alvo} AND canal IS NULL`;
  const serieFunil = !ativos.length ? [] : await linhas`
    SELECT to_char(t - interval '3 hours','YYYY-MM-DD') dia,count(*)::int pedidos,
      (count(*) filter(where pago))::int pagos, coalesce(sum(valor) filter(where pago),0)::float8 valor
    FROM (${fonte}) q GROUP BY 1 ORDER BY 1`;
  const canais = !ativos.length ? [] : await linhas`
    SELECT CASE WHEN lower(utm_source) ~ '(facebook|instagram|meta|^fb|^ig)' THEN 'Meta'
        WHEN lower(utm_source) ~ '(tiktok|ttk|^tt$)' THEN 'TikTok'
        WHEN lower(utm_source) ~ '(google|adwords|youtube)' THEN 'Google'
        WHEN nullif(btrim(utm_source),'') IS NULL THEN 'Sem UTM' ELSE 'Outros' END canal,
        count(*)::int pedidos, (count(*) filter(where pago))::int pagos,
        coalesce(sum(valor) filter(where pago),0)::float8 valor
      FROM (${fonte}) q GROUP BY 1 ORDER BY 2 DESC,1`;
  const origemEvento = sql`CASE WHEN ${daV2} THEN ${V2} WHEN p.funil=ANY(${ids}::text[]) THEN p.funil
    WHEN nullif(p.funil,'') IS NOT NULL AND p.link_app LIKE ${linkABC} THEN ${HIST}
    WHEN nullif(p.funil,'') IS NOT NULL THEN NULL
    ELSE coalesce(substring(a.detalhe from '^funil=(abc-es-[a-z0-9_-]{1,36})(?:[ |;]|$)'),${SEM}::text) END`;
  const eventos = await linhas`
    WITH e AS (
      SELECT a.criado_em t,a.tipo,a.valor,a.email,p.pais,${origemEvento} origem,
        (a.tipo='assinou' AND a.valor=0 AND coalesce(a.detalhe,'') ~* '(gr[aá]tis|trial)') gratis,
        row_number() over (partition by a.email,(a.tipo IN ('assinou','renovou') AND a.valor>0) order by a.criado_em,a.id) ordem
      FROM "AppEvento" a LEFT JOIN "PedidoEs" p ON p.id=a.pedido_id
      WHERE a.tipo IN ('assinou','renovou','cancelou','video','estilo','libro','upsell_pos')
        AND a.criado_em<${fim}
    )
    SELECT e.t,e.tipo,e.valor,e.gratis,e.origem,e.pais,
      (e.tipo IN ('assinou','renovou') AND e.valor>0 AND ordem=1) primeiro,
      EXISTS(SELECT 1 FROM e ant WHERE ant.email=e.email AND ant.gratis AND ant.t<e.t) tinha_teste
    FROM e WHERE e.t>=${antes} AND (e.origem=ANY(${ids}::text[]) OR e.origem=${SEM} OR e.origem=${HIST})
      AND (${filtro}::text='' OR e.origem=${filtro})`;
  const [contas] = await linhas`
    WITH c AS (
      SELECT (senha_hash IS NOT NULL) senha,
       (premium_status='ativa' AND (premium_ate IS NULL OR premium_ate > ${new Date(r.agora)})) premium,
       premium_plano plano,
       EXISTS(SELECT 1 FROM "AppEvento" p WHERE p.email=c.email AND p.tipo IN ('assinou','renovou') AND p.valor>0) existe_pagamento,
       (SELECT (tipo='assinou' AND valor=0 AND coalesce(detalhe,'') ~* '(gr[aá]tis|trial)')
        FROM "AppEvento" a WHERE a.email=c.email AND a.tipo IN ('assinou','renovou')
        ORDER BY criado_em DESC, id DESC LIMIT 1) teste
      FROM "AppCliente" c
    ) SELECT count(*)::int total,(count(*) filter(where senha))::int com_senha,
        (count(*) filter(where premium))::int premium,(count(*) filter(where premium AND teste))::int testes,
        (count(*) filter(where premium AND teste IS FALSE AND existe_pagamento))::int pagos,
        (count(*) filter(where premium AND plano='semanal'))::int semanal,
        (count(*) filter(where premium AND plano='mensal'))::int mensal,
        (count(*) filter(where premium AND plano='trimestral'))::int trimestral FROM c`;
  const porFunil = !ativos.length ? [] : await linhas`
    WITH compras AS (
      SELECT lower(btrim(email)) pessoa,data_pedido t,${origem} origem,id
      FROM "PedidoEs" p
      WHERE data_pedido>=${inicio} AND data_pedido<${fim} AND status IN ('pago','cancelado')
        AND valor>0 AND canal IS NULL AND email LIKE '%@%' AND ${origem}=ANY(${ativos.map((f) => f.id)}::text[])
    ), frente AS (
      SELECT pessoa,coalesce(origem,'LATAM') grupo,min(t) compra,array_agg(id) ids,array_agg(distinct origem) codigos
      FROM compras GROUP BY GROUPING SETS ((pessoa,origem),(pessoa))
    ), historico AS (
      SELECT lower(btrim(a.email)) email,a.criado_em t,a.pedido_id,${origemEvento} origem,
        (a.valor>0) pago,row_number() over (partition by lower(btrim(a.email)),(a.valor>0) order by a.criado_em,a.id) ordem
      FROM "AppEvento" a LEFT JOIN "PedidoEs" p ON p.id=a.pedido_id
      WHERE a.tipo IN ('assinou','renovou') AND (a.valor>0 OR
        (a.tipo='assinou' AND a.valor=0 AND coalesce(a.detalhe,'') ~* '(gr[aá]tis|trial)'))
    ), jornada AS (
      SELECT f.grupo, f.compra, h.t AS primeiro,
        CASE WHEN h.origem=ANY(f.codigos) AND (h.pedido_id IS NULL OR h.pedido_id=ANY(f.ids)) THEN h.t END AS assinatura,
        CASE WHEN t.origem=ANY(f.codigos) AND (t.pedido_id IS NULL OR t.pedido_id=ANY(f.ids)) THEN t.t END AS teste,
        c.senha_hash IS NOT NULL AS senha,
        EXISTS(SELECT 1 FROM "AppEvento" u WHERE u.tipo='uso_dia' AND u.email=f.pessoa
          AND u.criado_em>=f.compra) AS acessou,
        EXISTS(SELECT 1 FROM "AppEvento" u WHERE u.tipo='uso_dia' AND u.email=f.pessoa
          AND u.criado_em>=f.compra AND split_part(u.detalhe,'|',2)='granted') AS notificou
      FROM frente f LEFT JOIN historico h ON h.email=f.pessoa AND h.pago AND h.ordem=1
      LEFT JOIN historico t ON t.email=f.pessoa AND NOT t.pago AND t.ordem=1
      LEFT JOIN "AppCliente" c ON c.email=f.pessoa
    )
    SELECT grupo,count(*)::int compradores,(count(*) filter(where senha))::int com_senha,
      (count(*) filter(where assinatura>=compra))::int assinantes,
      (count(*) filter(where primeiro<compra))::int ja_assinavam,
      (count(*) filter(where assinatura>=compra AND assinatura<compra+interval '7 days'))::int ate7,
      (count(*) filter(where teste>=compra))::int testes,
      (count(*) filter(where acessou))::int acessos,(count(*) filter(where notificou))::int permitiram
    FROM jornada GROUP BY grupo ORDER BY compradores DESC,grupo`;
  const grupo = (id) => ({
    ...{ compradores: 0, com_senha: 0, assinantes: 0, ja_assinavam: 0, ate7: 0, testes: 0, acessos: 0, permitiram: 0 },
    ...porFunil.find((c) => c.grupo === id),
    grupo: id === "LATAM" ? "ABC Music" : apelido(r, id),
    id
  });
  const coorte = grupo(alvo), geral = grupo("LATAM");
  const usos = sql`
    SELECT email,criado_em, to_char(criado_em-interval '3 hours','YYYY-MM-DD') dia,
       split_part(detalhe,'|',1) plano,split_part(detalhe,'|',2) permissao,split_part(detalhe,'|',3) push
    FROM "AppEvento" WHERE tipo='uso_dia' AND criado_em>=${inicio} AND criado_em<${fim}`;
  const totais = sql`count(*)::int ativos,
      (count(*) filter(where plano='pago'))::int pagos,
      (count(*) filter(where plano='teste'))::int testes,
      (count(*) filter(where plano='livre'))::int livres,
      (count(*) filter(where plano='indefinido'))::int indefinidos_plano,
      (count(*) filter(where permissao='granted'))::int permitiram,
      (count(*) filter(where permissao='denied'))::int recusaram,
      (count(*) filter(where permissao='default'))::int indefinidos,
      (count(*) filter(where push='sim'))::int push`;
  const uso = await linhas`SELECT dia, ${totais} FROM (${usos}) d GROUP BY dia ORDER BY dia`;
  const [acessos] = await linhas`SELECT ${totais} FROM
    (SELECT DISTINCT ON (email) * FROM (${usos}) u ORDER BY email,criado_em DESC) a`;
  const [ativacao] = await linhas`SELECT min(criado_em) inicio FROM "AppEvento" WHERE tipo='uso_dia'`;
  return { pedidos, eventos, contas, coorte, geral, porFunil: ativos.map((f) => grupo(f.id)), serieFunil, canais, uso, acessos, ativacao };
}

// src/metricas.mjs
var DIA = 864e5;
var BRT = 3 * 36e5;
var dataBR = (ms) => new Date(ms - BRT).toISOString().slice(0, 10);
function intervalo(params, agora = Date.now(), funis) {
  const de = params.get("de") || dataBR(agora - 6 * DIA);
  const ate = params.get("ate") || dataBR(agora);
  const op = params.get("op") || "es";
  const parse = (x) => Date.parse(x + "T00:00:00-03:00");
  const inicio = parse(de), fim = parse(ate) + DIA;
  const dias = (fim - inicio) / DIA;
  if (![de, ate].every((x) => /^20\d\d-\d\d-\d\d$/.test(x) && Number.isFinite(parse(x)) && dataBR(parse(x)) === x) || !(dias >= 1 && dias <= 92) || inicio > agora || ate > dataBR(agora) || !["es"].includes(op)) {
    throw new RangeError("Escolha um intervalo válido de até 92 dias, sem incluir datas futuras.");
  }
  const limite = Math.min(agora, fim);
  return {
    ...escopo(params, funis),
    de,
    ate,
    op,
    dias,
    inicio,
    limite,
    antes: inicio - dias * DIA,
    corte: limite - dias * DIA,
    agora,
    moeda: "USD",
    datas: Array.from({ length: dias }, (_, i) => dataBR(inicio + i * DIA))
  };
}
var centavos = (v) => Math.round((Number(v) || 0) * 100);
var pais = (code) => /^[A-Z]{2}$/.test(code || "") ? code : null;
var itens = (s) => s ? s.split(",").map((x) => x.trim()) : [];
function ofertas(p) {
  const produtos = itens(p.upsell), valores = itens(p.upsell_amount);
  if (p.upsell_status === "pago" && produtos.length && produtos.length === valores.length && valores.every((x) => /^\d+(\.\d+)?$/.test(x))) {
    return produtos.flatMap((produto, i) => produto.endsWith("_app") ? [] : [centavos(valores[i])]).filter((v) => v > 0);
  }
  const lista = [];
  if (p.up1_status === "pago") lista.push(centavos(p.up1_valor));
  if (p.up2_status === "pago" && !produtos.includes("estilo_app")) lista.push(centavos(p.up2_valor));
  if (p.ds_status === "pago") lista.push(centavos(p.ds_valor));
  if (produtos.some((x) => /^(video_up|video_ds|combo4)(-teste)?$/.test(x))) lista.push(centavos(p.bump1_valor));
  return lista.filter((v) => v > 0);
}
function vendas(pedidos, eventos) {
  const lista = [];
  function incluir(t, valor, tipo, codigo, origem) {
    if (valor > 0) lista.push({ t: +t, valor, tipo, pais: pais(codigo), origem: origem || SEM });
  }
  for (const p of pedidos) {
    if (p.canal === "premium") continue;
    incluir(p.t, centavos(p.valor), p.canal === "app" ? "musicaApp" : "frente", p.pais, p.origem);
    for (const v of ofertas(p)) incluir(p.t, v, "oferta", p.pais, p.origem);
  }
  for (const e of eventos) {
    const tipo = { assinou: "assinatura", renovou: e.primeiro ? "assinatura" : "renovacao", video: "video", estilo: "estilo", libro: "livro", upsell_pos: "pos" }[e.tipo];
    if (tipo) incluir(e.t, centavos(e.valor), tipo, e.pais, e.origem);
  }
  const ordem = (a, b) => a === b ? 0 : a < b ? -1 : 1;
  return lista.sort((a, b) => b.t - a.t || ordem(a.origem, b.origem) || ordem(a.tipo, b.tipo) || b.valor - a.valor || ordem(a.pais || "", b.pais || ""));
}
function montar(r, { pedidos = [], eventos = [], coorte = {}, geral = coorte, porFunil = [], contas = {}, uso = [], acessos = [], ativacao = {}, serieFunil = [], canais = [] }) {
  const todas = vendas(pedidos, eventos);
  const intervaloAtual = (x) => x.t >= r.inicio && x.t < r.limite;
  const lista = todas.filter(intervaloAtual);
  const anteriores = todas.filter((x) => x.t >= r.antes && x.t < r.corte);
  const numeros = (registros) => ({ n: registros.length, valor: registros.reduce((s, x) => s + x.valor, 0) });
  const atual = numeros(lista);
  const porOrigem = Object.fromEntries([...(r.funis || []).map((f) => f.id), HIST, SEM].map((id) => [id, { n: 0, valor: 0, assinantes: 0, testes: 0 }]));
  const grupos = {};
  const geo = {};
  const divisor = r.dias === 1 ? 36e5 : DIA;
  const serie = Array.from({ length: r.dias === 1 ? 24 : r.dias }, (_, i) => ({
    t: r.inicio + i * divisor,
    n: 0,
    valor: 0,
    anterior: 0,
    nAnterior: 0
  }));
  const ritmo = Array(84).fill(0);
  const porHora = Array.from({ length: 24 }, (_, hora) => ({ hora, n: 0, valor: 0 }));
  for (const x of lista) {
    const hora = porHora[new Date(x.t - BRT).getUTCHours()];
    hora.n++;
    hora.valor += x.valor;
    const destino = porOrigem[x.origem] || porOrigem[SEM];
    destino.n++;
    destino.valor += x.valor;
    const g = grupos[x.tipo] ||= { n: 0, valor: 0 };
    g.n++;
    g.valor += x.valor;
    const p = geo[x.pais || "XX"] ||= { codigo: x.pais, n: 0, valor: 0 };
    p.n++;
    p.valor += x.valor;
    const ponto = serie[Math.floor((x.t - r.inicio) / divisor)];
    ponto.n++;
    ponto.valor += x.valor;
    ritmo[Math.floor((x.t - r.inicio) * ritmo.length / (r.dias * DIA))]++;
  }
  for (const x of anteriores) {
    const ponto = serie[Math.floor((x.t - r.antes) / divisor)];
    ponto.anterior += x.valor;
    ponto.nAnterior++;
  }
  const ev = eventos.filter(intervaloAtual);
  const novos = ev.filter((e) => e.primeiro && e.valor > 0).length;
  const testes = ev.filter((e) => e.tipo === "assinou" && e.gratis).length;
  for (const e of ev) {
    const destino = porOrigem[e.origem] || porOrigem[SEM];
    if (e.primeiro && e.valor > 0) destino.assinantes++;
    if (e.tipo === "assinou" && e.gratis) destino.testes++;
  }
  const app = {
    contas,
    uso,
    acessos,
    ativacao,
    cancelamentos: ev.filter((e) => e.tipo === "cancelou").length,
    inclusas: pedidos.filter((p) => intervaloAtual(p) && p.canal === "premium").length + ev.filter((e) => ["video", "estilo", "libro"].includes(e.tipo) && !Number(e.valor)).length,
    novos,
    testes,
    pos: numeros(lista.filter((x) => x.tipo === "pos")),
    convertidos: ev.filter((e) => e.primeiro && e.tinha_teste).length
  };
  return {
    periodo: r,
    atual,
    anterior: numeros(anteriores),
    grupos,
    porOrigem,
    porHora,
    ritmo,
    serie,
    paises: Object.values(geo).sort((a, b) => b.n - a.n || b.valor - a.valor),
    recentes: lista.slice(0, 60),
    funil: { coorte, geral, porFunil, serie: serieFunil, canais },
    app
  };
}

// nuvem/leitura-portal.mjs
var headers = { "Cache-Control": "private, no-store", "Vary": "Cookie", "X-Content-Type-Options": "nosniff" };
var falha = (status) => new Response(null, { status, headers });
async function leituraPortal(req, sessao, db, sql, agora = Date.now()) {
  if (!sessao?.user) return falha(401);
  if (sessao.user.role !== "ADMIN") return falha(403);
  if (req.method !== "POST") return falha(405);
  if (req.headers.get("x-operacao") !== "latam-v1" || req.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") return falha(400);
  const max = 8192;
  if (Number(req.headers.get("content-length")) > max) return falha(413);
  let r;
  try {
    const corpo = await req.text();
    if (new TextEncoder().encode(corpo).length > max) return falha(413);
    const { de, ate, funil, funis, op } = JSON.parse(corpo);
    if (op !== "es" || !de || !ate || ![de, ate, funil].every((s) => typeof s === "string") || !Array.isArray(funis)) return falha(400);
    r = intervalo(new URLSearchParams({ de, ate, funil, op }), agora, funis);
  } catch {
    return falha(400);
  }
  try {
    const dados = await db.$transaction(async (t) => {
      await t.$executeRaw`SET TRANSACTION READ ONLY`;
      await t.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
      await t.$executeRaw`SET LOCAL statement_timeout = '8s'`;
      return ler(r, sql, (consulta) => t.$queryRaw(consulta));
    }, { timeout: 13500, maxWait: 1500, isolationLevel: "RepeatableRead" });
    return Response.json({ versao: 1, ...montar(r, dados) }, { headers });
  } catch {
    return falha(503);
  }
}

// rota-latam.js
async function POST(req) {
  try {
    const sessao = await getServerSession(authOptions);
    return await leituraPortal(req, sessao, prisma, Prisma.sql);
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
export {
  POST
};
