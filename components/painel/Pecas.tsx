"use client";
import { useState } from "react";

/* As peças do desenho do painel, usadas pelas telas de Brasil, LATAM e App.
   Só desenham: quem busca os dados e decide o que cada clique abre é a tela. */

export const num = (v: number) => v.toLocaleString("pt-BR");

export function Titulo({ sobre, children }: { sobre: string; children: React.ReactNode }) {
  return <div className="topo"><small>{sobre}</small><h1 className="t-g">{children}</h1></div>;
}

export type Tom = "ok" | "sol" | "ruim" | "cinza" | "forte";
/* o tom do selo do vídeo, pela chave do estado (lib/video-estado) */
export const TOM_VIDEO: Record<string, Tom> = { entregue: "ok", pendente_envio: "sol", erro: "ruim", renderizando: "forte" };

export function Pil({ tom = "cinza", children }: { tom?: Tom; children: React.ReactNode }) {
  return <span className={`pil ${tom}`}>{children}</span>;
}

/* O cartão verde do Resumo: o número grande é sempre uma contagem; a receita, quando tem, vai na nota miúda. */
export function Caixa({ rotulo, valor, nota, itens }: {
  rotulo: string; valor: React.ReactNode; nota?: React.ReactNode;
  itens: { rotulo: string; valor: React.ReactNode; onClick?: () => void }[];
}) {
  return (
    <div className="caixa">
      <small>{rotulo}</small>
      <strong className="num">{valor}</strong>
      {nota && <p>{nota}</p>}
      <ul>
        {itens.map((i) => (
          <li key={i.rotulo}>
            <button type="button" disabled={!i.onClick} onClick={i.onClick}><span>{i.rotulo}</span><b className="num">{i.valor}</b></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* "Precisa de atenção": uma linha por pendência; o clique abre a lista com a mesma regra que contou o número. */
export function Atencao({ itens, children }: { itens: { chave: string; texto: string; erro?: boolean; onClick: () => void }[]; children?: React.ReactNode }) {
  return (
    <div className="sec">
      <h2>Precisa de atenção</h2>
      {itens.length === 0
        ? <div className="aviso bom" style={{ marginTop: 0 }}>✓ Tudo entregue e rastreado.</div>
        : (
          <div className="grupo">
            {itens.map((a) => (
              <button key={a.chave} type="button" className="linha" onClick={a.onClick}>
                <span className={`ic ${a.erro ? "ruim" : "sol"}`}>{a.erro ? "✕" : "!"}</span>
                <span className="tx quebra"><b>{a.texto}</b></span>
                <span className="seta">›</span>
              </button>
            ))}
          </div>
        )}
      {children}
    </div>
  );
}

/* Um produto das Entregas: barra de três cores (entregue · pendente · erro) com o total de quem comprou. */
export type Corte = "todos" | "ok" | "pend" | "erro" | "rastreio";
export function BarraEntrega({ nome, nota, total, ok, pend, erro, semRastreio = 0, ver }: {
  nome: string; nota?: string; total: number; ok: number; pend: number; erro: number; semRastreio?: number; ver: (corte: Corte) => void;
}) {
  const leg = (cor: string, rotulo: string, n: number, corte: Corte) => (
    <button type="button" onClick={() => ver(corte)}>
      <span><i className={cor} />{rotulo}</span>
      <b className={`num${n ? (corte === "erro" ? " ruim" : "") : " zero"}`}>{num(n)}</b>
    </button>
  );
  return (
    <div className="duo">
      <button type="button" className="tot" onClick={() => ver("todos")}>
        <span>{nome}</span>{nota && <em>{nota}</em>}<b className="num">{num(total)}</b><i>›</i>
      </button>
      <div className="barra2">
        {ok > 0 && <div className="c-ok" style={{ flex: ok }} />}
        {pend > 0 && <div className="c-pend" style={{ flex: pend }} />}
        {erro > 0 && <div className="c-erro" style={{ flex: erro }} />}
      </div>
      <div className="legs tres">
        {leg("c-ok", "Entregue", ok, "ok")}{leg("c-pend", "Pendente", pend, "pend")}{leg("c-erro", "Erro", erro, "erro")}
      </div>
      {semRastreio > 0 && (
        <div className="rodape"><button type="button" onClick={() => ver("rastreio")}><Pil>{num(semRastreio)} sem rastreio ›</Pil></button></div>
      )}
    </div>
  );
}

/* Barra de duas cores com a legenda embaixo (o funil do quiz, a recuperação). */
export type Parte = { cor: string; rotulo: string; valor: number; sub?: string; ruim?: boolean; onClick?: () => void };
export function BarraDupla({ titulo, total, a, b, verTotal }: { titulo: string; total?: number; a: Parte; b: Parte; verTotal?: () => void }) {
  const leg = (p: Parte) => (
    <button type="button" disabled={!p.onClick} onClick={p.onClick}>
      <span><i className={p.cor} />{p.rotulo}</span>
      <b className={`num${p.ruim && p.valor ? " ruim" : ""}`}>{num(p.valor)}</b>
      {p.sub && <em>{p.sub}</em>}
    </button>
  );
  const cabeca = <><span>{titulo}</span>{total != null && <b className="num">{num(total)}</b>}{verTotal && <i>›</i>}</>;
  return (
    <div className="duo">
      {verTotal ? <button type="button" className="tot" onClick={verTotal}>{cabeca}</button> : <div className="tot">{cabeca}</div>}
      <div className="barra2">
        {a.valor > 0 && <div className={a.cor} style={{ flex: a.valor }} />}
        {b.valor > 0 && <div className={b.cor} style={{ flex: b.valor }} />}
      </div>
      <div className="legs dois">{leg(a)}{leg(b)}</div>
    </div>
  );
}

/* A linha dos filtros finos: o chip das datas na frente, os outros chips (planos, canais) depois.
   As datas são um filtro das listas — o Resumo é sempre o total. */
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export function FiltrosFinos({ dia, de, ate, comHora, onDia, onDe, onAte, onLimpar, children }: {
  dia: string; de: string; ate: string; comHora?: boolean;
  onDia: (v: string) => void; onDe: (v: string) => void; onAte: (v: string) => void; onLimpar: () => void;
  children?: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const tem = !!(dia || de || ate);
  const rotulo = dia ? dm(dia) : de && ate ? `${dm(de)} a ${dm(ate)}` : de ? `desde ${dm(de)}` : ate ? `até ${dm(ate)}` : "Escolher datas";
  const tipo = comHora ? "datetime-local" : "date";
  return (
    <>
      <div className="rolar" style={{ paddingTop: 8 }}>
        <button type="button" className={`chip fino${tem || aberto ? " sel" : ""}`} onClick={() => setAberto(!aberto)}>📅 {rotulo}</button>
        {children}
      </div>
      {aberto && (
        <>
          <div className="grupo datas" style={{ marginTop: 10 }}>
            <label className="kv"><span>Dia exato</span><input type="date" value={dia} onChange={(e) => onDia(e.target.value)} /></label>
            <label className="kv"><span>De</span><input type={tipo} value={de} onChange={(e) => onDe(e.target.value)} /></label>
            <label className="kv"><span>Até</span><input type={tipo} value={ate} onChange={(e) => onAte(e.target.value)} /></label>
          </div>
          {tem && <button type="button" className="btn liso" style={{ marginTop: 2 }} onClick={() => { onLimpar(); setAberto(false); }}>Limpar datas</button>}
        </>
      )}
    </>
  );
}

export function Paginacao({ pagina, total, ir }: { pagina: number; total: number; ir: (p: number) => void }) {
  if (total <= 1) return null;
  return (
    <div className="pag">
      <button type="button" disabled={pagina <= 1} onClick={() => ir(pagina - 1)}>← Anterior</button>
      <span className="num">{pagina} / {total}</span>
      <button type="button" disabled={pagina >= total} onClick={() => ir(pagina + 1)}>Próxima →</button>
    </div>
  );
}
