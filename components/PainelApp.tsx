"use client";
import { useState } from "react";
import Link from "next/link";
import { LinkPedido } from "./painel/ConsultaPedido";

/* O painel do APP (/dashboard/app): só o desenho. Quem busca os dados é a página
   (app/dashboard/app/page.tsx → /api/es/app). Mesmo visual do painel ES.
   As peças exportadas (Card, Selo, Linha…) também desenham a página do cliente. */

export type LinhaApp = { quando: string; email: string; nome?: string | null; tipo: string; valor: number; detalhe: string | null; pedido_id: string | null };
export type ContaApp = {
  email: string; nome: string | null;   // nome = o do cartão; sem ele, a tela mostra o e-mail
  criado_em: string; senha: boolean;
  teste?: boolean; premium: "ativo" | "vencido" | "cancelado" | null; premium_ate: string | null;
  plano?: string | null;                // semanal | mensal | trimestral
};
export type ClienteApp = ContaApp & { cancoes: number; cancoes_mes: number | null; extras: { video: number; estilo: number; libro: number }; gasto: number };
/* a página do cliente, com todos os pedidos dele */
export const paginaDoCliente = (email: string) => `/dashboard/app/cliente/${encodeURIComponent(email)}`;
/* quem completou o quiz V3: comprou ou não, se a canção do quiz ficou pronta e, de quem comprou, a situação da conta no app */
export type QuizV3 = LinhaApp & { pago: boolean; musica: boolean; entregue: boolean; conta: "sim" | "sem_senha" | "nao" | null };
const FILTROS_V3 = {
  todas:     (c: QuizV3) => true,
  pendentes: (c: QuizV3) => !c.pago,
  compras:   (c: QuizV3) => c.pago,
  com_conta: (c: QuizV3) => c.conta === "sim",
  sem_conta: (c: QuizV3) => c.pago && c.conta !== "sim",
};
const CONTA_V3 = {
  sim:       { rotulo: "👤 com conta",        cor: "bg-green-50 text-green-800" },
  sem_senha: { rotulo: "conta sem senha",     cor: "bg-yellow-50 text-yellow-800" },
  nao:       { rotulo: "✕ sem conta no app",  cor: "bg-red-50 text-red-700" },
};
/* um produto pedido pelo app: a canção (paga ou do Premium, é uma categoria só), o vídeo, o outro ritmo, o livro */
type Produto = { pedidos: number; pagos: number; receita: number; premium: number; entregues: number; pendentes: number };
export type DadosApp = {
  numeros: {
    contas: number; com_senha: number; premium_ativos: number; premium_vencidos: number;
    planos: { semanal: number; mensal: number; trimestral: number };   // os assinantes ativos, por plano
    assinaram: number; renovaram: number; cancelaram: number; receita_assinatura: number;
    produtos: { cancion: Produto; video: Produto; estilo: Produto; libro: Produto }; receita_total: number;
    v3: { quiz: number; pendentes: number; compras: number; receita: number; sem_conta: number };   // o quiz V3 (a receita fica fora da receita do app)
  };
  clientes: ClienteApp[]; movimento: LinhaApp[]; quiz_v3: QuizV3[]; sem_registro: boolean; mais_clientes: boolean; mais_v3?: boolean;
};

export const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const quando = (d: string) => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
export const dia = (d: string) => new Date(d).toLocaleDateString("pt-BR");

export const TIPO: Record<string, { rotulo: string; cor: string }> = {
  assinou:         { rotulo: "⭐ Assinou o Premium",   cor: "bg-avocado-100 text-avocado-700" },
  renovou:         { rotulo: "🔁 Renovou o Premium",   cor: "bg-avocado-100 text-avocado-700" },
  cancelou:        { rotulo: "✕ Cancelou o Premium",   cor: "bg-red-50 text-red-700" },
  /* paga ou incluída no Premium, é uma canção: a diferença aparece na coluna do valor */
  cancion_app:     { rotulo: "🎵 Canção",               cor: "bg-blue-50 text-blue-800" },
  cancion_premium: { rotulo: "🎵 Canção",               cor: "bg-blue-50 text-blue-800" },
  cancion_quiz:    { rotulo: "🧩 Canção pelo quiz",     cor: "bg-gray-100 text-gray-600" },
  video:           { rotulo: "🎬 Vídeo com a letra",    cor: "bg-gray-100 text-gray-700" },
  estilo:          { rotulo: "🎶 Outro ritmo",          cor: "bg-gray-100 text-gray-700" },
  libro:           { rotulo: "📖 Livro de recuerdos",   cor: "bg-gray-100 text-gray-700" },
  conta:           { rotulo: "👤 Criou a conta",        cor: "bg-gray-100 text-gray-500" },
};
/* o que saiu de graça por ser do abcPremium: a canção incluída e o extra sem cobrança */
const doPremium = (l: LinhaApp) => l.tipo === "cancion_premium" || (["video", "estilo", "libro"].includes(l.tipo) && !l.valor);
const FILTROS: { chave: string; rotulo: string; tipos: string[] }[] = [
  { chave: "tudo",     rotulo: "Tudo",            tipos: [] },
  { chave: "premium",  rotulo: "⭐ Assinatura",    tipos: ["assinou", "renovou", "cancelou"] },
  { chave: "cancion",  rotulo: "🎵 Canções",       tipos: ["cancion_app", "cancion_premium"] },
  { chave: "video",    rotulo: "🎬 Vídeos",        tipos: ["video"] },
  { chave: "estilo",   rotulo: "🎶 Outro ritmo",   tipos: ["estilo"] },
  { chave: "libro",    rotulo: "📖 Livros",        tipos: ["libro"] },
  { chave: "contas",   rotulo: "👤 Contas",        tipos: ["conta"] },
];
const PRODUTOS: { chave: "cancion" | "video" | "estilo" | "libro"; titulo: string; detalhe?: string }[] = [
  { chave: "cancion", titulo: "🎵 Canção", detalhe: "a canção principal, paga ou do Premium" },
  { chave: "video",   titulo: "🎬 Vídeo com a letra" },
  { chave: "estilo",  titulo: "🎶 Outro ritmo" },
  { chave: "libro",   titulo: "📖 Livro de recuerdos" },
];

export const COR = {
  total:   "bg-white border-gray-200 text-gray-800",
  verde:   "bg-green-50 border-green-200 text-green-800",
  amarelo: "bg-yellow-50 border-yellow-200 text-yellow-800",
  erro:    "bg-red-50 border-red-200 text-red-800",
  azul:    "bg-blue-50 border-blue-200 text-blue-800",
};
export function Card({ rotulo, valor, sub, cor = COR.total }: { rotulo: string; valor: string | number; sub?: string; cor?: string }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${cor}`}>
      <p className="text-[10px] font-medium uppercase tracking-wide opacity-70 leading-tight truncate">{rotulo}</p>
      <p className="text-xl font-bold tabular-nums leading-tight mt-0.5">{typeof valor === "number" ? valor.toLocaleString("pt-BR") : valor}</p>
      {sub && <p className="text-[11px] opacity-70 leading-tight mt-0.5 truncate">{sub}</p>}
    </div>
  );
}

export function Selo({ c }: { c: ContaApp }) {
  if (c.teste) return <span className="pa-selo" data-selo="pago">Teste grátis</span>;
  if (c.premium === "ativo") return <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-yellow-50 text-yellow-800 whitespace-nowrap">⭐ Premium{c.plano ? ` ${c.plano}` : ""}{c.premium_ate ? ` até ${dia(c.premium_ate)}` : ""}</span>;
  if (c.premium === "vencido") return <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-red-50 text-red-700 whitespace-nowrap">⚠ Renovação pendente{c.premium_ate ? ` desde ${dia(c.premium_ate)}` : ""}</span>;
  if (c.premium === "cancelado") return <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 whitespace-nowrap">Premium cancelado</span>;
  return null;
}

/* Uma linha do movimento. A linha inteira abre o pedido (quando tem); o nome abre a página do cliente. */
export function Linha({ l, comEmail }: { l: LinhaApp; comEmail?: boolean }) {
  const t = TIPO[l.tipo] ?? { rotulo: l.tipo, cor: "bg-gray-100 text-gray-600" };
  return (
    <div className={`pa-movimento relative flex items-center gap-3 px-4 py-2.5 ${l.pedido_id ? "hover:bg-gray-50" : ""}`}>
      {l.pedido_id && <LinkPedido regiao="es" id={l.pedido_id} aria-label="Abrir o pedido" className="absolute inset-0" />}
      <span className="w-[104px] shrink-0 text-xs text-gray-400 tabular-nums whitespace-nowrap">{quando(l.quando).replace(",", "")}</span>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-gray-800 truncate">
          <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded mr-2 ${t.cor}`}>{t.rotulo}</span>
          {comEmail && <Link href={paginaDoCliente(l.email)} title={l.email} className="relative z-10 hover:underline">{l.nome || l.email}</Link>}
        </p>
        {l.detalhe && <p className="text-xs text-gray-400 truncate mt-0.5">{l.detalhe}</p>}
      </div>
      {doPremium(l)
        ? <span className="shrink-0 text-[11px] font-medium px-1.5 py-0.5 rounded bg-yellow-50 text-yellow-800 whitespace-nowrap">⭐ Premium</span>
        : <span className={`shrink-0 text-sm tabular-nums ${l.valor ? "font-semibold text-gray-800" : "text-gray-300"}`}>{l.valor ? usd(l.valor) : "—"}</span>}
      <span className="w-4 shrink-0 text-gray-300">{l.pedido_id ? "›" : ""}</span>
    </div>
  );
}

export default function PainelApp({ dados, abaInicial = "clientes" }: { dados: DadosApp; abaInicial?: "clientes" | "movimento" }) {
  const n = dados.numeros;
  const [aba, setAba] = useState<"clientes" | "movimento" | "v3">(abaInicial);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("tudo");
  const [filtroV3, setFiltroV3] = useState<keyof typeof FILTROS_V3>("todas");
  const quizV3 = dados.quiz_v3.filter(FILTROS_V3[filtroV3]);
  const verV3 = (f: keyof typeof FILTROS_V3) => { setFiltroV3(f); setAba("v3"); };
  /* os cinco números do quiz V3: os cards do topo e os filtros da aba */
  const CARDS_V3: { chave: keyof typeof FILTROS_V3; rotulo: string; valor: number; sub?: string; cor: string }[] = [
    { chave: "todas",     rotulo: "Completaram o quiz", valor: n.v3.quiz,                      sub: "pediram a canção",         cor: COR.total },
    { chave: "pendentes", rotulo: "Não compraram",      valor: n.v3.pendentes,                 sub: "pendentes",                cor: n.v3.pendentes ? COR.amarelo : COR.total },
    { chave: "compras",   rotulo: "Compras",            valor: n.v3.compras,                   sub: usd(n.v3.receita),          cor: COR.azul },
    { chave: "com_conta", rotulo: "Com conta no app",   valor: n.v3.compras - n.v3.sem_conta,                                   cor: COR.verde },
    { chave: "sem_conta", rotulo: "Sem conta criada",   valor: n.v3.sem_conta,                 sub: "pagou e não entrou no app", cor: n.v3.sem_conta ? COR.erro : COR.total },
  ];
  const clientes = dados.clientes.filter((c) => (c.email + " " + (c.nome ?? "")).toLowerCase().includes(busca.trim().toLowerCase()));
  const tipos = FILTROS.find((f) => f.chave === filtro)?.tipos ?? [];
  const movimento = dados.movimento.filter((l) => !tipos.length || tipos.includes(l.tipo));
  const caixa = "bg-white rounded-xl border border-gray-200";
  const titulo = "text-xs font-semibold text-gray-500 uppercase tracking-wide";

  return (
    <div className="space-y-4">
      {dados.sem_registro && (
        <div className="rounded-xl border p-4 bg-yellow-50 border-yellow-200 text-sm text-yellow-900">
          ⚠ O registro do app ainda não existe no banco: rode o SQL <span className="font-mono text-xs">prisma/sql/2026-12-02-app-registro.sql</span>. Até lá, assinaturas e extras não aparecem aqui.
        </div>
      )}
      {n.premium_vencidos > 0 && (
        <div className="rounded-xl border p-4 bg-yellow-50 border-yellow-200 text-sm text-yellow-900">
          ⚠ {n.premium_vencidos} assinante(s) com a renovação pendente: o mês pago acabou e o pagamento do mês novo ainda não foi confirmado (em geral, cartão recusado — a Stripe segue tentando). Até passar, a pessoa fica sem o Premium no app.
        </div>
      )}

      {/* Quiz V3, a primeira seção: quem completou o quiz (comprou ou não) e, de quem comprou, quem criou a conta.
          Quem pagou e não criou a conta não aparece nos clientes. Cada card abre a aba já filtrada. */}
      <div className={`${caixa} p-4`}>
        <p className="text-sm font-semibold text-gray-700 mb-2 flex items-baseline gap-2">
          <span>🧩 Quiz V3 <span className="text-xs font-normal text-gray-400">no período · quem completou o quiz, comprou ou não</span></span>
          <button type="button" onClick={() => verV3("todas")} className="ml-auto text-xs font-normal text-gray-400 hover:text-gray-700">ver todos ›</button>
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {CARDS_V3.map((c) => (
            <button key={c.chave} type="button" onClick={() => verV3(c.chave)} className="text-left">
              <Card rotulo={c.rotulo} valor={c.valor} sub={c.sub} cor={c.cor} />
            </button>
          ))}
        </div>
      </div>

      {/* abcPremium */}
      <div className={`${caixa} p-4 space-y-4`}>
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-2">⭐ abcPremium <span className="text-xs font-normal text-gray-400">assinantes agora · o resto é do período</span></p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <Card rotulo="Assinantes ativos" valor={n.premium_ativos} cor={COR.amarelo} />
            <Card rotulo="Novos" valor={n.assinaram} cor={COR.verde} />
            <Card rotulo="Renovações" valor={n.renovaram} cor={COR.verde} />
            <Card rotulo="Cancelados" valor={n.cancelaram} cor={n.cancelaram ? COR.erro : COR.total} />
            <Card rotulo="Receita da assinatura" valor={usd(n.receita_assinatura)} />
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-2">Assinantes ativos por plano</p>
          <div className="grid grid-cols-3 lg:grid-cols-5 gap-3">
            <Card rotulo="Semanais" valor={n.planos.semanal} cor={COR.amarelo} />
            <Card rotulo="Mensais" valor={n.planos.mensal} cor={COR.amarelo} />
            <Card rotulo="Trimestrais" valor={n.planos.trimestral} cor={COR.amarelo} />
          </div>
        </div>
      </div>

      {/* Pedidos pelo app — uma linha de cards por produto, como as Entregas do painel ES */}
      <div className={`${caixa} p-4 space-y-4`}>
        <p className={titulo}>Pedidos pelo app <span className="font-normal normal-case tracking-normal text-gray-400">no período</span></p>
        {PRODUTOS.map((x) => {
          const p = n.produtos[x.chave];
          return (
            <div key={x.chave}>
              <p className="text-sm font-semibold text-gray-700 mb-2 flex items-baseline gap-2">
                <span>{x.titulo} {x.detalhe && <span className="text-xs font-normal text-gray-400">{x.detalhe}</span>}</span>
                <button type="button" onClick={() => { setFiltro(x.chave); setAba("movimento"); }} className="ml-auto text-xs font-normal text-gray-400 hover:text-gray-700">ver os pedidos ›</button>
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <Card rotulo="Pedidos" valor={p.pedidos} />
                <Card rotulo="Pagos" valor={p.pagos} sub={usd(p.receita)} cor={COR.azul} />
                <Card rotulo="⭐ Do Premium" valor={p.premium} sub="sem cobrança" />
                <Card rotulo="Entregues" valor={p.entregues} cor={COR.verde} />
                <Card rotulo="Pendentes" valor={p.pendentes} cor={p.pendentes ? COR.amarelo : COR.total} />
              </div>
            </div>
          );
        })}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-1">
          <Card rotulo="Contas no app" valor={n.contas} sub={`${n.com_senha} com senha criada`} />
          <Card rotulo="Receita do app no período" valor={usd(n.receita_total)} sub="assinatura + pedidos" cor={COR.verde} />
        </div>
      </div>

      {/* Clientes | Movimento | Quiz V3 */}
      <div className={`${caixa} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-2 px-4 pt-4 pb-3 border-b border-gray-100">
          {([["clientes", `Clientes (${n.contas})`], ["movimento", `Movimento (${dados.movimento.length})`], ["v3", `Quiz V3 (${n.v3.quiz})`]] as const).map(([k, r]) => (
            <button key={k} type="button" onClick={() => setAba(k)}
              className={`text-sm px-3 py-1.5 rounded-lg border transition-colors ${aba === k ? "bg-avocado-600 border-avocado-600 text-white font-medium" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
              {r}
            </button>
          ))}
        </div>

        {aba === "clientes" && (
          <div>
            <div className="px-4 py-3 border-b border-gray-100">
              <input type="search" aria-label="Buscar pelo nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome ou e-mail"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-avocado-500" />
            </div>
            {clientes.length === 0 && <p className="text-center text-gray-500 text-sm py-8">Nenhuma conta encontrada.</p>}
            <div className="divide-y divide-gray-100">
              {clientes.map((c) => {
                const extras = [c.extras.video && `🎬 ${c.extras.video}`, c.extras.estilo && `🎶 ${c.extras.estilo}`, c.extras.libro && `📖 ${c.extras.libro}`].filter(Boolean).join("  ");
                return (
                  <Link key={c.email} href={paginaDoCliente(c.email)} className="pa-app-conta px-4 py-3 hover:bg-gray-50 flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">{c.nome || c.email} <Selo c={c} /></p>
                      <p className="text-xs text-gray-500 mt-0.5 truncate">
                        {c.nome && <span>{c.email} · </span>}conta desde {dia(c.criado_em)}{!c.senha && " · ainda sem senha"}
                        {" · "}{c.cancoes} canção(ões){c.cancoes_mes != null && ` · ${c.cancoes_mes} de 15 no mês`}
                        {extras && <span> · {extras}</span>}
                      </p>
                    </div>
                    <span className={`shrink-0 text-sm tabular-nums ${c.gasto ? "font-semibold text-gray-800" : "text-gray-300"}`}>{c.gasto ? usd(c.gasto) : "—"}</span>
                    <span className="w-4 shrink-0 text-gray-300">›</span>
                  </Link>
                );
              })}
            </div>
            {dados.mais_clientes && <p className="px-4 py-3 text-xs text-gray-400 border-t border-gray-100">Mostrando as {dados.clientes.length} contas mais recentes.</p>}
          </div>
        )}

        {aba === "movimento" && (
          <div>
            <div className="flex flex-wrap gap-2 px-4 py-3 border-b border-gray-100">
              {FILTROS.map((f) => (
                <button key={f.chave} type="button" onClick={() => setFiltro(f.chave)}
                  className={`text-sm px-2.5 py-1 rounded-full border transition-colors ${filtro === f.chave ? "bg-gray-800 border-gray-800 text-white" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
                  {f.rotulo}
                </button>
              ))}
            </div>
            {movimento.length === 0
              ? <p className="text-center text-gray-500 text-sm py-8">Nada no período.</p>
              : <div className="divide-y divide-gray-100">{movimento.map((l, i) => <Linha key={i} l={l} comEmail />)}</div>}
          </div>
        )}

        {/* a linha inteira abre o pedido; o nome abre a página do cliente, quando ele tem conta */}
        {aba === "v3" && (
          <div>
            <div className="flex flex-wrap gap-2 px-4 py-3 border-b border-gray-100">
              {CARDS_V3.map((c) => (
                <button key={c.chave} type="button" onClick={() => setFiltroV3(c.chave)}
                  className={`text-sm px-2.5 py-1 rounded-full border transition-colors ${filtroV3 === c.chave ? "bg-gray-800 border-gray-800 text-white" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
                  {c.chave === "todas" ? "Todos" : c.rotulo} ({c.valor})
                </button>
              ))}
            </div>
            {quizV3.length === 0 && <p className="text-center text-gray-500 text-sm py-8">Ninguém no período.</p>}
            <div className="divide-y divide-gray-100">
              {quizV3.map((c) => {
                const selo = "text-[11px] font-medium px-1.5 py-0.5 rounded ml-2";
                return (
                  <div key={c.pedido_id} className="pa-movimento relative flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50">
                    {c.pedido_id && <LinkPedido regiao="es" id={c.pedido_id} aria-label="Abrir o pedido" className="absolute inset-0" />}
                    <span className="w-[104px] shrink-0 text-xs text-gray-400 tabular-nums whitespace-nowrap">{quando(c.quando).replace(",", "")}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-800 truncate">
                        {c.conta === "sim" || c.conta === "sem_senha"
                          ? <Link href={paginaDoCliente(c.email)} className="relative z-10 font-semibold hover:underline">{c.nome || c.email}</Link>
                          : <span className="font-semibold">{c.nome || c.email}</span>}
                        {c.conta
                          ? <span className={`${selo} ${CONTA_V3[c.conta].cor}`}>{CONTA_V3[c.conta].rotulo}</span>
                          : <span className={`${selo} bg-gray-100 text-gray-600`}>não comprou</span>}
                        {!c.pago && !c.musica && <span className={`${selo} bg-yellow-50 text-yellow-800`}>a canção não ficou pronta</span>}
                        {c.pago && !c.entregue && <span className={`${selo} bg-yellow-50 text-yellow-800`}>música não entregue</span>}
                      </p>
                      <p className="text-xs text-gray-400 truncate mt-0.5">{c.nome && `${c.email} · `}{c.detalhe}</p>
                    </div>
                    <span className={`shrink-0 text-sm tabular-nums ${c.pago ? "font-semibold text-gray-800" : "text-gray-300"}`}>{c.pago ? usd(c.valor) : "—"}</span>
                    <span className="w-4 shrink-0 text-gray-300">›</span>
                  </div>
                );
              })}
            </div>
            {n.v3.quiz > dados.quiz_v3.length && <p className="px-4 py-3 text-xs text-gray-400 border-t border-gray-100">Mostrando os {dados.quiz_v3.length} mais recentes.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
