"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";

/* A casca do painel: a troca de operação no topo (Brasil · LATAM · App), que o
   app/dashboard/layout.tsx põe em todas as telas, e as abas em cápsula embaixo,
   que cada tela desenha dizendo qual está acesa. */

export type Operacao = "br" | "es" | "app";
export const RAIZ: Record<Operacao, string> = { br: "/dashboard", es: "/dashboard/es", app: "/dashboard/app" };
export const NOME_OP: Record<Operacao, string> = { br: "Brasil", es: "LATAM", app: "App" };

const ICONE: Record<string, React.ReactNode> = {
  resumo:    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  pedidos:   <path d="M4 7h16M4 12h16M4 17h10" />,
  mais:      <><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>,
  quiz:      <path d="M4 5h16l-6 7v6l-4 2v-8z" />,
  clientes:  <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" /></>,
  movimento: <path d="M4 7h16M4 12h16M4 17h10" />,
};
const ROTULO: Record<string, string> = { resumo: "Resumo", pedidos: "Pedidos", mais: "Mais", quiz: "Quiz V3", clientes: "Clientes", movimento: "Movimento" };
const ABAS: Record<Operacao, string[]> = { br: ["resumo", "pedidos", "mais"], es: ["resumo", "pedidos", "mais"], app: ["resumo", "quiz", "clientes", "movimento"] };

/* em que operação a tela está: a Recuperação serve as duas e diz qual pelo ?op= */
export function useOperacao(): Operacao {
  const caminho = usePathname() ?? "";
  const busca = useSearchParams();
  if (caminho.startsWith("/dashboard/app")) return "app";
  if (caminho.startsWith("/dashboard/es")) return "es";
  if (caminho.startsWith("/dashboard/recuperacao")) return busca.get("op") === "es" ? "es" : "br";
  return "br";
}

export function Topo() {
  const op = useOperacao();
  const { data: session } = useSession();
  const admin = (session?.user as any)?.role === "ADMIN";
  const ops: [Operacao, string][] = [["br", "🇧🇷 Brasil"], ["es", "🌎 LATAM"]];
  if (admin) ops.push(["app", "📱 App"]);
  return (
    <div className="cima">
      <nav className="seg">
        {ops.map(([k, rotulo]) => <Link key={k} href={RAIZ[k]} className={k === op ? "on" : ""}>{rotulo}</Link>)}
      </nav>
    </div>
  );
}

/* As abas de baixo. `ativa` vazia = tela de dentro (pedido, cliente, recuperação…): nenhuma acesa.
   Quem não é admin só tem a busca: fica sem o Resumo. */
export function Abas({ op, ativa }: { op: Operacao; ativa?: string }) {
  const { data: session } = useSession();
  const admin = (session?.user as any)?.role === "ADMIN";
  const abas = ABAS[op].filter((a) => admin || a !== "resumo");
  if (op === "app" && !admin) return null;   // o painel do app é só do admin
  return (
    <nav className="abas">
      {abas.map((a) => (
        <Link key={a} href={a === "resumo" ? RAIZ[op] : `${RAIZ[op]}?aba=${a}`} className={`aba${a === ativa ? " on" : ""}`}>
          <svg viewBox="0 0 24 24">{ICONE[a]}</svg>{ROTULO[a]}
        </Link>
      ))}
    </nav>
  );
}
