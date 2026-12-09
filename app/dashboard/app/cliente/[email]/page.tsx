"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { Linha, Selo, dia, quando, usd, type ContaApp, type LinhaApp } from "@/components/PainelApp";
import { Abas } from "@/components/painel/Casca";
import { Pil } from "@/components/painel/Pecas";

/* A página de UM cliente do app: a conta, todos os pedidos dele e a assinatura. Só admin.
   Dados: /api/es/app/cliente. Cada pedido mostra as ENTREGAS (os mesmos três estados da
   página de pedido do painel ES) e os BOTÕES dos links prontos; os ajustes ficam na
   página do pedido ("Abrir o pedido"). */

type Entrega = { rotulo: string; estado: "ok" | "espera" | "alarme"; texto: string; quando: string | null; valor: number | null };
type PedidoDoCliente = {
  id: string; para: string; canal: string | null; plano: string; estilo: string | null; valor: number; quando: string;
  entregas: Entrega[]; botoes: { grupo: string; links: { rotulo: string; href: string }[] }[];
};
type Dados = {
  cliente: ContaApp & { assinou_em: string | null; origem: string | null; cancoes_mes: number | null; gasto: number };
  pedidos: PedidoDoCliente[]; assinatura: LinhaApp[]; sem_registro: boolean;
};

const CANAL: Record<string, string> = { app: "📱 App", premium: "⭐ Premium" };
const COR_ENTREGA = { ok: "ok", espera: "pend", alarme: "erro" };   // as cores da seção "Entregas" da página de pedido

/* Um pedido: a faixa da esquerda avisa do que está parado (vermelho = alarme, amarelo = espera). */
function PedidoCard({ p }: { p: PedidoDoCliente }) {
  const faixa = p.entregas.some((e) => e.estado === "alarme") ? "erro" : p.entregas.some((e) => e.estado === "espera") ? "pend" : "";
  return (
    <div className="grupo" style={{ marginBottom: 12 }}>
      <Link href={`/dashboard/es/pedido/${p.id}`} className={`linha ${faixa}`}>
        <span className="ic">🎵</span>
        <span className="tx">
          <b>Canção para {p.para || "(sem nome)"}</b>
          <span>{[CANAL[p.canal ?? ""] ?? "🧩 Quiz", p.plano, p.estilo, quando(p.quando)].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="dir">{p.canal === "premium" ? <Pil tom="sol">⭐ Premium</Pil> : <b className="num">{usd(p.valor)}</b>}</span>
      </Link>

      {/* Entregas — vermelho: pago e nada gerado · amarelo: gerado, não enviado · verde: entregue */}
      {p.entregas.map((e, i) => (
        <div key={i} className="kv">
          <span>
            {e.rotulo}
            {e.valor != null && (e.valor ? <small style={{ color: "var(--texto-3)" }}> · {usd(e.valor)} pelo app</small> : <small style={{ color: "var(--texto-3)" }}> · ⭐ do Premium</small>)}
          </span>
          <b className={COR_ENTREGA[e.estado]}>
            {e.texto}
            {e.estado === "ok" && e.quando && <small style={{ display: "block", fontWeight: 500, color: "var(--texto-3)" }}>{quando(e.quando)}</small>}
          </b>
        </div>
      ))}

      {/* Os links prontos, como na página de pedido */}
      <div style={{ padding: "4px 16px 14px" }}>
        {p.botoes.map((g) => (
          <div key={g.grupo}>
            <div className="dia" style={{ padding: "10px 0 6px" }}>{g.grupo}</div>
            <div className="links">
              {g.links.map((l) => <a key={l.rotulo} href={l.href} target="_blank" rel="noreferrer" className="chip">{l.rotulo}</a>)}
            </div>
          </div>
        ))}
        <Link href={`/dashboard/es/pedido/${p.id}`} className="btn tinto">Abrir o pedido ›</Link>
      </div>
    </div>
  );
}

export default function ClienteDoApp() {
  const params = useParams();
  const router = useRouter();
  const { data: session } = useSession();
  const isAdmin = (session?.user as any)?.role === "ADMIN";
  let email = String(params?.email ?? "");
  try { email = decodeURIComponent(email); } catch {}
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!isAdmin || !email) return;
    let vivo = true;
    fetch(`/api/es/app/cliente?email=${encodeURIComponent(email)}`)
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "erro " + r.status); return r.json(); })
      .then((d) => { if (vivo) setDados(d); })
      .catch((e) => { if (vivo) setErro(String(e.message || e)); });
    return () => { vivo = false; };
  }, [email, isAdmin]);

  const c = dados?.cliente;
  return (
    <>
      <button type="button" onClick={() => router.back()} className="voltar">‹ Voltar</button>
      <div className="topo" style={{ paddingTop: 2 }}>
        <small>
          {email}{c && !c.senha && " · ainda sem senha"}
          {c?.origem && ` · assinou em ${c.assinou_em ? dia(c.assinou_em) : "—"} (${c.origem})`}
        </small>
        <h1 className="t-g" style={{ overflowWrap: "anywhere" }}>{c?.nome || email.split("@")[0]}</h1>
        {c?.premium && <div className="pils" style={{ marginTop: 10 }}><Selo c={c} /></div>}
      </div>

      {session && !isAdmin && <p className="conta">Só o admin vê o painel do app.</p>}
      {erro && <p className="erro-msg">Não deu para carregar: {erro}</p>}
      {isAdmin && !dados && !erro && <p className="conta">Carregando…</p>}
      {dados && c && (
        <>
          {dados.sem_registro && (
            <div className="aviso solto">⚠ O registro do app ainda não existe no banco: assinatura e extras não aparecem aqui.</div>
          )}

          <div className="colunas">
            <div>
              <div className="sec">
                <h2>Conta no app</h2>
                <div className="quad">
                  <div><span>Conta desde</span><b className="num">{dia(c.criado_em)}</b></div>
                  <div><span>Pedidos</span><b className="num">{dados.pedidos.length}</b></div>
                  {c.cancoes_mes != null && <div><span>⭐ Canções no mês</span><b className="num">{c.cancoes_mes} de 15</b></div>}
                  <div><span>Gasto no app</span><b className="num">{usd(c.gasto)}</b></div>
                </div>
                <p className="nota">Gasto no app = assinatura + pedidos.</p>
              </div>

              {dados.assinatura.length > 0 && (
                <div className="sec">
                  <h2>⭐ Assinatura abcPremium</h2>
                  <div className="grupo">{dados.assinatura.map((l, i) => <Linha key={i} l={l} />)}</div>
                </div>
              )}
            </div>

            <div>
              <div className="sec">
                <h2>Pedidos <span>{dados.pedidos.length}</span></h2>
                {dados.pedidos.length === 0 && <p className="conta">Nenhum pedido pago ainda.</p>}
                {dados.pedidos.map((p) => <PedidoCard key={p.id} p={p} />)}
              </div>
            </div>
          </div>
        </>
      )}
      <Abas op="app" ativa="clientes" />
    </>
  );
}
