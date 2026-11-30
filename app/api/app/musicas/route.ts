import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";

/**
 * As músicas do cliente no app: os pedidos ES pagos com esse e-mail.
 *   GET ?email= → { musicas: [{ id, para, estilo, letra, audio, pagina, pronta, data }] }
 * Pedido pago ainda sem áudio aparece como "en producción" (pronta: false).
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const email = emailLimpo(req.nextUrl.searchParams.get("email"));
  if (!email) return NextResponse.json({ error: "email" }, { status: 400 });
  const pedidos = await prisma.pedidoEs.findMany({
    where: { email: { equals: email, mode: "insensitive" }, status: "pago" },
    orderBy: { criado_em: "desc" },
    take: 50,
    select: { id: true, nome: true, estilo: true, letra: true, link_audio: true, link_pagina: true, gerou_musica: true, data_pedido: true, criado_em: true },
  });
  return NextResponse.json({
    musicas: pedidos.map(p => ({
      id: p.id, para: p.nome, estilo: p.estilo || "", letra: p.letra || "",
      audio: p.link_audio || "", pagina: p.link_pagina || "",
      pronta: Boolean(p.link_audio),
      data: (p.data_pedido || p.criado_em).toISOString(),
    })),
  });
}
