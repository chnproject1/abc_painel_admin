import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";
import { uuidDoLink, trocarCapa } from "@/lib/presentes";

/**
 * O CLIENTE troca a foto de capa da página da música dele (pelo app).
 *   POST { email, pedido_id, foto_base64, cod? }   (x-app-secret)
 *   cod: código da tentativa, vai no nome da foto (ver trocarCapa)
 * O e-mail vem da SESSÃO do app (não da tela). Só troca se o pedido for
 * dessa pessoa e estiver pago. A foto chega reduzida pelo celular (JPG
 * ~1080 px); aqui confere que é imagem de verdade e o tamanho (até 5 MB).
 */
export const dynamic = "force-dynamic";
const MAX = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const b = await req.json().catch(() => ({}));
  const email = emailLimpo(b.email);
  const id = String(b.pedido_id || "").slice(0, 200);
  const foto = Buffer.from(String(b.foto_base64 || ""), "base64");
  if (!email || !id || !foto.length) return NextResponse.json({ error: "dados" }, { status: 400 });
  if (foto.length > MAX) return NextResponse.json({ error: "foto_grande" }, { status: 400 });

  const p = await prisma.pedidoEs.findUnique({ where: { id }, select: { email: true, status: true, link_pagina: true, link_basica: true } });
  if (!p || p.status !== "pago" || p.email.trim().toLowerCase() !== email) return NextResponse.json({ error: "nao_encontrado" }, { status: 404 });
  const uuid = uuidDoLink(p.link_pagina) || uuidDoLink(p.link_basica);
  if (!uuid) return NextResponse.json({ error: "sem_pagina" }, { status: 409 });

  const r = await trocarCapa(uuid, foto, String(b.cod || ""));
  if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.erro === "nao_e_imagem" ? 400 : 502 });
  return NextResponse.json({ ok: true, cover_url: r.cover_url });
}
