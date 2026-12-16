// node scripts/testar-painel.cjs — não carrega .env, não abre conexão nem dispara envios.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const raiz = path.resolve(__dirname, "..");
// Executa o mesmo TypeScript usado pelo Next, com substitutos locais para dependências de servidor.
function modulo(arquivo, substitutos = {}, pasta = raiz) {
  if (Object.hasOwn(substitutos, arquivo)) return substitutos[arquivo];
  const caminho = arquivo.startsWith("@/") ? path.resolve(raiz, arquivo.slice(2)) : path.resolve(pasta, arquivo);
  const fonte = fs.readFileSync(caminho + ".ts", "utf8");
  const { outputText } = ts.transpileModule(fonte, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  } });
  const exp = {};
  const importar = nome => modulo(nome, substitutos, path.dirname(caminho));
  new Function("exports", "require", outputText)(exp, importar);
  return exp;
}

const { lerPedido, acaoRapida, caminhoPedido } = modulo("@/lib/painel/pedidos");
const { escolherFila, novoResumo, filtrosDaConsulta, filtrosDe, incluirAnteriores, parametros, registrar } = modulo("@/lib/painel/resumo");
const { cidades, hoje, intervalo, dataHora, dataHoraCompleta, dataPainel } = modulo("@/lib/painel/periodo");
const base = { id: "A", nome: "Nome de teste", status: "pago", valor: "12.90", rastreado: true, gerou_musica: true, entrega_email: true };
const es = dados => lerPedido("es", { ...base, ...dados });
const br = dados => lerPedido("br", { ...base, ...dados });
const fila = (exemplos, ajustes = {}) => {
  const r = novoResumo(), f = { ...filtrosDe(new URLSearchParams()), ...ajustes };
  exemplos.forEach((p, i) => registrar(r, "es", f, { ...base, id: String(i), ...p }));
  return r;
};

test("o front enviado não encerra um pedido que ainda tem uma página ou um estilo em aberto", () => {
  assert.equal(es({}).selo, "enviado");
  assert.equal(es({ up1_status: "pago" }).selo, "pendente");
  assert.equal(es({ up2_status: "pago", estilo2: "Jazz" }).selo, "pendente");
  assert.equal(es({ up2_status: "pago", estilo2: "Jazz", up_erro_geracao: true }).selo, "erro");
  assert.equal(es({ up2_status: "pago", estilo2: "Jazz", up_entrega_email: true }).selo, "enviado");
  assert.equal(es({ up2_status: "pago", upsell: "estilo_up" }).selo, "erro");
  assert.equal(es({ up1_status: "pago", entrega_email: false, pagina_entrega_email: true }).selo, "pendente");
  assert.equal(es({ entrega_email: false, gerou_musica: false, erro_geracao: true }).selo, "erro");
});

test("V3 inclui página com a música. Vídeo, estilo e livro do app são entregas distintas", () => {
  const v3 = { funil: "abc-es-v3", up1_status: "pago" };
  assert.equal(es(v3).entregas.length, 1);
  assert.equal(es(v3).vendas.length, 1);
  assert.equal(es(v3).semRastreio, false);
  const app = es({ funil: "abc-es-v3", canal: "premium", rastreado: false, valor: 0, upsell: "video_app,estilo_app,libro_app",
    upsell_amount: "3,4,5", bump1: "video", up2_status: "pago", up2_valor: 4, estilo2: "Forró",
    video: { producao: "aguardando_fotos" }, libro: { estado: "criando" } });
  assert.equal(app.selo, "fotos");
  assert.equal(app.entregas.length, 4);
  assert.equal(app.semRastreio, false);
  assert.equal(app.vendas.reduce((s, v) => s + v.valor, 0), 1200);
});

test("combo tem uma cobrança e vários produtos. Os três rastreios precisam estar completos", () => {
  const p = { upsell: "combo4", upsell_amount: "8.99", bump1: "video", up1_status: "pago", up2_status: "pago",
    estilo2: "Rock", up1_valor: 3, up2_valor: 3, pagina_entrega_email: true, up_entrega_email: true,
    up1_rastreado: true, up2_rastreado: true, video: { producao: "concluido", entrega_email: true, rastreado: false } };
  const r = fila([p]);
  assert.equal(r.totais.todos, 1);
  assert.equal(r.totais.compras, 4);
  assert.equal(r.totais.enviados, 1);
  assert.equal(r.totais.rastreio, 1);
  assert.equal(r.porOferta.ds4.receita, 899);
  assert.deepEqual(Object.keys(r.porOferta), ["front", "ds4"]);
  assert.equal(es({ ...p, video: { ...p.video, rastreado: true } }).semRastreio, false);
});

test("vídeo sem fotos, sem música, sem confirmação e com falha são estados diferentes", () => {
  const sem = { producao: "aguardando_fotos", entrega_email: false };
  const foto = es({ video: sem });
  assert.equal(foto.pendente, true);
  assert.equal(foto.semFotos, true);
  assert.equal(foto.entregas[1].semConfirmacao, true);
  assert.equal(es({ video: { ...sem, aberto_em: "2026-12-10" } }).entregas[1].semConfirmacao, false);
  assert.equal(es({ video: { ...sem, producao: "aguardando_musica" } }).semFotos, false);
  assert.equal(es({ video: { ...sem, producao: "erro" } }).selo, "erro");
  assert.equal(es({ video: { ...sem, producao: "renderizando", atualizado_em: new Date(Date.now() - 62 * 60000) } }).selo, "erro");
  assert.equal(es({ video: { ...sem, producao: "renderizando", atualizado_em: new Date() } }).selo, "pendente");
  assert.equal(es({ video: { ...sem, producao: "concluido", envio_confirmacao: true } }).selo, "pendente");
  assert.equal(es({ bump1: "video" }).selo, "erro");
  assert.equal(es({ upsell: "video", up2_status: "pago" }).selo, "erro");
  assert.equal(es({ upsell: "versoes", up2_status: "pago", up_entrega_email: true }).selo, "enviado");
});

test("BR aceita um canal de entrega, sinaliza erro explícito, confere bumps e ignora vídeo não pago", () => {
  assert.equal(br({ entrega_email: false, entrega_whatsapp: true }).selo, "enviado");
  assert.equal(br({ entrega_email: false, entrega_whatsapp: true, bumps_enviados: "musica.email!" }).selo, "erro");
  assert.equal(br({ bumps: "estilo:10", link_audio2: "x" }).selo, "pendente");
  const pagina = br({ bumps: "pagina:10", link_pagina: "x", bumps_enviados: "pagina.email@2026-12-14T15:23:00Z" });
  assert.equal(pagina.selo, "enviado");
  assert.equal(pagina.entregas[1].quando, "2026-12-14T15:23:00Z");
  assert.equal(br({ video: { status: "pendente", producao: "aguardando_fotos" } }).selo, "enviado");
  const video = { status: "pago", producao: "concluido", valor: "19.90", entrega_whatsapp: false };
  assert.equal(br({ video }).selo, "pendente");
  assert.equal(br({ video: { ...video, entrega_whatsapp: true } }).selo, "enviado");
  assert.equal(br({ video: { ...video, entrega_whatsapp: true } }).entregas[1].quando, null);
  assert.equal(br({ video }).vendas.length, 2);
  assert.equal(br({ video, bumps: "video:19.90" }).vendas.length, 1);
});

test("cada contador bate com a sua lista, que contém só os dados do cartão", () => {
  const casos = [
    { email: "teste@example.invalid", letra: "privado", telefone: "123" },
    { entrega_email: false, gerou_musica: false, erro_geracao: true, up1_status: "pago", up1_rastreado: true },
    { bump1: "video", video: { producao: "aguardando_fotos" } },
    { rastreado: false },
    { status: "pendente", entrega_email: false },
    { status: "cancelado", entrega_email: false, gerou_musica: false, erro_geracao: true },
    { status: "recuperado" },
  ];
  const r = fila(casos);
  assert.deepEqual(r.totais, { todos: 7, compras: 7, pendentes: 2, enviados: 2, erro: 1, fotos: 1, rastreio: 1 });
  for (const [view, n] of Object.entries(r.totais)) {
    const filtrado = fila(casos, { view });
    assert.deepEqual(filtrado.totais, r.totais);
    assert.equal(filtrado.total, view === "compras" ? 5 : n);
  }
  assert.deepEqual(r.pedidos[0], {
    id: "0", nome: base.nome, email: "teste@example.invalid", selo: "enviado", dataPedido: null, valorCentavos: 1290,
  });
  assert.deepEqual(fila(casos, { view: "rastreio" }).pedidos.map(p => p.selo), ["rastreio"]);
  assert.equal(fila(casos, { produto: "pagina", situacao: "erro" }).total, 1);
  assert.equal(fila(casos, { produto: "video", situacao: "confirmacao" }).total, 1);
  assert.equal(fila(casos, { oferta: "front", situacao: "rastreadas" }).total, 4);
  const ultimos = fila(Array.from({ length: 103 }, () => ({})), { page: 3 });
  assert.deepEqual(ultimos.pedidos.map(p => p.id), ["100", "101", "102"]);
  assert.equal(ultimos.total, 103);
});

test("o cartão mostra o e-mail sem sufixo e usa o horário do pedido em Brasília, com criação como alternativa", () => {
  const data_pedido = new Date("2026-12-14T22:35:00.000Z");
  const criado_em = new Date("2026-12-14T22:59:00.000Z");
  const r = fila([
    { data_pedido, criado_em, email: "  cliente+es@example.invalid?teste=1 ", data_entrega: "2026-12-15T03:20:00Z" },
    { data_pedido: null, criado_em },
  ]);
  assert.equal(r.pedidos[0].email, "cliente+es@example.invalid");
  assert.equal(dataHora(r.pedidos[0].dataPedido), "14/12 · 19:35");
  assert.equal(dataHora(r.pedidos[1].dataPedido), "14/12 · 19:59");
  assert.equal(r.pedidos[1].email, "");
});

test("o total do cartão inclui os extras uma única vez e não muda ao filtrar um produto", () => {
  const comEstilo = { up2_status: "pago", estilo2: "Rock", up2_valor: "4.90" };
  assert.equal(fila([comEstilo], { produto: "estilo" }).pedidos[0].valorCentavos, 1780);
  assert.equal(fila([comEstilo], { oferta: "front" }).pedidos[0].valorCentavos, 1780);
  const combo = { ...comEstilo, up1_status: "pago", up1_valor: 3, upsell: "combo4", upsell_amount: "8.99", bump1: "video" };
  assert.equal(fila([combo]).pedidos[0].valorCentavos, 2189);
  const r = novoResumo();
  const f = filtrosDe(new URLSearchParams());
  const video = { status: "pago", producao: "concluido", valor: "9.90", entrega_whatsapp: true };
  registrar(r, "br", f, { ...base, video });
  registrar(r, "br", f, { ...base, id: "B", bumps: "video:9.90", video });
  assert.deepEqual(r.pedidos.map(p => p.valorCentavos), [2280, 1290]);
});

test("o cartão diferencia valor pendente, compra gratuita e ausência de preço", () => {
  const r = fila([
    { status: "pendente", valor: "17.99" }, { canal: "premium", valor: 0 },
    { valor: null }, { status: "pendente", valor: null },
  ]);
  assert.deepEqual(r.pedidos.map(p => p.valorCentavos), [1799, 0, null, null]);
  assert.equal(r.pedidos[0].selo, "aguardando");
});

test("ficha, histórico, entregas e App exibem o mesmo instante em Brasília", () => {
  const pedido = "2026-12-14T22:35:00.000Z";
  assert.equal(cidades.es, "Brasília");
  assert.equal(cidades.br, "Brasília");
  assert.equal(dataHora(pedido), "14/12 · 19:35");
  assert.equal(dataHora(new Date(pedido)), dataHora("2026-12-14T17:35:00-05:00"));
  assert.equal(dataHoraCompleta(pedido), "14/12/2026, 19:35");
  assert.equal(dataHora("2026-12-15T02:59:59Z"), "14/12 · 23:59");
  assert.equal(dataHora("2026-12-15T03:00:00Z"), "15/12 · 00:00");
  assert.equal(dataPainel("2026-12-15T01:15:00Z"), "14/12/2026");
  assert.equal(dataHora(null), "");
  assert.equal(dataHora("inválida"), "");
});

test("Hoje, Ontem, semana e datas manuais respeitam a meia-noite de Brasília em ES e BR", () => {
  const agora = new Date("2026-12-14T03:00:00Z");
  for (const regiao of ["br", "es"]) {
    assert.equal(hoje(regiao, new Date(+agora - 1)), "2026-12-13");
    assert.equal(hoje(regiao, agora), "2026-12-14");
    const dia = intervalo(regiao, "hoje", "", "", agora);
    assert.equal(dia.gte.toISOString(), "2026-12-14T03:00:00.000Z");
    assert.equal(dia.lt.toISOString(), "2026-12-15T03:00:00.000Z");
    assert.equal(+intervalo(regiao, "ontem", "", "", agora).lt, +dia.gte);
    assert.equal(intervalo(regiao, "semana", "", "", agora).gte.toISOString(), "2026-12-08T03:00:00.000Z");
    assert.equal(intervalo(regiao, "intervalo", "", "2026-12-14T14:20").lt.toISOString(), "2026-12-14T17:21:00.000Z");
    for (const data of ["2026-03-08", "2026-07-20", "2026-11-01", "2026-12-14"]) {
      const { gte, lt } = intervalo(regiao, "intervalo", data, data);
      assert.equal(gte.toISOString(), data + "T03:00:00.000Z");
      assert.equal((lt - gte) / 3600000, 24);
    }
  }
  assert.throws(() => intervalo("br", "intervalo", "2026-02-30", ""));
  assert.throws(() => intervalo("br", "intervalo", "2026-12-14", "2026-12-01"));
  assert.equal(intervalo("es", "intervalo", "2026-03-08T02:20", "").gte.toISOString(), "2026-03-08T05:20:00.000Z");
});

test("a lista e o resumo ES concordam com a ficha e preservam datas ISO com fuso explícito", () => {
  const { baseDoPeriodo } = modulo("@/lib/es-resumo");
  const data = "2026-12-14";
  const base = baseDoPeriodo({ data, plano: "canal:quiz" });
  assert.equal(base.canal, null);
  assert.deepEqual(base.data_pedido, intervalo("es", "intervalo", data, data));
  const minuto = baseDoPeriodo({ desde: data + "T19:35", ate: data + "T19:35" }).data_pedido;
  assert.equal(minuto.gte.toISOString(), data + "T22:35:00.000Z");
  assert.equal(minuto.lt.toISOString(), data + "T22:36:00.000Z");
  const iso = baseDoPeriodo({ desde: data + "T19:35:12-03:00", ate: data + "T23:01:02.000Z" }).data_pedido;
  assert.equal(iso.gte.toISOString(), data + "T22:35:12.000Z");
  assert.equal(iso.lte.toISOString(), data + "T23:01:02.000Z");
  assert.throws(() => baseDoPeriodo({ data: "2026-02-30" }));
});

test("a entrada padrão abre Todos de Hoje e o endereço preserva os filtros", () => {
  const f = filtrosDe(new URLSearchParams());
  assert.equal(f.periodo, "hoje");
  assert.equal(f.view, "todos");
  const ajustes = { ...f, q: "Rosa", produto: "video", plano: "canal:app", view: "erro", page: 2 };
  assert.deepEqual(filtrosDe(parametros(ajustes)), ajustes);
  assert.equal(filtrosDe(new URLSearchParams("view=video_sem_fotos")).situacao, "fotos");
  assert.equal(filtrosDe(new URLSearchParams("view=bump_video_pendente")).produto, "video_bump");
  assert.equal(filtrosDe(new URLSearchParams("view=constructor")).view, "todos");
});

test("a busca suspende os filtros da lista e limpar o texto devolve o recorte original", () => {
  const filtro = filtrosDe(new URLSearchParams({
    periodo: "intervalo", desde: "2026-12-10", ate: "2026-12-12", plano: "canal:app",
    view: "compras", produto: "video", situacao: "pendentes", oferta: "up1", page: "2",
  }));
  const original = Object.freeze({ ...filtro, q: "  # ABC-001 " });
  const busca = filtrosDaConsulta(original);
  assert.deepEqual(Object.fromEntries(parametros(busca)), { q: "ABC-001", periodo: "geral", page: "2" });
  assert.equal(busca.view, "todos");
  for (const q of ["", "  ", " # "]) assert.deepEqual(filtrosDaConsulta({ ...original, q }), filtro);
  const antigo = filtrosDaConsulta(filtrosDe(new URLSearchParams("view=video_sem_fotos&q=Rosa")));
  assert.equal(antigo.produto, "");
  assert.equal(antigo.situacao, "");
  assert.equal(antigo.q, "Rosa");
});

test("o endereço do pedido contém só o ID, em um segmento", () => {
  assert.equal(caminhoPedido("pedido-123"), "/dashboard/pedido-123");
  assert.equal(caminhoPedido("cs_ABC?x=1#2"), "/dashboard/cs_ABC%3Fx%3D1%232");
});

test("a API procura no histórico ES e BR mesmo com data, plano e situação no link antigo", async () => {
  for (const regiao of ["es", "br"]) {
    const pedido = { ...base, id: "pedido-antigo", data_pedido: new Date("2025-01-10T12:00:00Z") };
    const consultas = [];
    const prisma = { [regiao === "es" ? "pedidoEs" : "pedido"]: { findMany: async ({ where }) => {
      consultas.push(where);
      return [pedido];
    } } };
    const api = modulo("@/app/api/painel/pedidos/route", {
      "next/server": { NextResponse: Response }, "next-auth": { getServerSession: () => ({ user: { role: "ADMIN" } }) },
      "@/lib/auth": {}, "@/lib/prisma": { prisma }, "@/lib/presentes": {}, "@/lib/libro": { temLibro: () => false },
    });
    for (const periodo of ["hoje", "geral", "intervalo"]) {
      const sp = new URLSearchParams({ regiao, periodo, q: "#pedido-antigo", desde: "inválida", plano: "canal:app",
        produto: "video", situacao: "erro", oferta: "up3", view: "pendentes" });
      const r = await api.GET({ nextUrl: new URL("http://localhost/?" + sp), signal: new AbortController().signal });
      assert.equal(r.status, 200);
      const resultado = await r.json();
      assert.deepEqual(resultado.pedidos.map(p => p.id), [pedido.id]);
      assert.equal(resultado.totais.todos, 1);
      const [datas, busca, plano] = consultas.at(-1).AND;
      assert.deepEqual(datas, {});
      assert.deepEqual(plano, {});
      assert.ok(busca.OR.some(cond => cond.id?.contains === pedido.id));
    }
  }
});

test("a API separa ADMIN dos demais perfis e retorna só a página pedida, inclusive entre lotes", async () => {
  let sessao = null;
  const pedidos = Array.from({ length: 1003 }, (_, i) => ({
    ...base, id: String(i), email: i + "@example.invalid", data_pedido: new Date("2026-12-15T13:10:00Z"),
  }));
  let consultas = 0;
  const prisma = { pedidoEs: { findMany: async op => {
    consultas++;
    assert.equal(op.select.email, true);
    assert.equal(op.select.data_pedido, true);
    assert.equal(op.select.valor, true);
    assert.equal(op.select.telefone, undefined);
    assert.equal(op.select.letra, undefined);
    assert.equal(op.select.video.select.fotos, undefined);
    const de = op.cursor ? Number(op.cursor.id) + op.skip : 0;
    return pedidos.slice(de, de + op.take);
  } } };
  const api = modulo("@/app/api/painel/pedidos/route", {
    "next/server": { NextResponse: Response }, "next-auth": { getServerSession: () => sessao },
    "@/lib/auth": {}, "@/lib/prisma": { prisma }, "@/lib/presentes": {},
    "@/lib/libro": { temLibro: () => false }, "@/lib/es-resumo": { wherePlanoEs: () => ({}) },
  });
  const consulta = (qs = "regiao=es&periodo=geral&page=21") => api.GET({ nextUrl: new URL("http://localhost/?" + qs), signal: new AbortController().signal });
  assert.equal((await consulta()).status, 401);
  sessao = { user: { role: "OPERADOR" } };
  assert.equal((await consulta()).status, 403);
  sessao.user.role = "PRODUTOR";
  assert.equal((await consulta()).status, 403);
  sessao.user.role = "ADMIN";
  assert.equal((await consulta("regiao=x")).status, 400);
  assert.equal((await consulta("regiao=es&periodo=intervalo&desde=2026-15-55")).status, 400);
  assert.equal(consultas, 0);
  const r = await consulta();
  assert.equal(consultas, 2);
  const lista = await r.json();
  assert.equal(lista.total, 1003);
  assert.deepEqual(lista.pedidos.map(x => x.id), ["1000", "1001", "1002"]);
  assert.equal(lista.pedidos[0].email, "1000@example.invalid");
  assert.equal(dataHora(lista.pedidos[0].dataPedido), "15/12 · 10:10");
  assert.equal(lista.pedidos[0].valorCentavos, 1290);
  assert.match(r.headers.get("cache-control"), /no-store/);
});

test("só Hoje inclui as pendências anteriores, sem ampliar compras, envios, rastreio ou buscas", () => {
  const f = filtrosDe(new URLSearchParams());
  assert.ok(incluirAnteriores(f));
  for (const situacao of ["pendentes", "erro", "fotos", "confirmacao"]) {
    assert.ok(incluirAnteriores({ ...f, produto: "video", situacao }));
  }
  for (const situacao of ["compras", "enviados", "rastreio", "rastreadas"]) {
    assert.ok(!incluirAnteriores({ ...f, situacao }));
  }
  for (const periodo of ["ontem", "semana", "intervalo", "geral"]) assert.ok(!incluirAnteriores({ ...f, periodo }));
  assert.ok(!incluirAnteriores({ ...f, q: "cliente" }));
});

test("a virada em Brasília mantém pendências ES e BR no topo sem repetir a venda nem a receita", async () => {
  for (const regiao of ["es", "br"]) {
    const consultas = [];
    const extra = regiao === "es" ? { up2_status: "pago", estilo2: "Rock", up2_valor: 4 } : { bumps: "estilo:4", link_audio2: "audio" };
    const tabela = { findMany: async ({ where, orderBy }) => {
      const [data, , plano] = where.AND;
      const faixa = data.OR[0].data_pedido;
      assert.deepEqual(data.OR[1], { data_pedido: null, criado_em: faixa });
      assert.deepEqual(plano, { plano: "silver" });
      consultas.push(faixa);
      if (where.OR) {
        assert.equal(orderBy[0].criado_em, "asc");
        assert.equal(faixa.gte?.toISOString(), regiao === "br" ? "2026-05-16T03:00:00.000Z" : undefined);
        return [
          { ...base, ...extra, id: "extra", data_pedido: null, criado_em: new Date(+faixa.lt - 8 * 86400000), rastreado: false },
          { ...base, id: "antes", data_pedido: new Date(+faixa.lt - 1), entrega_email: false, gerou_musica: false, erro_geracao: true,
            video: { status: "pago", producao: "aguardando_fotos" } },
          { ...base, id: "ok" }, { ...base, id: "cancelado", ...extra, status: "cancelado" },
          { ...base, id: "reembolso", ...extra, status: "reembolsado" },
          { ...base, id: "aguarda", status: "pendente", entrega_email: false },
        ];
      }
      assert.equal(orderBy[0].criado_em, "desc");
      return [{ ...base, id: "hoje", data_pedido: faixa.gte, entrega_email: false }];
    } };
    const api = modulo("@/app/api/painel/pedidos/route", {
      "next/server": { NextResponse: Response }, "next-auth": { getServerSession: () => ({ user: { role: "ADMIN" } }) },
      "@/lib/auth": {}, "@/lib/prisma": { prisma: { [regiao === "es" ? "pedidoEs" : "pedido"]: tabela } },
      "@/lib/presentes": {}, "@/lib/libro": { temLibro: () => false },
    });
    const sp = new URLSearchParams({ regiao, plano: "silver", filas: "1" });
    const r = await api.GET({ nextUrl: new URL("http://localhost/?" + sp), signal: new AbortController().signal });
    assert.equal(consultas.length, 2);
    assert.equal(+consultas[0].lt, +consultas[1].gte);
    assert.equal(dataHora(consultas[1].gte).slice(-5), "00:00");
    const lista = await r.json();
    assert.deepEqual(lista.totais, { todos: 1, compras: 1, pendentes: 3, enviados: 0, erro: 1, fotos: 1, rastreio: 0 });
    assert.deepEqual(lista.anteriores, { pendentes: 2, erro: 1, fotos: 1 });
    assert.deepEqual(lista.pedidos.map(p => p.id), ["hoje"]);
    assert.deepEqual(lista.primeiras.pendentes.pedidos.map(p => p.id), ["extra", "antes", "hoje"]);
    assert.deepEqual(lista.primeiras.erro.pedidos.map(p => p.id), ["antes"]);
    assert.deepEqual(lista.primeiras.fotos.pedidos.map(p => p.id), ["antes"]);
    assert.deepEqual(lista.porOferta, { front: { vendas: 1, receita: 1290, rastreadas: 1, rastreio: 0 } });
    assert.equal(lista.porProduto.estilo.pendentes, 1);
    assert.equal(lista.porProduto.estilo.compras, 0);
  }
});

test("sem compras hoje, um produto antigo sai da fila assim que sua entrega é confirmada", () => {
  const p = { ...base, up1_status: "pago", up2_status: "pago", estilo2: "Pop" };
  const montar = (entregas, filtro = {}) => {
    const r = novoResumo(true);
    registrar(r, "es", { ...filtrosDe(new URLSearchParams()), ...filtro }, { ...p, ...entregas }, true);
    return r;
  };
  const r = montar({});
  assert.equal(r.total, 0);
  assert.equal(r.anteriores.pendentes, 1);
  assert.equal(r.primeiras.pendentes.pedidos.length, 1);
  assert.equal(r.porProduto.pagina.pendentes, 1);
  assert.equal(r.porProduto.estilo.pendentes, 1);
  assert.equal(r.porProduto.musica, undefined);
  assert.equal(montar({}, { produto: "musica" }).totais.pendentes, 0);
  assert.equal(montar({}, { produto: "pagina", situacao: "pendentes" }).total, 1);
  assert.equal(montar({ pagina_entrega_email: true }).anteriores.pendentes, 1);
  assert.equal(montar({ pagina_entrega_email: true, up_entrega_email: true }).anteriores.pendentes, 0);
});

test("a paginação de pendências atravessa a virada sem perder ou duplicar pedidos", () => {
  const f = filtrosDe(new URLSearchParams());
  const montar = (view, page) => {
    const r = novoResumo(view === "todos");
    for (let i = 0; i < 105; i++) registrar(r, "es", { ...f, view, page }, { ...base, id: String(i), entrega_email: false }, i < 53);
    return r;
  };
  const topo = montar("todos", 1);
  const paginas = [1, 2, 3].map(page => montar("pendentes", page));
  assert.equal(topo.total, 52);
  assert.equal(topo.anteriores.pendentes, 53);
  assert.equal(topo.totais.pendentes, 105);
  assert.deepEqual(topo.primeiras.pendentes.pedidos, paginas[0].pedidos);
  assert.deepEqual(paginas.flatMap(r => r.pedidos.map(p => p.id)), Array.from({ length: 105 }, (_, i) => String(i)));
});

test("edição de contato e de estilo extra exige admin e nunca cria um estilo2 em branco", async () => {
  for (const es of [true, false]) {
    let role = "OPERADOR", dado;
    const prisma = { [es ? "pedidoEs" : "pedido"]: { update: op => { dado = op; return { id: "A", ...op.data }; } } };
    const rota = modulo("@/app/api/" + (es ? "es/" : "") + "pedido/[id]/route", {
      "next/server": { NextResponse: Response }, "next-auth": { getServerSession: () => ({ user: { role } }) },
      "@/lib/prisma": { prisma }, "@/lib/auth": {}, "@/lib/video": {}, "@/lib/video-es-producao": {},
      "@/lib/presentes": {}, "@/lib/libro": {},
    });
    const editar = dados => rota.PATCH({ json: async () => dados }, { params: Promise.resolve({ id: "A" }) });
    assert.equal((await editar({ estilo2: "Blues", email: "a@example.invalid" })).status, 400);
    await editar({ estilo: "Rock", letra: "Teste", estilo2: "Blues" });
    assert.deepEqual(dado.data, { letra: "Teste", estilo: "Rock" });
    assert.equal(dado.select.valor, undefined);
    role = "ADMIN";
    assert.equal((await editar({ estilo2: "   " })).status, 400);
    assert.equal((await editar({ estilo2: "  Blues " })).status, 200);
    assert.equal(dado.data.estilo2, "Blues");
    assert.deepEqual(dado.where.estilo2, { not: null });
  }
});

test("atalhos respeitam o produto que precisa de ação", () => {
  const acao = (regiao, dados) => {
    const p = { ...base, ...dados };
    return acaoRapida(regiao, p, lerPedido(regiao, p), true)?.acao;
  };
  assert.equal(acao("es", { up2_status: "pago", estilo2: "Pop", up_erro_geracao: true }), "estilo");
  assert.equal(acao("es", { video: { producao: "aguardando_fotos" } }), undefined);
  assert.equal(acao("es", { video: { producao: "erro" } }), "video");
  assert.equal(acao("es", { gerou_musica: false, entrega_email: false, erro_geracao: true }), "musica");
  assert.equal(acao("br", { bumps: "video:12" }), "criar_video");
  assert.equal(acao("br", { bumps: "pagina:19", link_pagina: "x" }), "geral");
  assert.equal(acao("es", { status: "cancelado" }), undefined);
});

test("as filas adiantadas são iguais às consultas separadas, inclusive os indicadores de rastreio", () => {
  const f = filtrosDe(new URLSearchParams());
  const r = novoResumo(true);
  const lotes = Array.from({ length: 580 }, (_, i) => ({
    email: i + "@example.invalid", data_pedido: "2026-12-15T13:10:00Z", valor: i + 0.5,
    entrega_email: i % 2 === 0, gerou_musica: i % 3 !== 0, erro_geracao: i % 3 === 0,
    rastreado: i % 5 !== 0, video: i % 7 ? undefined : { producao: "aguardando_fotos" },
  }));
  lotes.forEach((p, i) => registrar(r, "es", f, { ...base, id: String(i), ...p }));
  for (const view of Object.keys(r.totais)) {
    const atual = escolherFila(r, { ...f, view });
    const direto = fila(lotes, { view });
    assert.equal(atual.total, direto.total);
    if (view !== "compras") assert.deepEqual(atual.pedidos, direto.pedidos);
  }
});

test("apenas assinatura com valor zero e menção explícita a teste conta como teste", () => {
  const { eventoDeTeste } = modulo("@/lib/app-painel", { "@/lib/presentes": {}, "@/lib/libro": {} });
  assert.equal(eventoDeTeste({ tipo: "assinou", valor: 0, detalhe: "Teste grátis" }), true);
  assert.equal(eventoDeTeste({ tipo: "assinou", valor: 0, detalhe: "trial" }), true);
  assert.equal(eventoDeTeste({ tipo: "assinou", valor: 0, detalhe: "Acesso promocional" }), false);
  assert.equal(eventoDeTeste({ tipo: "renovou", valor: 0, detalhe: "após trial" }), false);
  assert.equal(eventoDeTeste({ tipo: "assinou", valor: 8, detalhe: "após trial" }), false);
});

test("só uma consulta confirmada pode colocar o livro na fila Sem fotos", () => {
  const { estadoConsultado } = modulo("@/lib/libro", { "@/lib/presentes": {} });
  const livro = origem => ({ upsell: "libro_app", libro: { estado: estadoConsultado(origem) } });
  const semDados = livro(undefined);
  assert.equal(es(semDados).selo, "pendente");
  assert.equal(es(semDados).entregas[1].situacao, "A confirmar");
  assert.equal(es(livro(null)).selo, "fotos");
  const pronto = livro({ fotos: [{}], paginas: [{ foto: "ok" }] });
  assert.equal(es(pronto).selo, "enviado");
  const r = fila([semDados, livro(null), pronto], { view: "fotos" });
  assert.equal(r.totais.fotos, 1);
  assert.equal(r.total, 1);
  assert.equal(r.pedidos[0].id, "1");
});

test("um extra de valor zero não herda o preço de outra oferta", () => {
  const p = { upsell: "video_app", bump1: "video", bump1_valor: 12, video: { producao: "concluido", entrega_email: true } };
  assert.equal(es({ ...p, upsell_amount: "0.00" }).vendas.find(v => v.oferta === "video_app").valor, 0);
  assert.equal(es(p).vendas.find(v => v.oferta === "video_app").valor, 1200);
});
