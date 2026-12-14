"use client";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { Regiao } from "@/lib/painel/pedidos";
import { inicio } from "./Navegacao";
import Janela from "./Janela";

const loading = () => <p className="pa-vazio" role="status">Carregando pedido…</p>;
const PedidoEs = dynamic(() => import("./PedidoEs"), { loading });
const PedidoBr = dynamic(() => import("./PedidoBr"), { loading });

type Pedido = { id: string; regiao: Regiao };
type Consulta = { aberto: boolean; revisao: number; abrir: (p: Pedido) => void };
const Contexto = createContext<Consulta | null>(null);

export function useConsultaPedido() {
  const consulta = useContext(Contexto);
  if (!consulta) throw new Error("Consulta de pedidos fora do painel");
  return consulta;
}

export function LinkPedido({ id, regiao, ...props }: Pedido & Omit<ComponentProps<"a">, "href" | "onClick" | "id">) {
  const { abrir } = useConsultaPedido();
  return <a {...props} href={`${inicio(regiao)}/pedido/${encodeURIComponent(id)}`}
    aria-haspopup="dialog" onClick={e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      abrir({ id, regiao });
    }} />;
}

// Manter a tela de origem montada preserva filtros, rolagem e e-mails em edição.
// A ficha ocupa uma entrada no histórico para o Voltar do celular também fechá-la.
function Consulta({ children }: { children: ReactNode }) {
  const [pedido, definir] = useState<Pedido | null>(null);
  const [revisao, atualizar] = useState(0);
  const proteger = useRef(() => true);
  const Ficha = pedido?.regiao === "es" ? PedidoEs : PedidoBr;

  useEffect(() => {
    function navegar() {
      const destino: Pedido | undefined = window.history.state?.pedidoPainel;
      const proximo = destino?.id && (destino.regiao === "br" || destino.regiao === "es") ? destino : null;
      if (pedido && !proteger.current()) {
        window.history.pushState({ pedidoPainel: pedido }, "", window.location.href);
        return;
      }
      if (pedido && !proximo) atualizar(n => n + 1);
      proteger.current = () => true;
      definir(proximo);
    }
    window.addEventListener("popstate", navegar);
    return () => window.removeEventListener("popstate", navegar);
  }, [pedido]);

  function abrir(p: Pedido) {
    proteger.current = () => true;
    window.history.pushState({ pedidoPainel: p }, "", window.location.href);
    definir(p);
  }

  function fechar() {
    if (window.history.state?.pedidoPainel) window.history.back();
    else if (proteger.current()) { definir(null); atualizar(n => n + 1); }
  }

  return <Contexto.Provider value={{ aberto: !!pedido, revisao, abrir }}>
    {children}
    {pedido && <Janela titulo="Detalhes do pedido" ficha fechar={fechar}>
      <Ficha key={pedido.id} id={pedido.id} onClose={fechar} proteger={proteger} />
    </Janela>}
  </Contexto.Provider>;
}

export default function ConsultaPedido({ children }: { children: ReactNode }) {
  const { data, status } = useSession();
  const cargo = (data?.user as { role?: string })?.role;
  return <Consulta key={`${status}-${cargo}-${data?.user?.email || data?.user?.name}`}>{children}</Consulta>;
}
