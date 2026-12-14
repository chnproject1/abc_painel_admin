"use client";
import PaginaPedido from "@/components/painel/PaginaPedido";
import PedidoEs from "@/components/painel/PedidoEs";

export default function Pagina() {
  return <PaginaPedido regiao="es" componente={PedidoEs} />;
}
