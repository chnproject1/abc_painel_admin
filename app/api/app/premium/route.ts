import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";

/**
 * abcPremium (assinatura do app). Quem chama: o funil (upsell de recorrência,
 * depois de criar a assinatura na Stripe) e o app (quando assina pelo Perfil,
 * ou quando confere na Stripe que renovou/cancelou).
 *   POST { email, status: 'ativa'|'cancelada', ate: ISO, assinatura?: 'sub_…', cliente?: 'cus_…' }
 * Cria a conta do app se ainda não existir (sem senha: ela cria pelo link).
 */
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const b = await req.json().catch(() => ({}));
  const email = emailLimpo(b.email);
  const status = b.status === "cancelada" ? "cancelada" : b.status === "ativa" ? "ativa" : "";
  const ate = b.ate ? new Date(b.ate) : null;
  if (!email.includes("@") || !status || (ate && isNaN(+ate))) return NextResponse.json({ error: "dados" }, { status: 400 });
  const dados: any = { premium_status: status, premium_ate: ate };
  if (b.assinatura) dados.stripe_assinatura = String(b.assinatura).slice(0, 100);
  if (b.cliente) dados.stripe_cliente = String(b.cliente).slice(0, 100);
  await prisma.appCliente.upsert({ where: { email }, create: { email, ...dados }, update: dados });
  return NextResponse.json({ ok: true });
}
