import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { corrigirEmail } from "@/lib/email-corrigir";

/**
 * Pedidos pagos que viraram "contato inválido" (e-mail voltou ou cancelado à mão).
 *   GET  /api/es/cancelados              → lista, cada um com a cor:
 *        vermelho = reenviado por aqui e o e-mail voltou de novo
 *        branco   = cancelado, ainda não reenviado
 *        amarelo  = reenviado, entrega ainda saindo
 *        verde    = reenviado e entregue (some da lista 24 h depois do reenvio)
 *   POST /api/es/cancelados { id, email } → corrige o e-mail, volta pra pago e zera as entregas;
 *                                           a tela dispara o envio pelo e-mail de suporte em seguida
 */
async function admin() {
  const session = await getServerSession(authOptions);
  return (session?.user as any)?.role === "ADMIN";
}

const ORDEM = { vermelho: 0, branco: 1, amarelo: 2, verde: 3 } as const;

export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const ontem = new Date(Date.now() - 24 * 3600 * 1000);
  const lista = await prisma.pedidoEs.findMany({
    where: {
      gerou_musica: true,
      OR: [
        { status: "cancelado" },
        { status: "pago", reenvio_cancelado_em: { gte: ontem } },
      ],
    },
    select: { id: true, nome: true, email: true, status: true, entrega_email: true, atualizado_em: true, reenvio_cancelado_em: true },
    orderBy: { atualizado_em: "desc" },
    take: 300,
  });
  const pedidos = lista
    .map((p) => ({
      ...p,
      cor: p.status === "cancelado"
        ? (p.reenvio_cancelado_em ? "vermelho" : "branco")
        : (p.entrega_email ? "verde" : "amarelo"),
    }))
    .sort((a, b) => ORDEM[a.cor as keyof typeof ORDEM] - ORDEM[b.cor as keyof typeof ORDEM]);
  return NextResponse.json({ pedidos });
}

export async function POST(req: NextRequest) {
  if (!(await admin())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const id = String(b.id || "");
  const email = corrigirEmail(b.email);
  if (!id || !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email)) return NextResponse.json({ error: "E-mail inválido" }, { status: 400 });
  await prisma.pedidoEs.update({
    where: { id },
    data: { email, status: "pago", entrega_email: false, pagina_entrega_email: false, up_entrega_email: false, reenvio_cancelado_em: new Date() },
  });
  await prisma.pedidoVideoEs.updateMany({ where: { pedido_id: id }, data: { entrega_email: false } });
  return NextResponse.json({ ok: true, email });
}
