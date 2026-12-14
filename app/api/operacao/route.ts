import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { painel, quiz } from "@/operacao/fontes.mjs"
import { intervalo } from "@/operacao/metricas.mjs"

export const dynamic = "force-dynamic"
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return new NextResponse(null, { status: 401 })
  if ((session.user as {role?:string})?.role !== "ADMIN") return new NextResponse(null, { status: 403 })
  try {
    const p = req.nextUrl.searchParams
    const data = p.has("quiz") ? await quiz(intervalo(p)) : await painel(prisma,p)
    return NextResponse.json(data,{headers:{"Cache-Control":"private, no-store"}})
  } catch (e) {
    return new NextResponse(null,{status:e instanceof RangeError ? 400 : 503})
  }
}
