import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import PaginaPedido from "@/components/painel/PaginaPedido";
import { authOptions } from "@/lib/auth";
import { caminhoPedido } from "@/lib/painel/pedidos";
import { prisma } from "@/lib/prisma";

export default async function PedidoPorId({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!await getServerSession(authOptions)) {
    redirect(`/login?callbackUrl=${encodeURIComponent(caminhoPedido(id))}`);
  }

  // Um link colado não informa a operação. A ficha continua consultando a API
  // da região, que só devolve os campos permitidos para o perfil conectado.
  const consulta = { where: { id }, select: { id: true } };
  const [es, br] = await Promise.all([
    prisma.pedidoEs.findUnique(consulta),
    prisma.pedido.findUnique(consulta),
  ]);
  if (es && br) {
    const codigo = encodeURIComponent(id);
    return <main className="pa-vazio">
      <h1>Este ID existe nas duas operações. Qual pedido quer abrir?</h1>
      <div className="pa-botoes">
        <a className="pa-btn" href={`/dashboard/es/pedido/${codigo}`}>Pedido ES</a>
        <a className="pa-btn" href={`/dashboard/pedido/${codigo}`}>Pedido BR</a>
      </div>
    </main>;
  }
  if (!es && !br) return <main className="pa-vazio">
    <h1>Pedido não encontrado. Confira o ID no endereço.</h1>
    <div className="pa-botoes">
      <a className="pa-btn" href="/dashboard/es">Pedidos ES</a>
      <a className="pa-btn" href="/dashboard">Pedidos BR</a>
    </div>
  </main>;
  return <PaginaPedido regiao={es ? "es" : "br"} id={id} />;
}
