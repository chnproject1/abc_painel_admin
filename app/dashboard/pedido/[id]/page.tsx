"use client";
import PaginaPedido from "@/components/painel/PaginaPedido";
import PedidoBr from "@/components/painel/PedidoBr";

export default function Pagina() {
  return <PaginaPedido regiao="br" componente={PedidoBr} />;
}
