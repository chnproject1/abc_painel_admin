"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Abas, NOME_OP, RAIZ, useOperacao } from "@/components/painel/Casca";
import { BarraDupla, Caixa, Titulo, num } from "@/components/painel/Pecas";

/* Visão de recuperação de pedidos: quantas mensagens saíram e quanto cada uma
   trouxe de volta. Página à parte, sem card na visão geral: não há entrega
   aqui, só percentuais. Período em chips, padrão Hoje.
   Duas operações, mesmo desenho; qual delas vem da URL (?op=es = LATAM, sem o
   parâmetro = Brasil) e quem troca é a barra do topo do painel:
     BR    — WhatsApp (Power Automate), mensagem 1 preço cheio + mensagem 2 com 15%
     LATAM — 1 e-mail já com desconto (silver US$9, basic US$7), com upsells depois */

type Op = "br" | "es";

type Etapa = { enviadas: number; cliques: number; cliques_sem_pagar: number; compras: number; taxa: number; receita: number; ticket: number };
type Stats = {
  resumo: { elegiveis: number; com_mensagem: number; sem_mensagem: number; recuperados: number; taxa: number; receita: number; entregues?: number };
  etapas: { m1: Etapa; m2: Etapa };
  motivos?: Record<string, { escolheram: number; recuperados: number }>;
};

/* Motivos da tela "¿Qué te detuvo?" do funil de recuperação LATAM */
const MOTIVOS: { key: string; ic: string; rotulo: string; acao: string }[] = [
  { key: "precio",       ic: "💸", rotulo: "Preço",                     acao: "vai direto pra oferta" },
  { key: "letra",        ic: "✍️", rotulo: "Queria mudar a letra",      acao: "escreve o ajuste e a IA reescreve (até 2x)" },
  { key: "estilo",       ic: "🎵", rotulo: "Queria outro estilo",       acao: "troca o estilo musical" },
  { key: "dudas",        ic: "🤔", rotulo: "Dúvida / desconfiança",     acao: "garantia, como funciona, depoimentos" },
  { key: "pago",         ic: "💳", rotulo: "Pagamento não passou",      acao: "dicas de cartão / Apple Pay / Google Pay" },
  { key: "momento",      ic: "⏰", rotulo: "Não era o momento / outro", acao: "\"tú eliges cuándo darla\"" },
  { key: "direto",       ic: "➡️", rotulo: "Foi direto ao pagamento",   acao: "pulou a pergunta" },
  { key: "sem_resposta", ic: "—",  rotulo: "Sem resposta",              acao: "recebeu o e-mail e não escolheu motivo" },
];

type Periodo = "maximo" | "hoje" | "ontem" | "7dias" | "mes" | "mes_passado" | "personalizado";
const PERIODOS: { valor: Periodo; rotulo: string }[] = [
  { valor: "maximo",        rotulo: "Máximo" },
  { valor: "hoje",          rotulo: "Hoje" },
  { valor: "ontem",         rotulo: "Ontem" },
  { valor: "7dias",         rotulo: "Últimos 7 dias" },
  { valor: "mes",           rotulo: "Esse mês" },
  { valor: "mes_passado",   rotulo: "Mês passado" },
  { valor: "personalizado", rotulo: "Personalizado" },
];

// Datas em horário de Brasília, como YYYY-MM-DD (o servidor converte)
function diaBR(d: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function somaDias(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function intervalo(p: Periodo, de: string, ate: string): { desde?: string; ate?: string } {
  const hoje = new Date();
  const h = diaBR(hoje);
  switch (p) {
    case "maximo": return {};
    case "hoje": return { desde: h, ate: h };
    case "ontem": { const o = diaBR(somaDias(hoje, -1)); return { desde: o, ate: o }; }
    case "7dias": return { desde: diaBR(somaDias(hoje, -6)), ate: h };
    case "mes": return { desde: h.slice(0, 8) + "01", ate: h };
    case "mes_passado": {
      const [y, m] = h.split("-").map(Number);
      const ini = new Date(Date.UTC(y, m - 2, 1)), fim = new Date(Date.UTC(y, m - 1, 0));
      return { desde: ini.toISOString().slice(0, 10), ate: fim.toISOString().slice(0, 10) };
    }
    case "personalizado": return { desde: de || undefined, ate: ate || undefined };
  }
}

const pct = (v: number) => (v * 100).toFixed(1).replace(".", ",") + "%";
// fatia de um total, para a legenda das barras (sem total não mostra nada)
const fatia = (n: number, total: number) => (total ? pct(n / total) : undefined);
const dinheiro = (op: Op) => (v: number) =>
  op === "es" ? "US$" + v.toFixed(2) : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/* a operação vem do ?op= (useSearchParams), por isso a tela fica dentro de um Suspense */
export default function RecuperacaoPage() {
  return <Suspense fallback={null}><Recuperacao /></Suspense>;
}

function Recuperacao() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const isAdmin = (session?.user as any)?.role === "ADMIN";

  const op: Op = useOperacao() === "es" ? "es" : "br";
  const [periodo, setPeriodo] = useState<Periodo>("hoje");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (status === "unauthenticated") router.push("/login");
    if (status === "authenticated" && !isAdmin) router.push("/dashboard");
  }, [status, isAdmin, router]);

  useEffect(() => {
    if (!isAdmin) return;
    if (periodo === "personalizado" && (!de || !ate)) return;
    const q = intervalo(periodo, de, ate);
    const qs = new URLSearchParams();
    qs.set("op", op);
    if (q.desde) qs.set("desde", q.desde);
    if (q.ate) qs.set("ate", q.ate);
    setCarregando(true); setErro(""); setStats(null);
    fetch(`/api/recuperacao/stats?${qs}`)
      .then(async r => { if (!r.ok) throw new Error((await r.json()).error || `HTTP ${r.status}`); return r.json(); })
      .then(setStats)
      .catch(e => setErro(e.message))
      .finally(() => setCarregando(false));
  }, [isAdmin, op, periodo, de, ate]);

  if (status === "loading" || !isAdmin) return null;

  const r = stats?.resumo;
  const e = stats?.etapas;
  const brl = dinheiro(op);
  const es = op === "es";
  // LATAM: e-mails que o Resend confirmou; é sobre eles que a API calcula a taxa
  const entregues = es ? r?.entregues : undefined;
  // sobre quem a taxa geral é calculada: entregues (LATAM) ou quem recebeu mensagem (BR)
  const base = r ? entregues ?? r.com_mensagem : 0;
  const naoCompraram = r ? Math.max(0, base - r.recuperados) : 0;
  const abriram = e ? e.m1.cliques + e.m2.cliques : 0;

  /* "Por etapa": no LATAM fica embaixo do funil; no Brasil (sem "Por motivo") ocupa a coluna da direita */
  const porEtapa = () => !e || !r ? null : (
      <div className="sec">
        <h2>Por etapa</h2>
        <div className="grupo">
          {es ? (
            <LinhaEtapa ic="✉" nome="E-mail" sub="Silver, entrega hoje, US$9" enviadas="enviados" d={e.m1} brl={brl} />
          ) : (
            <>
              <LinhaEtapa ic="1" nome="Mensagem 1" sub="preço cheio" enviadas="enviadas" d={e.m1} brl={brl} />
              <LinhaEtapa ic="2" nome="Mensagem 2" sub="15% de desconto" enviadas="enviadas" d={e.m2} brl={brl} />
            </>
          )}
          <div className="linha total">
            <span className="ic">Σ</span>
            <span className="tx">
              <b>Total</b>
              <span className="!whitespace-normal">
                {num(e.m1.enviadas + e.m2.enviadas)} {es ? "enviados" : "enviadas"} · {num(abriram)} abriram o link · {brl(e.m1.receita + e.m2.receita)}
              </span>
            </span>
            <span className="dir"><b className="num">{num(e.m1.compras + e.m2.compras)}</b><span>compras · {pct(r.taxa)}</span></span>
          </div>
        </div>
        <p className="nota">
          "Enviadas" = pedidos que receberam aquela mensagem (contador do fluxo). "Abriram o link" = pedidos novos criados pelo link;
          entre parênteses, os que abriram e não pagaram. A compra é atribuída à mensagem em que o pedido original parou.
          Histórico começa com o fluxo novo de recuperação.
        </p>
      </div>
  );

  return (
    <>
      <Link href={`${RAIZ[op]}?aba=mais`} className="voltar">‹ Mais</Link>
      <Titulo sobre={`abcMusic · ${NOME_OP[op]}`}>Recuperação</Titulo>

      {/* Período */}
      <div className="rolar">
        {PERIODOS.map(p => (
          <button key={p.valor} type="button" className={`chip${periodo === p.valor ? " sel" : ""}`} onClick={() => setPeriodo(p.valor)}>
            {p.rotulo}
          </button>
        ))}
      </div>
      {periodo === "personalizado" && (
        <div className="grupo datas" style={{ marginTop: 10 }}>
          <label className="kv"><span>De</span><input type="date" value={de} onChange={ev => setDe(ev.target.value)} /></label>
          <label className="kv"><span>Até</span><input type="date" value={ate} onChange={ev => setAte(ev.target.value)} /></label>
        </div>
      )}
      {carregando && <p className="conta">Carregando...</p>}
      {erro && <p className="erro-msg">{erro}</p>}

      {/* Resumo: o número grande é a contagem; a receita vai na nota miúda */}
      {r && e && (
        <Caixa
          rotulo="RECUPERADOS"
          valor={num(r.recuperados)}
          nota={`receita ${brl(r.receita)}`}
          itens={[
            entregues !== undefined
              ? { rotulo: "Entregues", valor: num(entregues) }
              : { rotulo: "Receberam", valor: num(r.com_mensagem) },
            { rotulo: "Abriram o link", valor: num(abriram) },
            { rotulo: "Taxa geral", valor: pct(r.taxa) },
          ]}
        />
      )}

      <p className="nota">
        {es ? (
          <><b>LATAM:</b> 1 e-mail (Resend) para pedidos <b>pendentes há mais de 30 min</b> (até 7 dias), uma vez só. Quem pagou depois com o mesmo e-mail não recebe.</>
        ) : (
          <><b>BR:</b> WhatsApp (Power Automate) — mensagem 1 com preço cheio, mensagem 2 com 15% de desconto.</>
        )}
        {" "}Conta pela data do pedido original. Taxa geral = {es ? "recuperados ÷ entregues" : "recuperados ÷ com mensagem"}.
      </p>

      {r && e && (
        <div className="colunas">
          <div>
            <div className="sec">
              <h2>Funil <span>da recuperação</span></h2>
              <div className="grupo">
                {entregues !== undefined ? (
                  <BarraDupla titulo="E-mails enviados" total={r.com_mensagem}
                    a={{ cor: "c-conta", rotulo: "Entregues", valor: entregues, sub: fatia(entregues, r.com_mensagem) }}
                    b={{ cor: "c-sem", rotulo: "Não chegaram", valor: Math.max(0, r.com_mensagem - entregues), sub: "sem confirmação ou bounce" }} />
                ) : (
                  <BarraDupla titulo="Pendentes elegíveis" total={r.elegiveis}
                    a={{ cor: "c-conta", rotulo: "Receberam mensagem", valor: r.com_mensagem, sub: fatia(r.com_mensagem, r.elegiveis) }}
                    b={{ cor: "c-nao", rotulo: "Ainda sem mensagem", valor: r.sem_mensagem, sub: fatia(r.sem_mensagem, r.elegiveis) }} />
                )}
                <BarraDupla titulo={entregues !== undefined ? `Dos ${num(entregues)} entregues` : `Dos ${num(r.com_mensagem)} que receberam`}
                  a={{ cor: "c-comprou", rotulo: "Recuperados", valor: r.recuperados, sub: `${pct(r.taxa)} · ${brl(r.receita)}` }}
                  b={{ cor: "c-nao", rotulo: "Não compraram", valor: naoCompraram, sub: fatia(naoCompraram, base) }} />
              </div>
              {/* no LATAM as barras começam nos enviados: os pendentes elegíveis ficam aqui */}
              {entregues !== undefined && (
                <p className="nota">{num(r.elegiveis)} pendentes elegíveis · {num(r.sem_mensagem)} ainda sem mensagem.</p>
              )}
            </div>

            {es && porEtapa()}
          </div>

          <div>
            {!es && porEtapa()}
            {/* LATAM: por motivo */}
            {es && stats?.motivos && (
              <div className="sec">
                <h2>Por motivo <span>«¿Qué te detuvo?»</span></h2>
                <div className="grupo">
                  {MOTIVOS.map(m => {
                    const d = stats.motivos![m.key] ?? { escolheram: 0, recuperados: 0 };
                    return (
                      <div key={m.key} className="linha">
                        <span className="ic">{m.ic}</span>
                        <span className="tx">
                          <b>{m.rotulo}</b>
                          <span className="!whitespace-normal">{m.acao}</span>
                          <span>{num(d.escolheram)} escolheram · {num(d.recuperados)} pagaram</span>
                        </span>
                        <span className="dir">
                          <b className={`num${d.recuperados ? "" : " nada"}`}>{d.escolheram ? pct(d.recuperados / d.escolheram) : "—"}</b>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* o resto da explicação de cada operação: como o link funciona e de onde sai */}
      {es ? (
        <>
          <p className="nota">O link abre o <b>funil de recuperação</b>: "¿Qué te detuvo?" → resolve o motivo (lista "Por motivo") → <b>oferta única: Silver com entrega hoje por US$9</b> (de US$12) → upsells normais (página, vídeo, downsell).</p>
          <p className="nota">Se a pessoa pede outra letra (IA) ou outro estilo, o pedido novo já sai com eles; o original fica como histórico e vira "recuperado" quando o novo é pago.</p>
          <p className="nota">Power Automate a cada 10 min → <code>/api/es/recuperacao</code> → n8n "ES - Recuperação" → e-mail com <code>?p=&lt;pedido&gt;</code>. A receita inclui os upsells do pedido recuperado.</p>
        </>
      ) : (
        <p className="nota">O link <code>/recuperar/?p=&lt;pedido&gt;</code> gera um PIX novo; o pedido original vira "recuperado" quando o novo é pago.</p>
      )}

      <Abas op={op} ativa="mais" />
    </>
  );
}

/* Uma etapa da recuperação: à direita as compras em destaque e a taxa; receita e ticket ficam no subtítulo miúdo. */
function LinhaEtapa({ ic, nome, sub, enviadas, d, brl }: { ic: string; nome: string; sub: string; enviadas: string; d: Etapa; brl: (v: number) => string }) {
  return (
    <div className="linha">
      <span className="ic">{ic}</span>
      <span className="tx">
        <b>{nome}</b>
        <span>{sub}</span>
        <span className="!whitespace-normal">
          {num(d.enviadas)} {enviadas} · {num(d.cliques)} abriram o link{d.cliques_sem_pagar ? ` (${num(d.cliques_sem_pagar)} sem pagar)` : ""} · {brl(d.receita)}{d.compras ? ` · ticket ${brl(d.ticket)}` : ""}
        </span>
      </span>
      <span className="dir"><b className="num">{num(d.compras)}</b><span>compras · {pct(d.taxa)}</span></span>
    </div>
  );
}
