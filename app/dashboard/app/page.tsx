"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Navegacao from "@/components/painel/Navegacao";
import Icone from "@/components/painel/Icone";
import Contas from "@/components/painel/Contas";
import { useConsultaPedido } from "@/components/painel/ConsultaPedido";
import { cidades, hoje as diaOperacao } from "@/lib/painel/periodo";
import PainelApp, { type DadosApp } from "@/components/PainelApp";

/* Painel do APP (abcmusic-app): contas, abcPremium, canções e extras pedidos
   pelo app. Só admin. Os dados vêm de /api/es/app; o desenho é o PainelApp. */

const hoje = () => diaOperacao("es");
const diasAtras = (n: number) => new Date(Date.parse(hoje() + "T00:00:00Z") - n * 86400000).toISOString().slice(0, 10);
const ATALHOS: { rotulo: string; de: () => string; ate: () => string }[] = [
  { rotulo: "Hoje",    de: hoje,               ate: hoje },
  { rotulo: "7 dias",  de: () => diasAtras(6),  ate: hoje },
  { rotulo: "30 dias", de: () => diasAtras(29), ate: hoje },
  { rotulo: "Tudo",    de: () => "",           ate: () => "" },
];

export default function DashboardApp() {
  const { data: session } = useSession();
  const { revisao } = useConsultaPedido();
  const isAdmin = (session?.user as any)?.role === "ADMIN";
  const [de, setDe] = useState(diasAtras(29));
  const [ate, setAte] = useState(hoje());
  const [dados, setDados] = useState<DadosApp | null>(null);
  const [erro, setErro] = useState("");
  const [relatorios, selecionar] = useState(false);
  const [periodoAberto, verDatas] = useState(false);
  const nomePeriodo = ATALHOS.find(a => de === a.de() && ate === a.ate())?.rotulo || "Personalizado";

  useEffect(() => {
    if (!isAdmin) return;
    let vivo = true;
    setErro("");
    fetch(`/api/es/app?de=${de}&ate=${ate}`)
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "erro " + r.status); return r.json(); })
      .then((d) => { if (vivo) setDados(d); })
      .catch((e) => { if (vivo) setErro(String(e.message || e)); });
    return () => { vivo = false; };
  }, [de, ate, isAdmin, revisao]);

  useEffect(() => { setDados(null); }, [de, ate, isAdmin]);

  const campo = "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-avocado-500";
  return (
    <div>
      <Navegacao ativa="app" regiao="es" />
      <main className="pa-apoio pa-app pa-bloco">
        <div className="pa-titulo-linha">
          <h1 className="pa-titulo">App</h1>
          {isAdmin && <button className="pa-btn pa-data" aria-expanded={periodoAberto} onClick={() => verDatas(!periodoAberto)}>
            <Icone nome="data" tamanho={16} />{nomePeriodo}
          </button>}
        </div>
        {session && !isAdmin && <p className="text-center text-gray-500 py-8">Só o admin vê o painel do app.</p>}
        {isAdmin && (
          <>
            {periodoAberto && <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-5">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Período · {cidades.es}</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-400">De</label>
                  <input type="date" aria-label="De" value={de} onChange={(e) => setDe(e.target.value)} className={campo} />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-400">Até</label>
                  <input type="date" aria-label="Até" value={ate} onChange={(e) => setAte(e.target.value)} className={campo} />
                </div>
                <div className="flex items-end gap-2 flex-wrap">
                  {ATALHOS.map((a) => {
                    const on = de === a.de() && ate === a.ate();
                    return (
                      <button key={a.rotulo} type="button" onClick={() => { setDe(a.de()); setAte(a.ate()); verDatas(false); }}
                        className={`text-sm px-2.5 py-2 rounded-lg border transition-colors ${on ? "bg-gray-800 border-gray-800 text-white" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
                        {a.rotulo}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>}
            <div className="pa-abas" role="group" aria-label="Visualização do aplicativo">
              <button aria-pressed={!relatorios} onClick={() => selecionar(false)}>Contas</button>
              <button aria-pressed={relatorios} onClick={() => selecionar(true)}>Relatórios</button>
            </div>
            {erro && <p className="text-red-600 text-sm mb-4">Não deu para carregar: {erro}</p>}
            {!dados && !erro && <p className="text-center text-gray-400 text-sm py-8">Carregando…</p>}
            {dados && (relatorios ? <PainelApp dados={dados} /> : <Contas dados={dados} />)}
          </>
        )}
      </main>
    </div>
  );
}
