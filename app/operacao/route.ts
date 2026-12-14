import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { redirect } from "next/navigation"
import { readFile } from "node:fs/promises"
import path from "node:path"

export const dynamic = "force-dynamic"
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) redirect("/login")
  if ((session.user as {role?:string})?.role !== "ADMIN") redirect("/dashboard")
  const html = await readFile(path.join(process.cwd(),"public","operacao","index.html"),"utf8")
  return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY"}})
}
