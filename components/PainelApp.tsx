"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Titulo, Pil, Caixa, BarraDupla, num } from "@/components/painel/Pecas";

/* O painel do APP (/dashboard/app): só o desenho. Quem busca os dados é a página
   (app/dashboard/app/page.tsx → /api/es/app). Quatro abas: Resumo — sempre o total —,
   Quiz V3, Clientes e Movimento; as datas são um filtro das listas.
   As peças exportadas (Selo, Linha…) também desenham a página do cliente. */

export type LinhaApp = { quando: string; email: string; nome?: string | null; tipo: string; valor: number; detalhe: string | null; pedido_id: string | null };
export type ContaApp = {
  email: string; nome: string | null;   // nome = o do cartão; sem ele, a tela mostra o e-mail
  criado_em: string; senha: boolean;
  premium: "ativo" | "vencido" | "cancelado" | null; premium_ate: string | null;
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
type FiltroV3 = keyof typeof FILTROS_V3;
const CONTA_V3 = {
  sim:       { rotulo: "com conta",       tom: "ok" },
  sem_senha: { rotulo: "conta sem senha", tom: "sol" },
  nao:       { rotulo: "sem conta no app", tom: "ruim" },
} as const;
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
  clientes: ClienteApp[]; movimento: LinhaApp[]; quiz_v3: QuizV3[]; sem_registro: boolean; mais_clientes: boolean;
};
export type AbaApp = "resumo" | "quiz" | "clientes" | "movimento";

export const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const quando = (d: string) => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
export const dia = (d: string) => new Date(d).toLocaleDateString("pt-BR");
const hora = (d: string) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const diaMes = (d: string) => new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const pct = (parte: number, todo: number) => (todo ? `${Math.round((parte / todo) * 100)}%` : "—");

export const TIPO: Record<string, { ic: string; rotulo: string; ruim?: boolean }> = {
  assinou:         { ic: "⭐", rotulo: "Assinou o Premium" },
  renovou:         { ic: "🔁", rotulo: "Renovou o Premium" },
  cancelou:        { ic: "✕", rotulo: "Cancelou o Premium", ruim: true },
  /* paga ou incluída no Premium, é uma canção: a diferença aparece na coluna do valor */
  cancion_app:     { ic: "🎵", rotulo: "Canção" },
  cancion_premium: { ic: "🎵", rotulo: "Canção" },
  cancion_quiz:    { ic: "🧩", rotulo: "Canção pelo quiz" },
  video:           { ic: "🎬", rotulo: "Vídeo com a letra" },
  estilo:          { ic: "🎶", rotulo: "Outro ritmo" },
  libro:           { ic: "📖", rotulo: "Livro de recuerdos" },
  conta:           { ic: "👤", rotulo: "Criou a conta" },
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
const PRODUTOS: { chave: "cancion" | "video" | "estilo" | "libro"; ic: string; titulo: string }[] = [
  { chave: "cancion", ic: "🎵", titulo: "Canção" },
  { chave: "video",   ic: "🎬", titulo: "Vídeo com a letra" },
  { chave: "estilo",  ic: "🎶", titulo: "Outro ritmo" },
  { chave: "libro",   ic: "📖", titulo: "Livro de recuerdos" },
];

export function Selo({ c }: { c: ContaApp }) {
  if (c.premium === "ativo") return <Pil tom="sol">⭐ Premium{c.plano ? ` ${c.plano}` : ""}{c.premium_ate ? ` até ${dia(c.premium_ate)}` : ""}</Pil>;
  if (c.premium === "vencido") return <Pil tom="ruim">⚠ Renovação pendente{c.premium_ate ? ` desde ${dia(c.premium_ate)}` : ""}</Pil>;
  if (c.premium === "cancelado") return <Pil>Premium cancelado</Pil>;
  return null;
}

/* Uma linha do movimento. A linha inteira abre o pedido (quando tem); com `comEmail`, o nome
   abre a página do cliente. Sem ele (na página do cliente), o título é o próprio movimento. */
export function Linha({ l, comEmail }: { l: LinhaApp; comEmail?: boolean }) {
  const t = TIPO[l.tipo] ?? { ic: "•", rotulo: l.tipo };
  return (
    <div className="linha">
      {l.pedido_id && <Link href={`/dashboard/es/pedido/${l.pedido_id}`} aria-label="Abrir o pedido" className="cobre" />}
      <span className={`ic${t.ruim ? " ruim" : ""}`}>{t.ic}</span>
      <span className="tx">
        {comEmail
          ? <b><Link href={paginaDoCliente(l.email)} title={l.email} className="sobe">{l.nome || l.email}</Link></b>
          : <b>{t.rotulo}</b>}
        <span>{[comEmail && t.rotulo, l.detalhe].filter(Boolean).join(" · ") || (comEmail ? "" : quando(l.quando))}</span>
      </span>
      <span className="dir">
        {doPremium(l) ? <Pil tom="sol">⭐ Premium</Pil> : <b className={`num${l.valor ? "" : " nada"}`}>{l.valor ? usd(l.valor) : "—"}</b>}
        <span style={{ display: "block" }}>{comEmail ? hora(l.quando) : diaMes(l.quando)}</span>
      </span>
    </div>
  );
}

/* `dados` = o total (o Resumo e os Clientes); `lista` = o mesmo pedido à API, só do período escolhido
   nas datas (o Quiz V3 e o Movimento). Sem datas, os dois são a mesma coisa.
   `datas` é o filtro de datas já montado pela página; `limparDatas` zera esse filtro. */
export default function PainelApp({ dados, lista, aba, datas, limparDatas }: {
  dados: DadosApp; lista: DadosApp; aba: AbaApp; datas: React.ReactNode; limparDatas: () => void;
}) {
  const router = useRouter();
  const n = dados.numeros;
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("tudo");
  const [filtroV3, setFiltroV3] = useState<FiltroV3>("todas");

  /* um número do Resumo abre a lista certa, sem data, para bater com o total */
  const ir = (a: AbaApp) => router.push(a === "resumo" ? "/dashboard/app" : `/dashboard/app?aba=${a}`);
  const verV3 = (f: FiltroV3) => { limparDatas(); setFiltroV3(f); ir("quiz"); };
  const verMovimento = (f: string) => { limparDatas(); setFiltro(f); ir("movimento"); };

  const avisos = (
    <>
      {dados.sem_registro && (
        <div className="aviso solto">
          ⚠ O registro do app ainda não existe no banco: rode o SQL <span className="font-mono text-xs">prisma/sql/2026-12-02-app-registro.sql</span>. Até lá, assinaturas e extras não aparecem aqui.
        </div>
      )}
    </>
  );

  /* ---------- Resumo ---------- */
  if (aba === "resumo") {
    const pagosNoApp = PRODUTOS.reduce((t, x) => t + n.produtos[x.chave].pagos, 0);
    const assinaturas = n.assinaram + n.renovaram;
    const comConta = n.v3.compras - n.v3.sem_conta;
    return (
      <>
        <Titulo sobre="abcMusic · App">Resumo</Titulo>
        {avisos}
        {/* o mês pago acabou e o pagamento do mês novo ainda não foi confirmado (em geral, cartão recusado —
            a Stripe segue tentando). Até passar, a pessoa fica sem o Premium no app. */}
        {n.premium_vencidos > 0 && (
          <button type="button" className="aviso" onClick={() => ir("clientes")}>
            ⚠️ {n.premium_vencidos} assinante(s) com a renovação pendente<u>ver ›</u>
          </button>
        )}
        <Caixa rotulo="VENDAS" valor={num(n.v3.compras + assinaturas + pagosNoApp)} nota={`receita ${usd(n.v3.receita + n.receita_total)}`} itens={[
          { rotulo: "Quiz V3",      valor: num(n.v3.compras), onClick: () => verV3("compras") },
          { rotulo: "Assinatura",   valor: num(assinaturas),  onClick: () => verMovimento("premium") },
          { rotulo: "Pagos no app", valor: num(pagosNoApp),   onClick: () => verMovimento("tudo") },
        ]} />

        <div className="colunas">
          <div>
            {/* Quiz V3: quem completou o quiz (comprou ou não) e, de quem comprou, quem criou a conta.
                Quem pagou e não criou a conta não aparece nos clientes. Cada número abre a aba já filtrada. */}
            <div className="sec">
              <h2>Quiz V3 <span>quem completou o quiz</span><button type="button" onClick={() => verV3("todas")}>ver todos ›</button></h2>
              <div className="grupo">
                <BarraDupla titulo="Completaram o quiz" total={n.v3.quiz} verTotal={() => verV3("todas")}
                  a={{ cor: "c-comprou", rotulo: "Compraram", valor: n.v3.compras, sub: `${pct(n.v3.compras, n.v3.quiz)} · ${usd(n.v3.receita)}`, onClick: () => verV3("compras") }}
                  b={{ cor: "c-nao", rotulo: "Não compraram", valor: n.v3.pendentes, sub: pct(n.v3.pendentes, n.v3.quiz), onClick: () => verV3("pendentes") }} />
                <BarraDupla titulo={`Dos ${num(n.v3.compras)} que compraram`}
                  a={{ cor: "c-conta", rotulo: "Com conta no app", valor: comConta, sub: pct(comConta, n.v3.compras), onClick: () => verV3("com_conta") }}
                  b={{ cor: "c-sem", rotulo: "Sem conta criada", valor: n.v3.sem_conta, sub: "pagou e não entrou", ruim: true, onClick: () => verV3("sem_conta") }} />
              </div>
            </div>

            <div className="sec">
              <h2>abcPremium</h2>
              <div className="grupo premium">
                <div className="linha1">
                  <b className="num">{num(n.premium_ativos)}</b>
                  <p>assinantes ativos<span>{n.planos.mensal} mensal · {n.planos.trimestral} trimestral · {n.planos.semanal} semanal</span></p>
                </div>
                <div className="trio">
                  <div><span>Novos</span><b className="num">{num(n.assinaram)}</b></div>
                  <div><span>Renovações</span><b className="num">{num(n.renovaram)}</b></div>
                  <div className={n.cancelaram ? "ruim" : ""}><span>Cancelados</span><b className="num">{num(n.cancelaram)}</b></div>
                </div>
                <p className="nota" style={{ padding: "10px 0 0" }}>receita da assinatura {usd(n.receita_assinatura)}</p>
              </div>
            </div>
          </div>

          <div>
            {/* Pedidos pelo app — uma linha por produto; o número é a quantidade de pedidos */}
            <div className="sec">
              <h2>Pedidos pelo app</h2>
              <div className="grupo">
                {PRODUTOS.map((x) => {
                  const p = n.produtos[x.chave];
                  return (
                    <button key={x.chave} type="button" className="linha" onClick={() => verMovimento(x.chave)}>
                      <span className="ic">{x.ic}</span>
                      <span className="tx">
                        <b>{x.titulo}</b>
                        <span>{num(p.premium)} do Premium · {num(p.pagos)} pago(s) · {usd(p.receita)}</span>
                      </span>
                      <span className="dir">
                        <b className={`num${p.pedidos ? "" : " nada"}`}>{num(p.pedidos)}</b>
                        {p.pendentes > 0 ? <Pil tom="sol">{num(p.pendentes)} pendente(s)</Pil> : p.pedidos > 0 ? <Pil tom="ok">entregue</Pil> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sec">
              <h2>Contas</h2>
              <div className="grupo">
                <button type="button" className="linha" onClick={() => ir("clientes")}>
                  <span className="ic">👤</span>
                  <span className="tx"><b>Contas no app</b><span>{num(n.com_senha)} com senha criada · {num(n.contas - n.com_senha)} sem senha</span></span>
                  <span className="dir"><b className="num">{num(n.contas)}</b></span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </>
    );
  }

  /* ---------- Quiz V3 ---------- */
  if (aba === "quiz") {
    const v3 = lista.numeros.v3;
    const quizV3 = lista.quiz_v3.filter(FILTROS_V3[filtroV3]);
    const chips: [FiltroV3, string, number][] = [
      ["todas", "Todos", v3.quiz], ["pendentes", "Não compraram", v3.pendentes], ["compras", "Compras", v3.compras],
      ["com_conta", "Com conta", v3.compras - v3.sem_conta], ["sem_conta", "Sem conta", v3.sem_conta],
    ];
    return (
      <>
        <Titulo sobre="abcMusic · App">Quiz V3</Titulo>
        <div className="rolar">
          {chips.map(([k, rotulo, valor]) => (
            <button key={k} type="button" className={`chip${filtroV3 === k ? " sel" : ""}`} onClick={() => setFiltroV3(k)}>{rotulo}<b>{num(valor)}</b></button>
          ))}
        </div>
        {datas}
        <p className="conta">
          {quizV3.length ? `${num(quizV3.length)} pessoa(s)` : "Ninguém com esse filtro."}
          {v3.quiz > lista.quiz_v3.length && ` · mostrando os ${lista.quiz_v3.length} mais recentes`}
        </p>
        {/* a linha inteira abre o pedido; o nome abre a página do cliente, quando ele tem conta */}
        {quizV3.length > 0 && (
          <div className="grupo">
            {quizV3.map((c) => (
              <div key={c.pedido_id} className="linha">
                <Link href={`/dashboard/es/pedido/${c.pedido_id}`} aria-label="Abrir o pedido" className="cobre" />
                <span className={`mono${c.nome ? "" : " vazio"}`}>{c.nome ? c.nome.trim().charAt(0).toUpperCase() : "@"}</span>
                <span className="tx">
                  <b>
                    {c.conta === "sim" || c.conta === "sem_senha"
                      ? <Link href={paginaDoCliente(c.email)} className="sobe">{c.nome || c.email}</Link>
                      : c.nome || c.email}
                  </b>
                  <span>{c.nome && `${c.email} · `}{c.detalhe}</span>
                  <span className="pils">
                    {c.conta ? <Pil tom={CONTA_V3[c.conta].tom}>{CONTA_V3[c.conta].rotulo}</Pil> : <Pil>não comprou</Pil>}
                    {!c.pago && !c.musica && <Pil tom="sol">a canção não ficou pronta</Pil>}
                    {c.pago && !c.entregue && <Pil tom="sol">música não entregue</Pil>}
                  </span>
                </span>
                <span className="dir">
                  <b className={`num${c.pago ? "" : " nada"}`}>{c.pago ? usd(c.valor) : "—"}</b>
                  <span>{quando(c.quando).replace(",", "").slice(0, 5)} {hora(c.quando)}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  /* ---------- Clientes ---------- */
  if (aba === "clientes") {
    const clientes = dados.clientes.filter((c) => (c.email + " " + (c.nome ?? "")).toLowerCase().includes(busca.trim().toLowerCase()));
    return (
      <>
        <Titulo sobre="contas no app">Clientes</Titulo>
        {avisos}
        <input type="text" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome ou e-mail" className="busca" style={{ marginBottom: 14 }} />
        {clientes.length === 0 && <p className="conta">Nenhuma conta encontrada.</p>}
        {clientes.length > 0 && (
          <div className="grupo">
            {clientes.map((c) => {
              const extras = [c.extras.video && `🎬 ${c.extras.video}`, c.extras.estilo && `🎶 ${c.extras.estilo}`, c.extras.libro && `📖 ${c.extras.libro}`].filter(Boolean).join("  ");
              return (
                <Link key={c.email} href={paginaDoCliente(c.email)} className="linha">
                  <span className={`mono${c.nome ? "" : " vazio"}`}>{c.nome ? c.nome.trim().charAt(0).toUpperCase() : "@"}</span>
                  <span className="tx">
                    <b>{c.nome || c.email}</b>
                    <span>
                      {c.cancoes} canção(ões){c.cancoes_mes != null && ` · ${c.cancoes_mes} de 15 no mês`}
                      {extras && ` · ${extras}`} · desde {dia(c.criado_em)}
                    </span>
                    {(c.premium || !c.senha) && <span className="pils"><Selo c={c} />{!c.senha && <Pil>ainda sem senha</Pil>}</span>}
                  </span>
                  <span className="dir"><b className={`num${c.gasto ? "" : " nada"}`}>{c.gasto ? usd(c.gasto) : "—"}</b></span>
                </Link>
              );
            })}
          </div>
        )}
        {dados.mais_clientes && <p className="conta">Mostrando as {dados.clientes.length} contas mais recentes.</p>}
      </>
    );
  }

  /* ---------- Movimento ---------- */
  const tipos = FILTROS.find((f) => f.chave === filtro)?.tipos ?? [];
  const movimento = lista.movimento.filter((l) => !tipos.length || tipos.includes(l.tipo));
  const hoje = dia(new Date().toISOString()), ontem = dia(new Date(Date.now() - 86400000).toISOString());
  const dias: { rotulo: string; linhas: LinhaApp[] }[] = [];
  for (const l of movimento) {
    const d = dia(l.quando), rotulo = d === hoje ? "Hoje" : d === ontem ? "Ontem" : d;
    if (dias[dias.length - 1]?.rotulo === rotulo) dias[dias.length - 1].linhas.push(l); else dias.push({ rotulo, linhas: [l] });
  }
  return (
    <>
      <Titulo sobre="abcMusic · App">Movimento</Titulo>
      <div className="rolar">
        {FILTROS.map((f) => (
          <button key={f.chave} type="button" className={`chip${filtro === f.chave ? " sel" : ""}`} onClick={() => setFiltro(f.chave)}>{f.rotulo}</button>
        ))}
      </div>
      {datas}
      {movimento.length === 0 && <p className="conta">Nada com esse filtro.</p>}
      {dias.map((d) => (
        <div key={d.rotulo}>
          <div className="dia">{d.rotulo}</div>
          <div className="grupo">{d.linhas.map((l, i) => <Linha key={i} l={l} comEmail />)}</div>
        </div>
      ))}
    </>
  );
}
