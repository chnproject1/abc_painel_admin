import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";
import { registrar } from "@/lib/app-registro";
import { planoDe } from "@/lib/app-painel";

/**
 * abcPremium (assinatura do app). Quem chama: o funil (upsell de recorrência,
 * depois de criar a assinatura na Stripe).
 *   POST { email, status: 'ativa'|'cancelada', ate: ISO, assinatura?: 'sub_…', cliente?: 'cus_…',
 *          evento?: 'assinou'|'cancelou' (cancelou = desativou pelo app; segue ativa até `ate`), valor?: US$, detalhe?: 'funil · 249.00 MXN', ref?: 'in_…',
 *          intervalo?: 'week'|'month', cada?: 1|3 }
 * Cria a conta do app se ainda não existir (sem senha: ela cria pelo link).
 * `intervalo` + `cada` (de quanto em quanto a Stripe cobra) viram o plano da conta:
 * semanal, mensal ou trimestral.
 * Com `evento`, entra também no registro do app (lib/app-registro.ts) — é o que o
 * painel /dashboard/app conta como assinatura nova, com data e valor.
 *
 * RENOVAÇÃO e CANCELAMENTO não chegam por aqui: quem confere na Stripe, de hora em
 * hora, é /api/app/premium/conferir.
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
  const plano = planoDe(b.intervalo, b.cada);
  if (plano) dados.premium_plano = plano;
  await prisma.appCliente.upsert({ where: { email }, create: { email, ...dados }, update: dados });
  if (b.evento === "assinou" && status === "ativa") {
    await registrar({ email, tipo: "assinou", valor: Number(b.valor), detalhe: b.detalhe, ref: b.ref || b.assinatura });
  }
  /* "Desactivar abcPremium" no Perfil do app: a conta segue ativa até `ate` (a Stripe só não renova).
     A mesma ref da conferência de hora em hora: o cancelamento entra no registro uma vez só. */
  if (b.evento === "cancelou" && b.assinatura) {
    await registrar({ email, tipo: "cancelou", detalhe: b.detalhe, ref: String(b.assinatura) + ":cancelou" });
  }
  return NextResponse.json({ ok: true });
}
