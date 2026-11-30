import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";

/**
 * Confere o login do PAINEL (tabela Usuario, senha em bcrypt) para páginas
 * de fora do portal — hoje o live-panel da V3 (função /api/live-panel na
 * Netlify). Só ADMIN entra. Exige o header x-app-secret (APP_SECRET).
 *   POST { email, senha } → { ok: true, nome } | 401
 */
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const b = await req.json().catch(() => ({}));
  const email = emailLimpo(b.email);
  const senha = String(b.senha ?? "").slice(0, 200);
  const u = email ? await prisma.usuario.findFirst({ where: { email: { equals: email, mode: "insensitive" }, ativo: true } }) : null;
  const ok = !!u && u.role === "ADMIN" && (await bcrypt.compare(senha, u.senha));
  if (!ok) {
    await new Promise(r => setTimeout(r, 700));   // atrapalha quem tenta adivinhar
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  return NextResponse.json({ ok: true, nome: u!.nome });
}
