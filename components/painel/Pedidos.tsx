"use client";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { emailPedido, grupos, lerPedido, rotulos, type Regiao, type Grupo, type FontePedido } from "@/lib/painel/pedidos";
import { dataHora, periodos } from "@/lib/painel/periodo";
import { escolherFila, filtrosDe, novoResumo, parametros, tamanhoPagina, type Filtros, type Resumo } from "@/lib/painel/resumo";
import FiltrosPedidos, { descrever, semRecorte } from "./Filtros";
import Navegacao from "./Navegacao";
import Relatorios, { Compras, dinheiro, numero, secoes, type Secao } from "./Relatorios";
import Icone from "./Icone";
import { LinkPedido, useConsultaPedido } from "./ConsultaPedido";

const espera = () => <p className="pa-vazio" role="status">Carregando pedido…</p>;
function Contadores({ view, dados, escolher }: { view: Grupo; dados: Resumo | null; escolher: (g: Grupo) => void }) {
  return <div className="pa-totais" role="group" aria-label="Resumo de pedidos">
    {(Object.keys(grupos) as Grupo[]).map(k => {
      const n = dados?.totais[k];
      return <button key={k} data-cor={n ? k : ""} aria-pressed={k === view} onClick={() => escolher(k)}>
        <strong>{n != null ? numero(n) : "–"}</strong>
        <span>{k === "todos" && <Icone nome="pedidos" tamanho={16} />}{grupos[k]}{k === "compras" && <Icone nome="direita" tamanho={13} />}</span>
      </button>;
    })}
  </div>;
}

function Lista({ regiao, dados, paginar, pagina }: {
  regiao: Regiao; dados: Resumo; paginar: (n: number) => void; pagina: number;
}) {
  const paginas = Math.ceil(dados.total / tamanhoPagina);
  return <>
    <div className="pa-lista">
      {dados.pedidos.map(p => {
        const horario = dataHora(p.dataPedido);
        return <LinkPedido key={p.id} id={p.id} regiao={regiao} className="pa-linha pa-linha-pedido">
          <span className="pa-pedido-nome">{p.nome?.trim() || "Sem nome"}</span>
          <span className="pa-pedido-email">{p.email || "Sem e-mail"}</span>
          {p.dataPedido !== undefined && <span className="pa-pedido-hora" title="Horário do pedido em Brasília">
            <Icone nome="relogio" tamanho={14} />
            {p.dataPedido && horario ? <time dateTime={p.dataPedido}>{horario}</time> : "Sem horário"}
          </span>}
          {p.valorCentavos !== undefined && <span className="pa-pedido-valor">
            {p.valorCentavos === null ? "Sem valor" : dinheiro(p.valorCentavos, regiao)}
          </span>}
          <span className="pa-selo" data-selo={p.selo}>{rotulos[p.selo]}</span>
        </LinkPedido>;
      })}
    </div>
    {paginas > 1 && <nav className="pa-paginacao" aria-label="Paginação">
      <button className="pa-btn" disabled={pagina <= 1} onClick={() => paginar(pagina - 1)}>Anterior</button>
      <span>{pagina} de {paginas}</span>
      <button className="pa-btn" disabled={pagina >= paginas} onClick={() => paginar(pagina + 1)}>Próxima</button>
    </nav>}
  </>;
}

function Fila({ regiao }: { regiao: Regiao }) {
  const { data: session, status } = useSession();
  const role = (session?.user as { role?: string })?.role;
  const admin = role === "ADMIN";
  const sp = useSearchParams();
  const [f, definir] = useState(() => filtrosDe(sp));
  const [texto, digitar] = useState(f.q);
  const [secao, selecionar] = useState<Secao>("pedidos");
  const [janela, mostrar] = useState<"periodo" | "filtros" | null>(null);
  const { aberto, revisao: revisaoPedido } = useConsultaPedido();
  const [dados, resultado] = useState<Resumo | null>(null);
  const resumo = dados && admin ? escolherFila(dados, f) : dados;
  const [ocupado, carregar] = useState(true);
  const [erro, avisar] = useState("");
  const [revisao, atualizar] = useState(0);
  const ultimaLeitura = useRef(0);
  const busca = f.q.trim();
  const query = parametros(f).toString();
  const consulta = f.page === 1 ? parametros({ ...f, view: "todos" }).toString() + "&filas=1" : query;
  const legenda = descrever(f);
  const ativo = admin && !!legenda;
  const hint = admin ? regiao === "es" ? "Nome, e-mail ou pedido" : "Nome, e-mail, telefone ou pedido"
    : regiao === "es" ? "E-mail ou pedido" : "Telefone ou e-mail";

  function mudar(ajustes: Partial<Filtros>) {
    definir(atual => ({ ...atual, page: 1, ...ajustes }));
    if (ajustes.q !== undefined) digitar(ajustes.q);
    mostrar(null);
  }

  useEffect(() => {
    if (!admin || texto === f.q) return;
    const timer = window.setTimeout(() => definir(atual => ({ ...atual, page: 1, q: texto })), 300);
    return () => window.clearTimeout(timer);
  }, [admin, texto, f.q]);

  useEffect(() => {
    if (status !== "authenticated" || aberto) return;
    const atual = new URL(window.location.href);
    atual.search = admin ? query : busca ? new URLSearchParams({ q: busca }).toString() : "";
    if (atual.href !== window.location.href) window.history.replaceState(null, "", atual);
  }, [status, admin, query, busca, aberto]);

  useEffect(() => {
    if (status !== "authenticated") return;
    if (!admin && !busca) { carregar(false); resultado(null); avisar(""); return; }
    const c = new AbortController();
    const caminho = admin ? `/api/painel/pedidos?regiao=${regiao}&${consulta}`
      : `/api${regiao === "es" ? "/es" : ""}/search?q=${encodeURIComponent(busca)}`;
    carregar(true);
    avisar("");
    fetch(caminho, { signal: c.signal, cache: "no-store" })
      .then(async r => {
        const dados = await r.json().catch(() => null);
        if (!r.ok || !dados) throw new Error(dados?.error || "Não foi possível consultar os pedidos.");
        if (c.signal.aborted) return;
        ultimaLeitura.current = Date.now();
        if (admin) {
          const ultima = Math.max(1, Math.ceil(dados.total / tamanhoPagina));
          if (f.page > ultima) { definir(v => ({ ...v, page: ultima })); return; }
          resultado(dados);
        } else {
          const lista = novoResumo();
          lista.pedidos = (dados as FontePedido[]).map(p => {
            const leitura = lerPedido(regiao, p);
            const selo = p.status === "pago" && (role === "PRODUTOR" || regiao === "br" && leitura.selo === "enviado") ? "pago" : leitura.selo;
            return { id: p.id, nome: p.nome, email: emailPedido(p), selo };
          });
          lista.total = lista.pedidos.length;
          resultado(lista);
        }
      })
      .catch(e => { if (!c.signal.aborted) { resultado(null); avisar(e.message || "Falha ao consultar."); } })
      .finally(() => { if (!c.signal.aborted) carregar(false); });
    return () => c.abort();
  }, [status, admin, role, regiao, consulta, busca, f.page, revisao, revisaoPedido]);

  useEffect(() => {
    if (!admin || aberto) return;
    function conferir() {
      if (!document.hidden && Date.now() - ultimaLeitura.current > 60000) atualizar(n => n + 1);
    }
    document.addEventListener("visibilitychange", conferir);
    return () => document.removeEventListener("visibilitychange", conferir);
  }, [admin, aberto]);

  function mostrarLista(filtro: Partial<Filtros>) {
    selecionar("pedidos");
    mudar({ ...filtro, view: "todos" });
    window.scrollTo(0, 0);
  }

  if (status !== "authenticated") return espera();
  return <>
    <Navegacao regiao={regiao} ativa="pedidos" />
    <main className="pa-main">
      <div className="pa-controles">
        <h1>{admin ? <label className="pa-secao">
          <select aria-label="Pedidos, entregas e rastreio" value={secao} onChange={e => {
            selecionar(e.target.value as Secao);
            mudar({ view: "todos" });
          }}>
            {Object.entries(secoes).map(([k, nome]) => <option key={k} value={k}>{nome}</option>)}
          </select>
          <Icone nome="baixo" tamanho={17} />
        </label> : "Pedidos"}</h1>
        <form role="search" className="pa-busca" onSubmit={e => {
          e.preventDefault();
          mudar({ q: texto.trim() });
          if (texto.trim() === f.q) atualizar(n => n + 1);
        }}>
          <Icone nome="lupa" />
          <input type="search" placeholder={hint} aria-label={hint} autoComplete="off" maxLength={200}
            value={texto} onChange={e => digitar(e.target.value)} enterKeyHint="search" />
          {texto && <button type="button" className="pa-icone" aria-label="Limpar busca" onClick={() => mudar({ q: "" })}><Icone nome="fechar" tamanho={17} /></button>}
          {!admin && <button className="pa-buscar" type="submit">Buscar</button>}
        </form>
        {admin && <>
          <button className="pa-btn pa-data" onClick={() => mostrar("periodo")}>
            <Icone nome="data" tamanho={16} />{periodos[f.periodo]}
          </button>
          <button className="pa-btn pa-filtrar" aria-label="Filtros" data-ativo={ativo} onClick={() => mostrar("filtros")}>
            <Icone nome="filtros" tamanho={20} />
          </button>
        </>}
      </div>

      {ativo && <div className="pa-titulo-linha">
        <button className="pa-chip" title="Remover filtros" onClick={() => mudar({ ...semRecorte, view: "todos" })}>{legenda}<Icone nome="fechar" tamanho={15} /></button>
      </div>}
      {admin && f.periodo === "intervalo" && <button className="pa-intervalo" onClick={() => mostrar("filtros")}>
        {[f.desde, f.ate].map(x => x ? x.slice(0, 10).split("-").reverse().join("/") + " " + x.slice(11) : "…").join(" até ")}
      </button>}

      {admin && secao === "pedidos" && <Contadores view={f.view} dados={resumo} escolher={view => mudar({ view })} />}
      {erro ? <div role="alert" className="pa-vazio">{erro}
        <button className="pa-btn" onClick={() => atualizar(n => n + 1)}>Tentar novamente</button>
      </div> : !resumo ? <p className="pa-vazio" role="status">{ocupado ? "Consultando pedidos…" : "Busque um pedido para ver os detalhes."}</p> :
        <div className="pa-bloco pa-resultados" aria-busy={ocupado}>
          {admin && secao !== "pedidos" ? <Relatorios secao={secao} resumo={resumo} regiao={regiao} ver={mostrarLista} /> :
           admin && f.view === "compras" ? <Compras resumo={resumo} regiao={regiao} ver={mostrarLista} /> :
           resumo.total > 0 ? <Lista dados={resumo} regiao={regiao} pagina={admin ? f.page : 1}
             paginar={page => { mudar({ page }); window.scrollTo(0, 0); }} /> :
           <div className="pa-vazio" role="status">
             {busca ? "Nenhum pedido encontrado." : "Nenhum pedido nesse filtro."}
             {admin && f.periodo !== "geral" && <button className="pa-btn" onClick={() => mudar({ periodo: "geral", desde: "", ate: "" })}>
               {busca ? "Buscar em todo o período" : "Ver todo o período"}
             </button>}
           </div>}
        </div>}
    </main>
    {admin && janela && <FiltrosPedidos regiao={regiao} tipo={janela} filtros={f} aplicar={mudar} fechar={() => mostrar(null)} />}
  </>;
}

export default function Pedidos({ regiao }: { regiao: Regiao }) {
  return <Suspense fallback={espera()}><Fila regiao={regiao} /></Suspense>;
}
