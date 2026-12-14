"use client";
import { useEffect, useState } from "react";
import { produtos, type Regiao } from "@/lib/painel/pedidos";
import { cidades, hoje, intervalo, periodos, type Periodo } from "@/lib/painel/periodo";
import { etapas, opcoesProdutos, situacoes, type Filtros } from "@/lib/painel/resumo";
import Icone from "./Icone";
import Janela from "./Janela";

const nomes: Record<string, string> = {
  "canal:quiz": "Quiz", "canal:app": "App", "canal:premium": "abcPremium",
};
const opcoes = { ...periodos, geral: "Todo o período", intervalo: "Escolher datas" };
export const semRecorte = { plano: "", produto: "", situacao: "", oferta: "" } as const;

export function descrever(f: Filtros) {
  return [nomes[f.plano] || f.plano, f.produto && produtos[f.produto], etapas[f.oferta],
    f.situacao === "rastreadas" ? "Rastreadas" : f.situacao && situacoes[f.situacao]].filter(Boolean).join(" · ");
}

function hora(valor: string, fim: boolean) {
  return valor.length === 10 ? valor + (fim ? "T23:59" : "T00:00") : valor;
}

export default function FiltrosPedidos({ tipo, regiao, filtros, aplicar, fechar }: {
  tipo: "periodo" | "filtros"; regiao: Regiao; filtros: Filtros;
  aplicar: (f: Partial<Filtros>) => void; fechar: () => void;
}) {
  const [f, set] = useState(filtros);
  const [datas, escolherDatas] = useState(false);
  const [planos, setPlanos] = useState<string[]>([]);
  const [erro, avisar] = useState("");
  const [falha, setFalha] = useState(false);
  const soData = tipo === "periodo";
  const titulo = soData ? datas ? "Escolher datas" : "Período" : "Filtros";

  useEffect(() => {
    if (soData) return;
    const c = new AbortController();
    fetch(regiao === "es" ? "/api/es/planos" : "/api/planos", { signal: c.signal })
      .then(async r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(setPlanos).catch(() => { if (!c.signal.aborted) setFalha(true); });
    return () => c.abort();
  }, [regiao, soData]);

  function periodo(p: Periodo) {
    const inicio = p === "intervalo" ? f.desde || hoje(regiao) + "T00:00" : "";
    const fim = p === "intervalo" ? f.ate || hoje(regiao) + "T23:59" : "";
    const mudanca = { periodo: p, desde: inicio, ate: fim };
    if (soData && p !== "intervalo") return aplicar(mudanca);
    set({ ...f, ...mudanca });
    escolherDatas(p === "intervalo");
    avisar("");
  }

  const lista = (Object.keys(opcoes) as Periodo[]);
  return <Janela titulo={titulo} fechar={fechar}>
    <div className="pa-cabecalho">
      <h2>{titulo}</h2>
      <button className="pa-icone" aria-label="Fechar" onClick={fechar}><Icone nome="fechar" /></button>
    </div>
    <form className="pa-form" onSubmit={e => {
      e.preventDefault();
      try { intervalo(regiao, f.periodo, f.desde, f.ate); }
      catch (erro) { return avisar((erro as Error).message); }
      aplicar({ ...f, page: 1, view: soData ? f.view : "todos" });
    }}>
      {soData && !datas && <div className="pa-opcoes">
        {lista.map(p => <button key={p} type="button" aria-pressed={p === f.periodo} onClick={() => periodo(p)}>
          {opcoes[p]}{p === "intervalo" ? <Icone nome="direita" /> : p === f.periodo && <Icone nome="ok" />}
        </button>)}
      </div>}
      {!soData && <label>Período
        <select value={f.periodo} onChange={e => periodo(e.target.value as Periodo)}>
          {lista.map(k => <option key={k} value={k}>{opcoes[k]}</option>)}
        </select>
      </label>}
      {(datas || !soData && f.periodo === "intervalo") && <>
        <label>De<input type="datetime-local" value={hora(f.desde, false)} onChange={e => set({ ...f, desde: e.target.value })} /></label>
        <label>Até<input type="datetime-local" value={hora(f.ate, true)} onChange={e => set({ ...f, ate: e.target.value })} /></label>
      </>}
      <p className="pa-aux">Horário de {cidades[regiao]}</p>
      {!soData && <>
        <label>{regiao === "es" ? "Plano ou canal" : "Plano"}
          <select value={f.plano} onChange={e => set({ ...f, plano: e.target.value })}>
            <option value="">Todos</option>
            {planos.map(p => <option key={p} value={p}>{nomes[p] || p}</option>)}
          </select>
        </label>
        {falha && <p role="alert">Não foi possível carregar os planos.</p>}
        <label>Produto
          <select value={f.produto} onChange={e => set({ ...f, produto: e.target.value as Filtros["produto"] })}>
            <option value="">Todos</option>
            {opcoesProdutos(regiao).map(k => <option key={k} value={k}>{produtos[k]}</option>)}
          </select>
        </label>
        <label>Etapa da venda
          <select value={f.oferta} onChange={e => set({ ...f, oferta: e.target.value })}>
            <option value="">Todas</option>
            {Object.entries(etapas).filter(([k]) => regiao === "es" ? k !== "video" : k === "front" || k === "video")
              .map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Situação do produto
          <select value={f.situacao} onChange={e => set({ ...f, situacao: e.target.value as Filtros["situacao"] })}>
            <option value="">Todas</option>
            {Object.entries({ ...situacoes, rastreadas: "Rastreadas" })
              .filter(([k]) => k !== "confirmacao" || regiao === "es")
              .map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </>}
      {erro && <p role="alert">{erro}</p>}
      {(!soData || datas) && <div className="pa-botoes">
        <button className="pa-btn" type="button" onClick={() => soData ? escolherDatas(false) :
          aplicar({ ...semRecorte, view: "todos", periodo: "hoje", desde: "", ate: "", q: "" })}>
          {soData ? "Voltar" : "Limpar"}
        </button>
        <button className="pa-btn pa-primario" type="submit">Aplicar</button>
      </div>}
    </form>
  </Janela>;
}
