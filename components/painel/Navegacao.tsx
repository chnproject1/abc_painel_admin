"use client";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import type { Regiao } from "@/lib/painel/pedidos";
import Icone from "./Icone";

const secoes = {
  pedidos: "Pedidos", app: "App", recuperar: "Recuperação", cancelar: "Cancelados",
};
type Secao = keyof typeof secoes;
export const inicio = (regiao: Regiao) => regiao === "es" ? "/dashboard/es" : "/dashboard";

export function iniciais(nome?: string | null) {
  const partes = (nome || "").trim().split(/\s+/);
  return ((partes[0]?.[0] || "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase() || "A";
}

export default function Navegacao({ ativa, regiao, aoTrocar }: {
  ativa: Secao; regiao: Regiao; aoTrocar?: (pais: Regiao) => void;
}) {
  const { data } = useSession();
  const admin = (data?.user as { role?: string })?.role === "ADMIN";
  const [aberta, abrir] = useState(false);
  const conta = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberta) return;
    function fora(evento: PointerEvent) {
      if (!conta.current?.contains(evento.target as Node)) abrir(false);
    }
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberta]);

  const rotas = {
    pedidos: inicio(regiao), app: "/dashboard/app", recuperar: "/dashboard/recuperacao?op=" + regiao,
    cancelar: "/dashboard/es/cancelados",
  };
  return <header className="pa-barra">
    <div className="pa-topo">
      <Link href={inicio(regiao)} className="pa-logo" aria-label="abcMusic · Pedidos">
        <span><Icone nome="onda" tamanho={21} /></span><b>abc<em>Music</em></b>
      </Link>
      {admin && <nav className="pa-nav" aria-label="Painel">
        {(Object.keys(secoes) as Secao[]).map(s => (
          <Link key={s} href={rotas[s]} aria-current={ativa === s ? "page" : undefined}>
            <Icone nome={s} tamanho={20} />{secoes[s]}
          </Link>
        ))}
      </nav>}
      <div className="pa-pais" role="group" aria-label="Operação">
        {(["br", "es"] as const).map(r => aoTrocar
          ? <button key={r} aria-pressed={regiao === r} onClick={() => aoTrocar(r)}>{r.toUpperCase()}</button>
          : <Link key={r} href={inicio(r)} aria-current={regiao === r ? "true" : undefined}
              aria-label={`Pedidos ${r.toUpperCase()}`}>{r.toUpperCase()}</Link>)}
      </div>
      <div className="pa-conta" ref={conta} onKeyDown={e => { if (e.key === "Escape") abrir(false); }}>
        <button aria-label="Minha conta" aria-expanded={aberta} onClick={() => abrir(!aberta)}>{iniciais(data?.user?.name)}</button>
        {aberta && <div className="pa-pop">
          <strong>{data?.user?.name}</strong>
          <button onClick={() => signOut({ callbackUrl: "/login" })}><Icone nome="sair" />Sair</button>
        </div>}
      </div>
    </div>
  </header>;
}
