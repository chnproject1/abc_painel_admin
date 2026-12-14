"use client";
import Link from "next/link";
import { useState } from "react";
import { paginaDoCliente, type DadosApp } from "@/components/PainelApp";
import Icone from "./Icone";
import { LinkPedido } from "./ConsultaPedido";

type Grupo = "ativas" | "teste" | "semConta";

export default function Contas({ dados }: { dados: DadosApp }) {
  const [busca, buscar] = useState("");
  const [filtro, filtrar] = useState<Grupo | "">("");
  const [limite, limitar] = useState(50);
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const corresponde = (c: { nome?: string | null; email: string }) =>
    !termo || [c.nome || "", c.email].some(s => s.toLocaleLowerCase("pt-BR").includes(termo));
  const contas = dados.clientes.filter(corresponde);
  const ativas = contas.filter(c => c.premium === "ativo" && !c.teste);
  const teste = contas.filter(c => c.teste);
  const semConta = dados.quiz_v3.filter(c => c.pago && c.conta === "nao" && corresponde(c));
  const grupos = {
    ativas: { titulo: "Ativos", n: ativas.length, cor: "enviados" },
    teste: { titulo: "Em teste", n: dados.sem_registro ? null : teste.length, cor: "rastreio" },
    semConta: { titulo: "Sem conta", n: semConta.length, cor: "pendentes" },
  };
  const lista = filtro === "semConta" ? semConta.map(c => ({
    id: c.pedido_id, nome: c.nome, email: c.email,
    selo: "Sem conta", tom: "pendente",
  })) : (filtro === "ativas" ? ativas : filtro === "teste" ? teste : contas).map(c => ({
    id: c.email, nome: c.nome, email: c.email,
    selo: c.teste ? "Teste grátis" : c.premium === "ativo" ? "Ativo" : c.premium === "vencido" ? "Vencido" :
      c.premium === "cancelado" ? "Cancelado" : !c.senha ? "Sem senha" : "Sem plano",
    tom: c.teste ? "pago" : c.premium === "ativo" ? "enviado" : c.premium === "vencido" ? "pendente" : "",
  }));

  return <div className="pa-bloco">
    <label className="pa-busca">
      <Icone nome="lupa" />
      <input type="search" aria-label="Buscar contas" placeholder="Nome ou e-mail" value={busca}
        onChange={e => { buscar(e.target.value); limitar(50); }} />
    </label>
    <div role="group" aria-label="Situação no aplicativo" className="pa-rapidos">
      {(Object.keys(grupos) as Grupo[]).map(k =>
        <button key={k} aria-pressed={filtro === k} data-cor={grupos[k].cor} disabled={grupos[k].n === null}
          onClick={() => { filtrar(filtro === k ? "" : k); limitar(50); }}>
          <strong>{grupos[k].n ?? "–"}</strong>{grupos[k].titulo}
        </button>)}
    </div>
    <div className="pa-titulo-linha">
      <h2>{filtro === "semConta" ? "Compras V3 sem conta" : "Contas do aplicativo"}</h2>
      {filtro && <button className="pa-link" onClick={() => { filtrar(""); limitar(50); }}>Ver todas</button>}
    </div>
    <p className="pa-aux">
      {dados.mais_clientes ? `Ativos e testes nas ${dados.clientes.length} contas mais recentes. ` : "Ativos e testes de agora. "}
      Sem conta considera as compras do Quiz V3 no período{dados.mais_v3 && ` entre os ${dados.quiz_v3.length} registros mais recentes`}.
    </p>
    {lista.length ? <div className="pa-lista">
      {lista.slice(0, limite).map(c => {
        const linha = <>
          <span>{c.nome || c.email}{c.nome && <small>{c.email}</small>}</span>
          <span className="pa-selo" data-selo={c.tom}>{c.selo}</span>
        </>;
        const classe = "pa-linha pa-resumo-conta";
        if (filtro !== "semConta") return <Link key={c.email} href={paginaDoCliente(c.email)} className={classe}>{linha}</Link>;
        return c.id ? <LinkPedido key={c.id} regiao="es" id={c.id} className={classe}>{linha}</LinkPedido>
          : <div key={c.email} className={classe}>{linha}</div>;
      })}
    </div> : <p className="pa-vazio">Nenhum resultado para este filtro.</p>}
    {lista.length > limite && <button className="pa-btn" onClick={() => limitar(n => n + 50)}>Mostrar mais</button>}
  </div>;
}
