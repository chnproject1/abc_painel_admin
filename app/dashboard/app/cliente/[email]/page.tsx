"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { Card, COR, Linha, Selo, dia, quando, usd, type ContaApp, type LinhaApp } from "@/components/PainelApp";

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

const COR_ENTREGA = { ok: "text-green-600", espera: "text-yellow-600", alarme: "text-red-600" };   // as cores da seção "Entregas" da página de pedido
const selo = "text-[11px] font-medium px-1.5 py-0.5 rounded bg-yellow-50 text-yellow-800 whitespace-nowrap";
const botaoLink = "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-colors font-medium";

function PedidoCard({ p }: { p: PedidoDoCliente }) {
  const cor = p.entregas.some((e) => e.estado === "alarme") ? "bg-red-50 border-red-200"
    : p.entregas.some((e) => e.estado === "espera") ? "bg-yellow-50 border-yellow-200"
    : "bg-white border-gray-200";
  return (
    <div className={`rounded-xl border p-4 sm:p-5 ${cor}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-gray-900 truncate">🎵 Canção para {p.para || "(sem nome)"}</p>
          <p className="text-sm text-gray-500 mt-1">
            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-700">{CANAL[p.canal ?? ""] ?? "🧩 Quiz"}</span>
            {p.plano && <span className="ml-1.5 font-mono text-xs">{p.plano}</span>}
            {p.estilo && <span> · {p.estilo}</span>}
            <span> · {quando(p.quando)}</span>
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {p.canal === "premium" ? <span className={selo}>⭐ Premium</span> : <span className="text-sm font-semibold tabular-nums text-gray-800">{usd(p.valor)}</span>}
          <Link href={`/dashboard/es/pedido/${p.id}`} className="text-sm font-medium rounded-lg px-3 py-1.5 bg-avocado-600 hover:bg-avocado-700 text-white transition-colors whitespace-nowrap">Abrir o pedido ›</Link>
        </div>
      </div>

      {/* Entregas — vermelho: pago e nada gerado · amarelo: gerado, não enviado · verde: entregue */}
      <div className="mt-3 rounded-lg border border-gray-200 bg-white divide-y divide-gray-100">
        {p.entregas.map((e, i) => (
          <div key={i} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="text-sm text-gray-700 min-w-0 truncate">
              {e.rotulo}
              {e.valor != null && (e.valor ? <span className="ml-2 text-xs text-gray-400 tabular-nums">{usd(e.valor)} pelo app</span> : <span className={`ml-2 ${selo}`}>⭐ do Premium</span>)}
            </span>
            <span className={`text-sm font-medium shrink-0 ${COR_ENTREGA[e.estado]}`}>
              {e.texto}
              {e.estado === "ok" && e.quando && <span className="text-xs font-normal text-gray-400 ml-2">{quando(e.quando)}</span>}
            </span>
          </div>
        ))}
      </div>

      {/* Os links prontos, como na página de pedido */}
      {p.botoes.map((g) => (
        <div key={g.grupo} className="flex flex-wrap items-center gap-2 mt-3">
          <span className="w-full sm:w-36 text-xs font-semibold text-gray-400 uppercase tracking-wide truncate">{g.grupo}</span>
          {g.links.map((l) => <a key={l.rotulo} href={l.href} target="_blank" rel="noreferrer" className={botaoLink}>{l.rotulo}</a>)}
        </div>
      ))}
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
  const caixa = "bg-white rounded-xl border border-gray-200";
  const titulo = "text-xs font-semibold text-gray-500 uppercase tracking-wide";
  const botao = "text-sm text-gray-500 hover:text-gray-800 font-medium shrink-0";
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-4 sm:px-6 py-4 flex items-center gap-3">
        <button onClick={() => router.back()} className={botao}>← Voltar</button>
        <button onClick={() => router.push("/dashboard/app")} className={botao}>⌂ App</button>
        <div className="flex-1 min-w-0 flex items-center gap-3">
          <h1 className="text-base font-bold text-gray-900 truncate">{c?.nome || email}</h1>
          {c && <Selo c={c} />}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-4">
        {session && !isAdmin && <p className="text-center text-gray-500 py-8">Só o admin vê o painel do app.</p>}
        {erro && <p className="text-red-600 text-sm">Não deu para carregar: {erro}</p>}
        {isAdmin && !dados && !erro && <p className="text-center text-gray-400 text-sm py-8">Carregando…</p>}
        {dados && c && (
          <>
            {dados.sem_registro && (
              <div className="rounded-xl border p-4 bg-yellow-50 border-yellow-200 text-sm text-yellow-900">
                ⚠ O registro do app ainda não existe no banco: assinatura e extras não aparecem aqui.
              </div>
            )}

            <section className={`${caixa} p-4 space-y-3`}>
              <p className={titulo}>Conta no app</p>
              <p className="text-sm text-gray-700">
                {email}{!c.senha && <span className="text-gray-400"> · ainda sem senha</span>}
                {c.origem && <span className="text-gray-400"> · assinou em {c.assinou_em ? dia(c.assinou_em) : "—"} ({c.origem})</span>}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Card rotulo="Conta desde" valor={dia(c.criado_em)} />
                <Card rotulo="Pedidos" valor={dados.pedidos.length} />
                {c.cancoes_mes != null && <Card rotulo="⭐ Canções no mês" valor={`${c.cancoes_mes} de 15`} cor={COR.amarelo} />}
                <Card rotulo="Gasto no app" valor={usd(c.gasto)} sub="assinatura + pedidos" cor={COR.verde} />
              </div>
            </section>

            <section className="space-y-3">
              <p className={`${titulo} px-1`}>Pedidos ({dados.pedidos.length})</p>
              {dados.pedidos.length === 0 && <p className={`${caixa} text-center text-gray-500 text-sm py-8`}>Nenhum pedido pago ainda.</p>}
              {dados.pedidos.map((p) => <PedidoCard key={p.id} p={p} />)}
            </section>

            {dados.assinatura.length > 0 && (
              <section className={`${caixa} overflow-hidden`}>
                <p className={`${titulo} px-4 pt-4 pb-2`}>⭐ Assinatura abcPremium</p>
                <div className="divide-y divide-gray-100">{dados.assinatura.map((l, i) => <Linha key={i} l={l} />)}</div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
