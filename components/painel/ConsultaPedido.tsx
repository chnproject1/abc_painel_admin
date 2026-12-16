"use client";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { caminhoPedido, type Regiao } from "@/lib/painel/pedidos";
import type { PropsPedido } from "./usePedido";

const loading = () => <p className="pa-vazio" role="status">Carregando pedido…</p>;
const PedidoEs = dynamic(() => import("./PedidoEs"), { loading });
const PedidoBr = dynamic(() => import("./PedidoBr"), { loading });

type Pedido = { id: string; regiao: Regiao };
const telaAmpla = () => window.matchMedia("(min-width: 850px)");
function observarTela(mudou: () => void) {
  const media = telaAmpla();
  media.addEventListener("change", mudou);
  return () => media.removeEventListener("change", mudou);
}

type Consulta = { aberto: boolean; computador: boolean; revisao: number; abrir: (p: Pedido) => void };
const Contexto = createContext<Consulta | null>(null);

export function useConsultaPedido() {
  const consulta = useContext(Contexto);
  if (!consulta) throw new Error("Consulta de pedidos fora do painel");
  return consulta;
}

export function LinkPedido({ id, regiao, ...props }: Pedido & Omit<ComponentProps<"a">, "href" | "onClick" | "id">) {
  const { abrir } = useConsultaPedido();
  return <a {...props} href={caminhoPedido(id)} onClick={e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    abrir({ id, regiao });
  }} />;
}

export function DetalhePedido({ regiao, ...props }: PropsPedido & { regiao: Regiao }) {
  const Ficha = regiao === "es" ? PedidoEs : PedidoBr;
  return <Ficha key={props.id} {...props} />;
}

// Manter a tela de origem montada preserva filtros, rolagem e e-mails em edição.
// A ficha ocupa uma entrada no histórico para o Voltar do celular também fechá-la.
function Consulta({ children }: { children: ReactNode }) {
  const [pedido, definir] = useState<Pedido | null>(null);
  const [revisao, atualizar] = useState(0);
  const proteger = useRef(() => true);
  const computador = useSyncExternalStore(observarTela, () => telaAmpla().matches, () => false);
  const origem = useRef<{ y: number; foco: HTMLElement | null } | null>(null);

  useLayoutEffect(() => {
    if (pedido) {
      window.scrollTo(0, 0);
    } else if (origem.current) {
      origem.current.foco?.focus({ preventScroll: true });
      window.scrollTo(0, origem.current.y);
      origem.current = null;
    }
  }, [pedido]);

  useEffect(() => {
    function navegar() {
      const destino: Pedido | undefined = window.history.state?.pedidoPainel;
      const proximo = destino?.id && (destino.regiao === "br" || destino.regiao === "es") ? destino : null;
      if (pedido && !proteger.current()) {
        window.history.pushState({ pedidoPainel: pedido }, "", caminhoPedido(pedido.id));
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
    origem.current = { y: window.scrollY, foco: document.activeElement instanceof HTMLElement ? document.activeElement : null };
    proteger.current = () => true;
    window.history.pushState({ pedidoPainel: p }, "", caminhoPedido(p.id));
    definir(p);
  }

  function fechar() {
    if (window.history.state?.pedidoPainel) window.history.back();
    else if (proteger.current()) { definir(null); atualizar(n => n + 1); }
  }

  return <Contexto.Provider value={{ aberto: !!pedido, computador, revisao, abrir }}>
    <div hidden={!!pedido}>{children}</div>
    {pedido && <main className="pa-avulsa">
      <DetalhePedido {...pedido} onClose={fechar} proteger={proteger} />
    </main>}
  </Contexto.Provider>;
}

export default function ConsultaPedido({ children }: { children: ReactNode }) {
  const { data, status } = useSession();
  const cargo = (data?.user as { role?: string })?.role;
  return <Consulta key={`${status}-${cargo}-${data?.user?.email || data?.user?.name}`}>{children}</Consulta>;
}
