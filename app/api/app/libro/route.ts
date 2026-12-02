import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appBloqueado, emailLimpo } from "@/lib/app-auth";
import { uuidDoLink } from "@/lib/presentes";
import { gerarToken, validarFotos, type Foto } from "@/lib/video";
import { dispararCartoonEs, ehCartoon } from "@/lib/video-es-producao";
import {
  LIBRO_FOTOS_MIN, LIBRO_FOTOS_MAX, temLibro, abrirLibro, estadoLibro, linkLibro,
  assinarEnvio, fotosNoAr, porFotos, completarLibro, type Libro,
} from "@/lib/libro";

/**
 * As FOTOS do livro da canção, enviadas pelo app (o livro é comprado em
 * /api/app/extra, produto "libro").
 *   POST { email, pedido_id, acao }   (x-app-secret)
 *     acao "estado"                    → { ok, estado: "fotos" | "criando" | "pronto", link, fotos_min, fotos_max }
 *     acao "subir", n                  → { ok, fotos: [{ path, url }] }   o app faz PUT de cada foto na `url`
 *     acao "fotos", fotos: [{path,w,h}] → { ok, estado, link, … }         as fotos entram e o livro é montado
 *     → { ok: false, motivo: "dados" | "nao_encontrado" | "sem_libro" | "sem_pagina" | "ja_enviadas"
 *                           | "quantidade" | "foto_faltando" | "erro" }
 *
 * COLOCOU, FICOU: as fotos entram UMA vez. Depois disso "subir" e "fotos"
 * respondem "ja_enviadas" — o cliente não troca foto nem texto (decisão do João,
 * 2026-12-02). Refazer é com a equipe, pela tela do pedido no painel (/api/es/trigger:
 * libro_textos e libro_fotos). As fotos valem também pro vídeo com letra que as esperava.
 * O e-mail vem da SESSÃO do app, nunca da tela.
 */
export const dynamic = "force-dynamic";

const nao = (motivo: string, status: number) => NextResponse.json({ ok: false, motivo, error: motivo }, { status });

export async function POST(req: NextRequest) {
  const bloq = appBloqueado(req); if (bloq) return bloq;
  const b = await req.json().catch(() => ({}));
  const email = emailLimpo(b.email);
  const id = String(b.pedido_id ?? "").slice(0, 200);
  const acao = String(b.acao ?? "estado");
  if (!email.includes("@") || !id || !["estado", "subir", "fotos"].includes(acao)) return nao("dados", 400);

  const p = await prisma.pedidoEs.findUnique({
    where: { id },
    select: { email: true, status: true, nome: true, letra: true, link_pagina: true, upsell: true, video: { select: { fotos: true, producao: true, opcoes: true } } },
  });
  if (!p || p.status !== "pago" || p.email.trim().toLowerCase() !== email) return nao("nao_encontrado", 404);
  if (!temLibro(p.upsell)) return nao("sem_libro", 404);
  const uuid = uuidDoLink(p.link_pagina);
  if (!uuid) return nao("sem_pagina", 409);

  /* o registro existe desde a compra; se a gravação falhou lá, é criado agora */
  const fotosDoVideo = Array.isArray(p.video?.fotos) ? (p.video.fotos as unknown as Foto[]) : [];
  const libro = await abrirLibro(uuid, gerarToken(), fotosDoVideo);
  if (!libro) return nao("erro", 502);
  const completar = () => void completarLibro(uuid, p.letra ?? "", p.nome);
  const resposta = (l: Libro) => NextResponse.json({
    ok: true, estado: estadoLibro(l), link: linkLibro(p.link_pagina ?? "", uuid),
    fotos_min: LIBRO_FOTOS_MIN, fotos_max: LIBRO_FOTOS_MAX,
  });

  if (acao === "estado") {
    if (estadoLibro(libro) === "criando") completar();
    return resposta(libro);
  }

  if (estadoLibro(libro) !== "fotos") return nao("ja_enviadas", 409);
  if (!libro.pasta) return nao("erro", 502);

  if (acao === "subir") {
    const n = Math.floor(Number(b.n));
    if (!(n >= LIBRO_FOTOS_MIN && n <= LIBRO_FOTOS_MAX)) return nao("quantidade", 400);
    try {
      return NextResponse.json({ ok: true, fotos: await assinarEnvio(libro.pasta, n) });
    } catch (e) {
      console.error("[app/libro] não assinou o envio:", id, String((e as Error)?.message ?? e));
      return nao("erro", 502);
    }
  }

  /* acao "fotos": só caminhos da pasta DESTE livro, na quantidade certa e já no Supabase */
  const v = validarFotos(b.fotos, libro.pasta);
  if (!v.ok || v.fotos.length < LIBRO_FOTOS_MIN) return nao("quantidade", 400);
  if (!(await fotosNoAr(v.fotos))) return nao("foto_faltando", 409);
  const comFotos = await porFotos(uuid, v.fotos);
  if (!comFotos) return nao("erro", 502);
  if (estadoLibro(comFotos) !== "pronto") completar();   // os textos ainda não saíram: gera agora, sem segurar a resposta
  /* o vídeo com letra desta canção ainda esperava as fotos: usa as mesmas e entra em produção
     (updateMany com o estado no where: se ele saiu da espera neste meio-tempo, não mexe) */
  if (p.video?.producao === "aguardando_fotos" && ehCartoon(p.video.opcoes)) {
    const r = await prisma.pedidoVideoEs.updateMany({
      where: { pedido_id: id, producao: "aguardando_fotos" },
      data: { fotos: comFotos.fotos as any, fotos_em: new Date(), producao: "fotos_enviadas" },
    }).catch(() => null);
    if (r?.count) void dispararCartoonEs(id);
  }
  return resposta(comFotos);
}
