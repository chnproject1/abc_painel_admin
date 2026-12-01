import { createHmac, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { uuidDoLink } from "@/lib/presentes";

/* ---------- tokens assinados com APP_CHAVE (mesmo formato do app) ---------- */
function assinarToken(dados: Record<string, unknown>, segundos: number): string | null {
  const chave = process.env.APP_CHAVE || "";
  if (chave.length < 32) return null;
  const corpo = Buffer.from(JSON.stringify({ ...dados, exp: Math.floor(Date.now() / 1000) + segundos })).toString("base64url");
  return `${corpo}.${createHmac("sha256", chave).update(corpo).digest("base64url")}`;
}
export function verificarToken(token: string, tipo: string): any | null {
  const chave = process.env.APP_CHAVE || "";
  const [corpo, sig] = String(token || "").split(".");
  if (chave.length < 32 || !corpo || !sig) return null;
  const certo = createHmac("sha256", chave).update(corpo).digest();
  const veio = Buffer.from(sig, "base64url");
  if (veio.length !== certo.length || !timingSafeEqual(veio, certo)) return null;
  try {
    const d = JSON.parse(Buffer.from(corpo, "base64url").toString());
    return d && d.tipo === tipo && d.exp > Date.now() / 1000 ? d : null;
  } catch { return null; }
}

/**
 * LINK DE EDIÇÃO da página personalizada: o link da página + ?editar=<token>.
 * Com ele (e só com ele) a página mostra "Cambiar la foto". É da DONA: vai no
 * app e no e-mail de entrega — quem recebe o presente ganha o link normal.
 * O token diz qual página (uuid); vale 1 ano.
 */
export function linkEdicaoPagina(linkPagina?: string | null): string | null {
  const uuid = uuidDoLink(linkPagina);
  if (!uuid || !linkPagina) return null;
  const t = assinarToken({ tipo: "editar", uuid }, 365 * 86400);
  return t ? `${String(linkPagina).split("?")[0]}?editar=${t}` : null;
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
