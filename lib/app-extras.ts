import { prisma } from "@/lib/prisma";
import { liberacoes, type OfertasEs } from "@/lib/es-ofertas";
import { LIBRO_PRODUTO, temLibro } from "@/lib/libro";

/**
 * Extras de uma música pedidos PELO APP: o vídeo com a letra, a mesma canção
 * em outro ritmo e o livro da canção (lib/libro.ts). Regras num lugar só — a rota que grava (/api/app/extra) e a
 * que lista as músicas (/api/app/musicas) usam as mesmas.
 *
 * Um de cada por música: são os espaços que o pedido já tem (o vídeo em
 * PedidoVideoEs, o ritmo nas colunas da "música 2", o livro na linha da página
 * no Supabase). Não contam na cota de 15
 * canções do abcPremium.
 *
 * No registro bruto (`upsell`) entram com NOME PRÓPRIO, pra o painel saber que
 * vieram do app e não do funil.
 */
export const PRODUTO_APP = { video: "video_app", estilo: "estilo_app", libro: LIBRO_PRODUTO } as const;
export type ExtraApp = keyof typeof PRODUTO_APP;

/** Os mesmos estilos que o funil oferece no "estilo extra" (QUIZ ES V3, ESTILOS_EXTRA). */
export const ESTILOS_EXTRA = ["Balada", "Pop latino", "Reguetón", "Bachata", "Regional mexicano", "Cumbia",
  "Salsa", "Rock en español", "Acústica", "Bolero", "Cristiana", "Rap / Hip-Hop"];

type PedidoExtras = OfertasEs & { link_audio?: string | null; video?: unknown | null };

/** O que ainda dá pra pedir nesta música (só depois de a música principal ser entregue). */
export function podePedir(p: PedidoExtras): Record<ExtraApp, boolean> {
  const lib = liberacoes(p);
  const entregue = Boolean(p.link_audio);
  return {
    // qualquer vídeo já ligado ao pedido (com letra ou o antigo, de fotos) ocupa o espaço
    video: entregue && !p.video && !lib.video_cartoon && !lib.video,
    // o 2º produto do funil antigo (vídeo de fotos) usa as mesmas colunas do estilo
    estilo: entregue && !lib.estilo && !lib.video && p.up2_status !== "pago" && !p.estilo2,
    libro: entregue && !temLibro(p.upsell),
  };
}

/** abcPremium ativo: a mesma regra do app (eu.mjs) e da música incluída (/api/app/cancion). */
export async function premiumAtivo(email: string): Promise<boolean> {
  const c = await prisma.appCliente.findUnique({ where: { email }, select: { premium_status: true, premium_ate: true } });
  return !!c && c.premium_status === "ativa" && (!c.premium_ate || c.premium_ate > new Date());
}

/** Acrescenta um item a uma lista separada por vírgula ('a,b' + 'c' → 'a,b,c'). */
export const anexar = (lista: string | null | undefined, item: string) =>
  [...String(lista ?? "").split(",").map((s) => s.trim()).filter(Boolean), item].join(",");
