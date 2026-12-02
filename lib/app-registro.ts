import { prisma } from "@/lib/prisma";

/**
 * Registro do app (tabela AppEvento): a assinatura abcPremium e os extras pedidos
 * pelo app, com data e valor — o que o painel /dashboard/app mostra dia a dia.
 * As canções não passam por aqui: já são PedidoEs com canal "app" ou "premium".
 *
 * NUNCA lança: se a gravação falhar (tabela ainda sem o SQL, banco fora), a rota
 * que chamou segue igual — o registro é lastro, não pode parar venda nem produção.
 * `ref` = a cobrança na Stripe: o mesmo aviso chegando duas vezes grava uma vez só.
 */
export type TipoEvento = "assinou" | "renovou" | "cancelou" | "video" | "estilo" | "libro";
export const TIPOS_EVENTO: TipoEvento[] = ["assinou", "renovou", "cancelou", "video", "estilo", "libro"];

export async function registrar(e: { email: string; tipo: TipoEvento; valor?: number | null; detalhe?: string | null; pedido_id?: string | null; ref?: string | null }): Promise<void> {
  try {
    const valor = Number(e.valor);
    const dados = {
      email: e.email.trim().toLowerCase(), tipo: e.tipo,
      valor: Number.isFinite(valor) && valor > 0 ? Math.round(valor * 100) / 100 : 0,
      detalhe: e.detalhe ? String(e.detalhe).slice(0, 200) : null,
      pedido_id: e.pedido_id ? String(e.pedido_id).slice(0, 200) : null,
    };
    const ref = e.ref ? String(e.ref).slice(0, 200) : null;
    if (ref) await prisma.appEvento.upsert({ where: { ref }, create: { ...dados, ref }, update: {} });
    else await prisma.appEvento.create({ data: dados });
  } catch (err: any) {
    console.error("[app/registro] não gravou:", e.tipo, e.pedido_id ?? "", err?.message ?? err);
  }
}
