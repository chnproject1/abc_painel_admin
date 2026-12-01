import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";

/**
 * Conta do cliente no app.
 *   GET  ?email=  → { existe, senha_hash?, premium? }   (o app confere a senha e o Premium)
 *   POST { email, senha_hash } → cria ou troca a senha
 * O app só chama o POST depois de validar o link assinado de "criar senha".
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const email = emailLimpo(req.nextUrl.searchParams.get("email"));
  if (!email) return NextResponse.json({ error: "email" }, { status: 400 });
  const c = await prisma.appCliente.findUnique({ where: { email } });
  if (!c) return NextResponse.json({ existe: false });
  return NextResponse.json({
    existe: true, senha_hash: c.senha_hash,
    /* abcPremium: o app decide o que mostrar (e confere na Stripe quando vence) */
    premium: { status: c.premium_status, ate: c.premium_ate, assinatura: c.stripe_assinatura },
  });
}

export async function POST(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const b = await req.json().catch(() => ({}));
  const email = emailLimpo(b.email);
  const senha_hash = String(b.senha_hash ?? "");
  if (!email || !/^scrypt\$/.test(senha_hash)) return NextResponse.json({ error: "dados" }, { status: 400 });
  await prisma.appCliente.upsert({ where: { email }, create: { email, senha_hash }, update: { senha_hash } });
  return NextResponse.json({ ok: true });
}
