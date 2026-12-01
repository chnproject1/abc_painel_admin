import { NextRequest, NextResponse } from "next/server";
import { verificarToken } from "@/lib/app-link";
import { trocarCapa } from "@/lib/presentes";

/**
 * A DONA troca a foto direto na página personalizada (bot-pagina-musica),
 * pelo LINK DE EDIÇÃO (…/<uuid>?editar=<token>). Rota pública chamada pela
 * página (outro domínio, por isso o CORS): a credencial é o token assinado
 * com APP_CHAVE, que diz qual página pode ser trocada. Sem token válido, nada.
 *   POST { editar, foto_base64 } → { ok, cover_url }
 */
export const dynamic = "force-dynamic";
const MAX = 5 * 1024 * 1024;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type" };
const resp = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS });

export async function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }); }

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const d = verificarToken(String(b.editar || ""), "editar");
  if (!d || !/^[0-9a-f-]{20,}$/i.test(String(d.uuid || ""))) {
    await new Promise(r => setTimeout(r, 600));
    return resp({ error: "link_invalido" }, 401);
  }
  const foto = Buffer.from(String(b.foto_base64 || ""), "base64");
  if (!foto.length) return resp({ error: "sem_foto" }, 400);
  if (foto.length > MAX) return resp({ error: "foto_grande" }, 400);
  const r = await trocarCapa(d.uuid, foto);
  if (!r.ok) return resp({ error: r.erro }, r.erro === "nao_e_imagem" ? 400 : 502);
  return resp({ ok: true, cover_url: r.cover_url });
}
