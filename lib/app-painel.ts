import { uuidDoLink } from "@/lib/presentes";
import { estadoLibro, type Libro } from "@/lib/libro";

/* O que as duas rotas do painel do app têm em comum:
   /api/es/app (a visão geral) e /api/es/app/cliente (a página de um cliente). */

export const arred = (v: number) => Math.round(v * 100) / 100;
export const soma = (l: { valor: number }[]) => arred(l.reduce((t, x) => t + x.valor, 0));

/* "MARIA LOPEZ" (como vem do cartão) → "Maria Lopez" */
export const nomeBonito = (v?: string | null) =>
  String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).slice(0, 60);

// Olhar somente o evento de assinatura/renovação mais recente, como no painel LATAM.
export function eventoDeTeste(e?: { tipo: string; valor: number; detalhe: string | null }) {
  return e?.tipo === "assinou" && e.valor === 0 && /gr[aá]tis|trial/i.test(e.detalhe || "");
}

type Conta = { premium_status: string | null; premium_ate: Date | null };
/* "vencido" = a conta diz ativa mas o mês pago acabou: a renovação ainda não foi confirmada */
export const estadoPremium = (c: Conta, agora: Date) =>
  c.premium_status === "ativa" ? (!c.premium_ate || c.premium_ate > agora ? "ativo" : "vencido") : c.premium_status === "cancelada" ? "cancelado" : null;
/* onde começa o mês da assinatura (o mesmo corte da cota de 15 canções, em /api/app/cancion) */
export function inicioDoMes(c: Conta, agora: Date): Date {
  if (!c.premium_ate) return new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1));
  const i = new Date(c.premium_ate);
  i.setUTCMonth(i.getUTCMonth() - 1);
  return i;
}

/* O plano da assinatura, pelo intervalo de cobrança que a Stripe usa (interval + interval_count).
   Quem informa é o quiz V3: ao assinar (create-assinatura) e na conferência de hora em hora
   (premium-situacao). Intervalo que não é nenhum dos três fica sem plano. */
export const PLANOS = ["semanal", "mensal", "trimestral"] as const;
export type Plano = (typeof PLANOS)[number];
export function planoDe(intervalo: unknown, cada: unknown): Plano | null {
  const n = Number(cada) || 1;
  if (intervalo === "week" && n === 1) return "semanal";
  if (intervalo === "month" && n === 1) return "mensal";
  if (intervalo === "month" && n === 3) return "trimestral";
  return null;
}

export const tipoCancao = (canal?: string | null) => (canal === "premium" ? "cancion_premium" : canal === "app" ? "cancion_app" : "cancion_quiz");

/* um extra pedido pelo app já foi entregue? O estado está no pedido dele (e o do livro, no Supabase) */
export const SEL_EXTRAS = { id: true, link_pagina: true, up_entrega_email: true, video: { select: { entrega_email: true } } } as const;
type PedidoDoExtra = { link_pagina: string | null; up_entrega_email: boolean; video: { entrega_email: boolean } | null };
export function extraEntregue(tipo: string, p: PedidoDoExtra | undefined, libros: Record<string, Libro>): boolean {
  if (!p) return false;
  if (tipo === "video") return !!p.video?.entrega_email;
  if (tipo === "estilo") return !!p.up_entrega_email;
  const l = libros[uuidDoLink(p.link_pagina)];
  return !!l && estadoLibro(l) === "pronto";
}
