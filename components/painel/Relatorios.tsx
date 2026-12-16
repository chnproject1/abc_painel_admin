"use client";
import { useState } from "react";
import { produtos, type Produto, type Regiao } from "@/lib/painel/pedidos";
import { etapas, opcoesProdutos, situacoes, type Filtros, type Resumo } from "@/lib/painel/resumo";
import Icone, { type NomeIcone } from "./Icone";

export const secoes = { pedidos: "Pedidos", entregas: "Entregas", rastreio: "Rastreio" };
export type Secao = keyof typeof secoes;
export const simbolos: Record<Produto, NomeIcone> = {
  musica: "musica", estilo: "onda", pagina: "pagina", extras: "musica", video: "video", video_bump: "video", livro: "livro",
};
export const numero = (n: number) => n.toLocaleString("pt-BR");
export const dinheiro = (n: number, regiao: Regiao) => (n / 100).toLocaleString("pt-BR", {
  style: "currency", currency: regiao === "es" ? "USD" : "BRL",
});

type Props = { resumo: Resumo; regiao: Regiao; ver: (filtro: Partial<Filtros>) => void };

export function Compras({ resumo, regiao, ver }: Props) {
  const n = resumo.totais.compras;
  return <section className="pa-bloco">
    <div className="pa-titulo-linha">
      <h2>Compras por produto</h2>
      <span>{numero(n)} {n === 1 ? "compra" : "compras"} em {numero(resumo.total)} {resumo.total === 1 ? "pedido" : "pedidos"}</span>
    </div>
    {n ? <div className="pa-lista">
      {opcoesProdutos(regiao).filter(p => resumo.porProduto[p]?.compras).map(p =>
        <button className="pa-linha pa-compra" key={p} onClick={() => ver({ produto: p })}>
          <Icone nome={simbolos[p]} /><span>{produtos[p]}</span>
          <strong>{numero(resumo.porProduto[p]!.compras)}</strong><Icone nome="direita" tamanho={16} />
        </button>)}
    </div> : <p className="pa-vazio">Nenhuma compra nesse período.</p>}
  </section>;
}

export default function Relatorios({ secao, resumo, regiao, ver }: Props & { secao: Secao }) {
  if (secao === "rastreio") {
    const linhas = Object.entries(resumo.porOferta);
    const total = linhas.reduce((t, [, v]) => t + v.receita, 0);
    return <div className="pa-bloco">
      <div className="pa-titulo-linha"><h2>Vendas por oferta</h2><b>{dinheiro(total, regiao)}</b></div>
      <div className="pa-relatorios">
        {linhas.map(([oferta, l]) => <section key={oferta} className="pa-cartao">
          <div className="pa-titulo-linha"><h3>{etapas[oferta] || oferta}</h3><b>{dinheiro(l.receita, regiao)}</b></div>
          <div className="pa-medidas">
            <button onClick={() => ver({ oferta, situacao: "compras" })}><b>{numero(l.vendas)}</b>Vendas</button>
            <button disabled={!l.rastreadas} onClick={() => ver({ oferta, situacao: "rastreadas" })}><b>{numero(l.rastreadas)}</b>Rastreadas</button>
            <button disabled={!l.rastreio} onClick={() => ver({ oferta, situacao: "rastreio" })}><b>{numero(l.rastreio)}</b>Sem rastreio</button>
          </div>
        </section>)}
        {!linhas.length && <p className="pa-vazio">Nenhuma venda nesse período.</p>}
      </div>
      <p className="pa-aux">O rastreio indica o registro da venda na UTMify. Itens incluídos na mesma cobrança compartilham o registro. Compras pelo app sem rastreio de anúncios ficam fora das pendências.</p>
    </div>;
  }
  return <div className="pa-bloco">
    <div className="pa-titulo-linha"><h2>Entregas por produto</h2></div>
    {resumo.anteriores.pendentes > 0 && <p className="pa-aux">As pendências incluem entregas de dias anteriores.</p>}
    <div className="pa-relatorios">
      {opcoesProdutos(regiao).map(produto => {
        const l = resumo.porProduto[produto];
        if (!l) return null;
        return <section key={produto} className="pa-cartao">
          <h3><Icone nome={simbolos[produto]} />{produtos[produto]}</h3>
          <div className="pa-medidas">
            {(Object.keys(situacoes) as (keyof typeof situacoes)[]).map(k => {
              if ((k === "confirmacao" || k === "fotos") && !l[k]) return null;
              return <button key={k} disabled={!l[k]} onClick={() => ver({ produto, situacao: k })}>
                <b data-cor={k}>{numero(l[k])}</b>{situacoes[k]}
              </button>;
            })}
          </div>
        </section>;
      })}
      {!resumo.totais.compras && !resumo.anteriores.pendentes && <p className="pa-vazio">Nenhuma entrega nesse período.</p>}
    </div>
    {regiao === "es" && <div><BotaoReprocessarLimite /></div>}
  </div>;
}

/* Quem esgotou as tentativas do reprocessamento automático (ex.: Suno sem crédito).
   Depois de resolver a causa: conta, pergunta e libera — zera as tentativas e já roda
   a rodada (POST /api/es/reprocessar?liberar=1). */
function BotaoReprocessarLimite() {
  const [rodando, setRodando] = useState(false);
  async function liberar() {
    setRodando(true);
    try {
      const c = await fetch("/api/es/reprocessar?liberar=1&simular=1", { method: "POST" }).then(r => r.json());
      const n = c.no_limite || {};
      const total = (n.musica || 0) + (n.envio || 0) + (n.video || 0) + (n.estilo || 0);
      if (!c.success) { alert(c.error || "Não deu pra contar."); return; }
      if (!total) { alert("Nenhum pedido no limite."); return; }
      if (!confirm(`${n.musica} música(s), ${n.envio} envio(s), ${n.video} vídeo(s) e ${n.estilo} estilo(s) no limite.\n\nJá resolveu a causa (ex.: crédito da Suno)? Liberar e reprocessar agora?`)) return;
      const r = await fetch("/api/es/reprocessar?liberar=1", { method: "POST" }).then(r => r.json());
      if (!r.success) { alert(r.error || "Não deu pra reprocessar."); return; }
      const disparados = ["musica", "smtp", "video", "estilo", "cartoon"].reduce((t, k) => t + (r[k]?.length || 0), 0);
      const lib = Object.values(r.liberados || {}).reduce((t: number, v: any) => t + v, 0);
      alert(`${lib} liberado(s) · ${disparados} disparado(s) agora.\nO resto sai nas próximas rodadas automáticas (a cada 10 min; envio e estilo esperam 30 min).`);
    } catch {
      alert("Não deu pra falar com o painel. Tente de novo.");
    } finally {
      setRodando(false);
    }
  }
  return (
    <button type="button" onClick={liberar} disabled={rodando}
      className="text-sm px-2.5 py-1 rounded-full border bg-white border-gray-300 text-gray-700 hover:bg-gray-100 disabled:opacity-50">
      {rodando ? "Reprocessando…" : "↻ Reprocessar os que estão no limite"}
    </button>
  );
}
