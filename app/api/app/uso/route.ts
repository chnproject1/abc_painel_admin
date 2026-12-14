import { NextRequest, NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { appBloqueado, emailLimpo } from "@/lib/app-auth"
import { prisma } from "@/lib/prisma"
import { registroDeUso } from "@/operacao/uso.mjs"

export const dynamic = "force-dynamic"

// O app identifica a conta pela sessão. Nenhum identificador de aparelho ou token de push é recebido.
export async function POST(req: NextRequest) {
  const bloqueio = appBloqueado(req)
  if (bloqueio) return bloqueio
  const b = await req.json().catch(() => null)
  const email = emailLimpo(b?.email)
  if (!email.includes("@")) return NextResponse.json({ ok: false }, { status: 400 })
  const conta = await prisma.appCliente.findUnique({
    where: { email }, select: { premium_status: true, premium_ate: true }
  })
  if (!conta) return NextResponse.json({ ok: false }, { status: 404 })
  const evento = conta.premium_status === "ativa" ? await prisma.appEvento.findFirst({
    where: { email, tipo: { in: ["assinou", "renovou"] } },
    select: { tipo:true, valor:true, detalhe:true }, orderBy: [{criado_em:"desc"},{id:"desc"}]
  }) : null
  const agora = new Date()
  const { dia, detalhe } = registroDeUso(conta, evento, b, agora)
  const ref = "uso:" + dia + ":" + createHash("sha256").update(email).digest("hex")
  await prisma.appEvento.upsert({
    where: { ref },
    create: { ref, tipo:"uso_dia", email, detalhe, valor: 0, criado_em: agora },
    // A data desta linha acompanha a última abertura no dia, inclusive quando a pessoa volta após comprar.
    update: { detalhe, criado_em: agora }
  })
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } })
}
