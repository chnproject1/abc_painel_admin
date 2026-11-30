import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";

/**
 * Rotas /api/app/* (o app dos clientes, abcmusic-app na Netlify).
 * Diferente das outras rotas do funil, aqui o segredo é OBRIGATÓRIO:
 * sem APP_SECRET no ambiente a rota recusa tudo (dados de cliente).
 */
export function appBloqueado(req: NextRequest): NextResponse | null {
  const esperado = process.env.APP_SECRET || "";
  const veio = req.headers.get("x-app-secret") || "";
  const ok = esperado.length >= 16 && veio.length === esperado.length &&
    timingSafeEqual(Buffer.from(veio), Buffer.from(esperado));
  return ok ? null : NextResponse.json({ error: "nao autorizado" }, { status: 401 });
}

export const emailLimpo = (v: unknown) => String(v ?? "").trim().toLowerCase().slice(0, 200);
