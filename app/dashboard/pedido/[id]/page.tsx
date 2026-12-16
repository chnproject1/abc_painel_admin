import PaginaPedido from "@/components/painel/PaginaPedido";

export default async function Pagina({ params }: { params: Promise<{ id: string }> }) {
  return <PaginaPedido regiao="br" id={(await params).id} />;
}
