import { createHmac } from "crypto";
import { prisma } from "@/lib/prisma";

/* ---------- tokens assinados com APP_CHAVE (mesmo formato do app) ---------- */
function assinarToken(dados: Record<string, unknown>, segundos: number): string | null {
  const chave = process.env.APP_CHAVE || "";
  if (chave.length < 32) return null;
  const corpo = Buffer.from(JSON.stringify({ ...dados, exp: Math.floor(Date.now() / 1000) + segundos })).toString("base64url");
  return `${corpo}.${createHmac("sha256", chave).update(corpo).digest("base64url")}`;
}

/**
 * Link do APP (abcmusic-app, Netlify) de um pedido ES: abre "Crea tu contraseña"
 * com o e-mail já preenchido. O token é assinado com APP_CHAVE — o MESMO
 * formato de site/netlify/lib/seguranca.mjs (assinar) no repositório abc-app:
 *   base64url(JSON {tipo:'link', email, exp}) + '.' + HMAC-SHA256 base64url
 *
 * Gerado uma vez, quando o pedido fica pago, e guardado em PedidoEs.link_app
 * (o n8n lê pelo GET /api/es/checkout pra pôr no e-mail; o funil recebe na
 * resposta). Sem APP_CHAVE ou APP_URL no ambiente, não gera nada.
 */
const VALIDADE_DIAS = 90;

export function montarLinkApp(email: string): string | null {
  const chave = process.env.APP_CHAVE || "";
  const base = (process.env.APP_URL || "").replace(/\/$/, "");
  const e = String(email || "").trim().toLowerCase();
  if (chave.length < 32 || !base || !e.includes("@")) return null;
  const corpo = Buffer.from(JSON.stringify({ tipo: "link", email: e, exp: Math.floor(Date.now() / 1000) + VALIDADE_DIAS * 86400 })).toString("base64url");
  const sig = createHmac("sha256", chave).update(corpo).digest("base64url");
  return `${base}/crear?t=${corpo}.${sig}`;
}

/** Garante o link_app de um pedido pago. Idempotente: devolve o que já existe. */
export async function garantirLinkApp(id: string): Promise<string | null> {
  const p = await prisma.pedidoEs.findUnique({ where: { id }, select: { status: true, email: true, link_app: true } });
  if (!p || p.status !== "pago") return null;
  if (p.link_app) return p.link_app;
  const link = montarLinkApp(p.email);
  if (!link) return null;
  await prisma.pedidoEs.update({ where: { id }, data: { link_app: link } });
  return link;
}
