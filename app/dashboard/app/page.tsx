"use client";
import { useEffect, useState } from "react";
import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import PainelApp, { type DadosApp } from "@/components/PainelApp";

/* Painel do APP (abcmusic-app): contas, abcPremium, canções e extras pedidos
   pelo app. Só admin. Os dados vêm de /api/es/app; o desenho é o PainelApp. */

const hoje = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);   // o dia no fuso do filtro (−04:00)
const diasAtras = (n: number) => new Date(Date.now() - 4 * 3600000 - n * 86400000).toISOString().slice(0, 10);
const ATALHOS: { rotulo: string; de: () => string; ate: () => string }[] = [
  { rotulo: "Hoje",    de: hoje,               ate: hoje },
  { rotulo: "7 dias",  de: () => diasAtras(6),  ate: hoje },
  { rotulo: "30 dias", de: () => diasAtras(29), ate: hoje },
  { rotulo: "Tudo",    de: () => "",           ate: () => "" },
];

export default function DashboardApp() {
  const { data: session } = useSession();
  const isAdmin = (session?.user as any)?.role === "ADMIN";
  const [de, setDe] = useState(diasAtras(29));
  const [ate, setAte] = useState(hoje());
  const [dados, setDados] = useState<DadosApp | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!isAdmin) return;
    let vivo = true;
    setErro("");
    fetch(`/api/es/app?de=${de}&ate=${ate}`)
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "erro " + r.status); return r.json(); })
      .then((d) => { if (vivo) setDados(d); })
      .catch((e) => { if (vivo) setErro(String(e.message || e)); });
    return () => { vivo = false; };
  }, [de, ate, isAdmin]);

  const campo = "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-avocado-500";
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-gray-900">abcMusic · App</h1>
          <p className="text-xs text-gray-500 truncate">Olá, {session?.user?.name}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link href="/dashboard/es" className="text-sm text-gray-500 hover:text-gray-700">← Pedidos ES</Link>
          <button onClick={() => signOut({ callbackUrl: "/login" })} className="text-sm text-gray-500 hover:text-gray-700">Sair</button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {session && !isAdmin && <p className="text-center text-gray-500 py-8">Só o admin vê o painel do app.</p>}
        {isAdmin && (
          <>
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-5 mb-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Período</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-400">De</label>
                  <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className={campo} />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-400">Até</label>
                  <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={campo} />
                </div>
                <div className="flex items-end gap-2 flex-wrap">
                  {ATALHOS.map((a) => {
                    const on = de === a.de() && ate === a.ate();
                    return (
                      <button key={a.rotulo} type="button" onClick={() => { setDe(a.de()); setAte(a.ate()); }}
                        className={`text-sm px-2.5 py-2 rounded-lg border transition-colors ${on ? "bg-gray-800 border-gray-800 text-white" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
                        {a.rotulo}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            {erro && <p className="text-red-600 text-sm mb-4">Não deu para carregar: {erro}</p>}
            {!dados && !erro && <p className="text-center text-gray-400 text-sm py-8">Carregando…</p>}
            {dados && <PainelApp dados={dados} />}
          </>
        )}
      </main>
    </div>
  );
}
