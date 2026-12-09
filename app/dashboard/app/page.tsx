"use client";
import { Suspense, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import PainelApp, { type AbaApp, type DadosApp } from "@/components/PainelApp";
import { Abas } from "@/components/painel/Casca";
import { FiltrosFinos } from "@/components/painel/Pecas";

/* Painel do APP (abcmusic-app): contas, abcPremium, canções e extras pedidos
   pelo app. Só admin. Os dados vêm de /api/es/app; o desenho é o PainelApp.
   O Resumo é sempre o total (a API sem datas). As datas são um filtro das listas
   (Quiz V3 e Movimento): com elas, a API é chamada de novo só para o período. */

const ABAS: AbaApp[] = ["resumo", "quiz", "clientes", "movimento"];

async function buscar(de: string, ate: string): Promise<DadosApp> {
  const r = await fetch(`/api/es/app?de=${de}&ate=${ate}`);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "erro " + r.status);
  return r.json();
}

function Conteudo() {
  const { data: session } = useSession();
  const isAdmin = (session?.user as any)?.role === "ADMIN";
  const pedida = useSearchParams().get("aba") as AbaApp | null;
  const aba: AbaApp = pedida && ABAS.includes(pedida) ? pedida : "resumo";

  const [dados, setDados] = useState<DadosApp | null>(null);       // o total
  const [periodo, setPeriodo] = useState<DadosApp | null>(null);   // só as datas escolhidas
  const [erro, setErro] = useState("");
  // o filtro de datas (no fuso do filtro da API, −04:00): um dia exato, ou de / até
  const [dia, setDia] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const desde = dia || de, fim = dia || ate;

  useEffect(() => {
    if (!isAdmin) return;
    let vivo = true;
    setErro("");
    buscar("", "").then((d) => { if (vivo) setDados(d); }).catch((e) => { if (vivo) setErro(String(e.message || e)); });
    return () => { vivo = false; };
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    setPeriodo(null);
    if (!desde && !fim) return;
    let vivo = true;
    buscar(desde, fim).then((d) => { if (vivo) setPeriodo(d); }).catch((e) => { if (vivo) setErro(String(e.message || e)); });
    return () => { vivo = false; };
  }, [desde, fim, isAdmin]);

  const limparDatas = () => { setDia(""); setDe(""); setAte(""); };
  const comDatas = !!(desde || fim);
  const datas = (
    <FiltrosFinos dia={dia} de={de} ate={ate}
      onDia={(v) => { setDia(v); setDe(""); setAte(""); }}
      onDe={(v) => { setDe(v); setDia(""); }}
      onAte={(v) => { setAte(v); setDia(""); }}
      onLimpar={limparDatas} />
  );

  return (
    <>
      {session && !isAdmin && <p className="conta">Só o admin vê o painel do app.</p>}
      {erro && <p className="erro-msg">Não deu para carregar: {erro}</p>}
      {isAdmin && !dados && !erro && <p className="conta">Carregando…</p>}
      {dados && (comDatas && !periodo && (aba === "quiz" || aba === "movimento")
        ? <>{datas}<p className="conta">Carregando…</p></>
        : <PainelApp dados={dados} lista={comDatas && periodo ? periodo : dados} aba={aba} datas={datas} limparDatas={limparDatas} />)}
      <Abas op="app" ativa={aba} />
    </>
  );
}

export default function DashboardApp() {
  return (
    <Suspense fallback={<p className="conta">Carregando…</p>}>
      <Conteudo />
    </Suspense>
  );
}
