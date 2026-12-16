import { emailPedido, grupos, lerPedido, produtos, valorPedido, type FontePedido, type Grupo, type Produto, type Regiao, type Selo } from "./pedidos";
import { periodos, type Periodo } from "./periodo";

export const tamanhoPagina = 50;
export const situacoes = {
  compras: "Compras", pendentes: "Pendentes", enviados: "Enviados", erro: "Com erro",
  fotos: "Sem fotos", confirmacao: "Sem confirmação", rastreio: "Sem rastreio",
} as const;
export const etapas: Record<string, string> = {
  front: "Venda inicial", up1: "Upsell 1", up2: "Upsell 2", up3: "Upsell 3",
  ds1: "Downsell 1", ds2: "Downsell 2", ds3: "Downsell 3", ds4: "Combo · DS4",
  ob1: "Oferta de vídeo", video: "Upsell de vídeo", estilo_app: "Estilo no app",
  video_app: "Vídeo no app", livro_app: "Livro no app",
};
export function opcoesProdutos(regiao: Regiao) {
  const lista: Produto[] = ["musica", "pagina", "estilo", "video"];
  return regiao === "es" ? lista.concat("extras", "livro") : lista.concat("video_bump");
}
export type Filtros = {
  q: string; periodo: Periodo; desde: string; ate: string; plano: string;
  produto: Produto | ""; oferta: string; situacao: keyof typeof situacoes | "" | "rastreadas";
  view: Grupo; page: number;
};

const tem = (obj: object, k: string) => Object.prototype.hasOwnProperty.call(obj, k);

export function filtrosDe(sp: Pick<URLSearchParams, "get">): Filtros {
  const str = (campo: string) => sp.get(campo) || "";
  const desde = str("desde") || str("data"), ate = str("ate") || str("data");
  const tipo = str("periodo");
  const view = str("view");
  const f: Filtros = {
    q: str("q").slice(0, 200), plano: str("plano").slice(0, 80), desde, ate,
    periodo: tem(periodos, tipo) ? tipo as Periodo : desde || ate ? "intervalo" : view || str("q") ? "geral" : "hoje",
    produto: tem(produtos, str("produto")) ? str("produto") as Produto : "",
    situacao: tem(situacoes, str("situacao")) || str("situacao") === "rastreadas" ? str("situacao") as Filtros["situacao"] : "",
    oferta: tem(etapas, str("oferta")) ? str("oferta") : "",
    view: tem(grupos, view) ? view as Grupo : "todos",
    page: Math.max(1, Math.min(1000000, Math.floor(Number(str("page"))) || 1)),
  };
  // Favoritos da versão anterior e links das telas de apoio.
  if (view && !tem(grupos, view)) {
    const m = /^(bump_)?(musica|video|estilo|pagina)(?:_(.*))?$/.exec(view);
    const legado: Record<string, Filtros["situacao"]> = {
      todos: "compras", pagos: "compras", entregue: "enviados", entregues: "enviados",
      pendente: "pendentes", pendentes: "pendentes", sem_fotos: "fotos",
      erro: "erro", rastreio: "rastreio", sem_confirmacao: "confirmacao",
    };
    if (m) {
      f.produto = m[1] && m[2] === "video" ? "video_bump" : m[2] as Produto;
      f.situacao = legado[m[3]] || "compras";
    } else if (view === "pagos" || view === "entregues") {
      f.produto = "musica";
      f.situacao = legado[view];
    } else if (/^(venda|sem_rastreio)_/.test(view)) {
      const id = view.replace(/^(venda|sem_rastreio)_/, "");
      if (tem(produtos, id)) f.produto = id as Produto;
      if (tem(etapas, id)) f.oferta = id;
      f.situacao = view.startsWith("venda") ? "compras" : "rastreio";
    }
  }
  return f;
}

// A busca suspende o recorte da lista. O mesmo critério vale para URLs antigas
// e para consultas diretas à API, inclusive se vierem com um intervalo inválido.
export function filtrosDaConsulta(f: Filtros): Filtros {
  const q = f.q.trim().replace(/^#+\s*/, "");
  if (!q) return f.q ? { ...f, q: "" } : f;
  return {
    q, page: f.page, view: "todos", periodo: "geral", desde: "", ate: "",
    plano: "", produto: "", oferta: "", situacao: "",
  };
}

export function parametros(f: Filtros) {
  const sp = new URLSearchParams();
  for (const [campo, val] of Object.entries(f)) {
    if (!val || (campo === "view" && val === "todos") || (campo === "page" && val === 1)) continue;
    if ((campo === "desde" || campo === "ate") && f.periodo !== "intervalo") continue;
    sp.set(campo, String(val));
  }
  return sp;
}

function placar() {
  return { compras: 0, pendentes: 0, enviados: 0, erro: 0, fotos: 0, confirmacao: 0, rastreio: 0 };
}
export type LinhaPedido = {
  id: string; nome: string; email: string; selo: Selo;
  // As buscas de operador e produtor não incluem os campos administrativos.
  dataPedido?: string | null; valorCentavos?: number | null;
};
type LinhaOferta = { vendas: number; rastreadas: number; rastreio: number; receita: number };
export type Resumo = {
  totais: Record<Grupo, number>;
  anteriores: { pendentes: number; erro: number; fotos: number };
  porProduto: Partial<Record<Produto, ReturnType<typeof placar>>>;
  porOferta: Record<string, LinhaOferta>;
  pedidos: LinhaPedido[]; total: number;
  primeiras?: Partial<Record<Grupo, { pedidos: LinhaPedido[]; total: number }>>;
};

export function novoResumo(adiantarFilas = false): Resumo {
  return {
    totais: { todos: 0, compras: 0, pendentes: 0, enviados: 0, erro: 0, fotos: 0, rastreio: 0 },
    anteriores: { pendentes: 0, erro: 0, fotos: 0 },
    porProduto: {}, porOferta: {}, pedidos: [], total: 0,
    ...(adiantarFilas ? { primeiras: {} } : {}),
  };
}

export function escolherFila(resumo: Resumo, f: Filtros): Resumo {
  if (f.page !== 1 || f.view === "todos" || !resumo.primeiras) return resumo;
  const fila = resumo.primeiras[f.view] || { pedidos: [], total: 0 };
  return { ...resumo, ...fila };
}

export function incluirAnteriores(f: Filtros) {
  return f.periodo === "hoje" && !f.q && (!f.situacao ||
    ["pendentes", "erro", "fotos", "confirmacao"].includes(f.situacao));
}

// A fila de trabalho começa pelas pendências anteriores. O movimento do dia
// (pedidos, compras, envios, rastreio e receita) continua separado.
export function registrar(r: Resumo, regiao: Regiao, f: Filtros, p: FontePedido, anterior = false) {
  const l = lerPedido(regiao, p);
  if (anterior && !l.pendente) return;
  const vendas = l.vendas.filter(v => (!f.oferta || v.oferta === f.oferta) && (!f.produto || v.produtos.includes(f.produto)));
  if (f.oferta && !vendas.length) return;
  const itens = l.entregas.filter(e => (!f.produto || e.produto === f.produto) &&
    (!f.oferta || vendas.some(v => v.produtos.includes(e.produto))));
  if (f.produto && !itens.length) return;
  const vendasDoPeriodo = anterior ? [] : vendas;
  const estados = itens.map(e => ({
    produto: e.produto, compras: !anterior, enviados: !anterior && e.enviada,
    pendentes: !e.enviada && !l.encerrado, erro: e.erro && !l.encerrado,
    fotos: !!e.semFotos && !l.encerrado, confirmacao: !!e.semConfirmacao && !l.encerrado,
    rastreio: vendasDoPeriodo.some(v => v.rastreada === false && v.produtos.includes(e.produto)),
  }));
  const { situacao } = f;
  if (situacao === "rastreadas") {
    if (!vendasDoPeriodo.some(v => v.rastreada)) return;
  } else if (situacao && !estados.some(i => i[situacao])) return;

  const pendentes = estados.some(e => e.pendentes);
  if (anterior && !pendentes) return;
  const grupo = {
    // Ao abrir uma pendência por produto em Entregas, a lista já vem filtrada.
    todos: !anterior || !!situacao, compras: !anterior && itens.length > 0, pendentes, enviados: l.selo === "enviado",
    erro: estados.some(e => e.erro), fotos: estados.some(e => e.fotos),
    rastreio: vendasDoPeriodo.some(v => v.rastreada === false),
  };
  if (anterior) {
    r.anteriores.pendentes++;
    if (grupo.erro) r.anteriores.erro++;
    if (grupo.fotos) r.anteriores.fotos++;
  }
  function linha(grupo: Grupo): LinhaPedido {
    const destacar = (grupo === "rastreio" || situacao === "rastreio") && l.selo === "enviado";
    const data = p.data_pedido ?? p.criado_em;
    return {
      id: p.id, nome: p.nome, email: emailPedido(p), selo: destacar ? "rastreio" : l.selo,
      dataPedido: data instanceof Date ? data.toISOString() : data ?? null,
      valorCentavos: valorPedido(p, l),
    };
  }
  for (const k of Object.keys(grupos) as Grupo[]) {
    if (!grupo[k]) continue;
    r.totais[k] += k === "compras" ? itens.length : 1;
    // A primeira página de cada cartão cabe na mesma leitura. Trocar o status
    // no celular não deve percorrer todo o histórico de novo.
    if (r.primeiras && k !== "todos") {
      const fila = r.primeiras[k] ??= { pedidos: [] as LinhaPedido[], total: 0 };
      fila.total++;
      if (k !== "compras" && fila.pedidos.length < tamanhoPagina) fila.pedidos.push(linha(k));
    }
  }
  for (const e of estados) {
    if (anterior && !e.pendentes) continue;
    const item = r.porProduto[e.produto] ??= placar();
    for (const k of Object.keys(item) as (keyof typeof item)[]) if (e[k]) item[k]++;
  }
  for (const v of vendasDoPeriodo) {
    const o = r.porOferta[v.oferta] ??= { vendas: 0, rastreadas: 0, rastreio: 0, receita: 0 };
    o.vendas++;
    o.receita += v.valor;
    if (v.rastreada === false) o.rastreio++;
    if (v.rastreada === true) o.rastreadas++;
  }
  if (!grupo[f.view]) return;
  const indice = r.total++;
  if (indice < (f.page - 1) * tamanhoPagina || indice >= f.page * tamanhoPagina) return;
  r.pedidos.push(linha(f.view));
}
