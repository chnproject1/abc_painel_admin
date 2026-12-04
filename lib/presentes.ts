/**
 * Página personalizada (tabela `presentes` no Supabase, lida pela página pelo
 * uuid que fecha o link). Usado pelo app: capa atual e troca de capa.
 * Mesma lógica de /api/es/pedido/[id]/capa (painel), num lugar só.
 */
export const SUPA = (process.env.SUPABASE_PUBLIC_URL || "https://baltzukuszagxcgkfrpi.supabase.co").replace(/\/$/, "");
export const chave = () => process.env.SUPABASE_SERVICE_KEY || "";
export const auth = () => ({ apikey: chave(), Authorization: `Bearer ${chave()}` });

export function uuidDoLink(link?: string | null): string {
  const u = String(link || "").split("?")[0].replace(/\/+$/, "").split("/").pop() || "";
  return /^[0-9a-f-]{20,}$/i.test(u) ? u : "";
}

/** cover_url de várias páginas de uma vez: { uuid: cover_url } */
export async function capasDe(uuids: string[]): Promise<Record<string, string>> {
  const lista = uuids.filter(Boolean);
  if (!lista.length || !chave()) return {};
  try {
    const r = await fetch(`${SUPA}/rest/v1/presentes?select=uuid,cover_url&uuid=in.(${lista.map(encodeURIComponent).join(",")})`,
      { headers: auth(), signal: AbortSignal.timeout(4000) });
    const linhas = r.ok ? await r.json() : [];
    return Object.fromEntries((linhas as any[]).map(l => [l.uuid, l.cover_url || ""]));
  } catch { return {}; }
}

/* Confere pelos primeiros bytes que é mesmo uma imagem (não só pelo tipo declarado) */
export function tipoDaImagem(b: Buffer): "jpg" | "png" | "webp" | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "webp";
  return null;
}

/** Sobe a foto (nome novo: o navegador não fica com a capa antiga em cache) e troca o cover_url.
 *  `cod`: código que o app gera a cada "Guardar" e que vai no nome do arquivo. Se a resposta
 *  se perder, o app relê a conta e só aceita a capa com o código DELE (não a de uma tentativa
 *  anterior que terminou de gravar depois — 2026-12-04). */
export async function trocarCapa(uuid: string, foto: Buffer, cod = ""): Promise<{ ok: true; cover_url: string } | { ok: false; erro: string }> {
  if (!chave()) return { ok: false, erro: "SUPABASE_SERVICE_KEY ausente" };
  const ext = tipoDaImagem(foto);
  if (!ext) return { ok: false, erro: "nao_e_imagem" };
  const tipo = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" }[ext];
  const caminho = `capas/${uuid}-${Date.now()}${/^[a-z0-9]{6,12}$/.test(cod) ? "-" + cod : ""}.${ext}`;
  /* Cada passo tem o SEU tempo-limite e o SEU nome no erro. O app espera 8 s pela resposta
     toda: sem isto, um Supabase lento deixava o pedido pendurado e o app só via "tempo
     esgotado", sem dizer se parou no envio da foto ou na troca do endereço (2026-12-01). */
  const t0 = Date.now();
  const up = await fetch(`${SUPA}/storage/v1/object/musicas/${caminho}`, {
    method: "POST", headers: { ...auth(), "Content-Type": tipo, "x-upsert": "true" }, body: new Uint8Array(foto),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  const tUp = Date.now() - t0;
  if (!up) { console.error(`[capa] envio da foto não respondeu em ${tUp} ms (${foto.length} bytes)`); return { ok: false, erro: "upload tempo" }; }
  if (!up.ok) return { ok: false, erro: `upload ${up.status}` };
  const cover_url = `${SUPA}/storage/v1/object/public/musicas/${caminho}`;
  const r = await fetch(`${SUPA}/rest/v1/presentes?uuid=eq.${encodeURIComponent(uuid)}`, {
    method: "PATCH", headers: { ...auth(), "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({ cover_url }), signal: AbortSignal.timeout(2500),
  }).catch(() => null);
  console.log(`[capa] foto ${foto.length} bytes · envio ${tUp} ms · página ${Date.now() - t0 - tUp} ms`);
  if (!r) return { ok: false, erro: "pagina tempo" };
  const linhas = r.ok ? await r.json().catch(() => []) : [];
  if (!r.ok || !Array.isArray(linhas) || !linhas.length) return { ok: false, erro: `pagina ${r.status}` };
  return { ok: true, cover_url };
}
