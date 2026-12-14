"use client";
import { useParams, useRouter } from "next/navigation";
import { useRef } from "react";
import type { Regiao } from "@/lib/painel/pedidos";
import { inicio } from "./Navegacao";
import type { PropsPedido } from "./usePedido";

export default function PaginaPedido({ regiao, componente: Ficha }: {
  regiao: Regiao; componente: React.ComponentType<PropsPedido>;
}) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const proteger = useRef(() => true);
  const voltar = () => {
    if (!proteger.current()) return;
    if (window.history.length > 1 && document.referrer.startsWith(location.origin + "/")) router.back();
    else router.push(inicio(regiao));
  };
  return <div className="pa-avulsa">
    <Ficha key={id} id={decodeURIComponent(id)} onClose={voltar} proteger={proteger} />
  </div>;
}
