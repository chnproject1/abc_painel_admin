import { SUPA, auth, chave } from "@/lib/presentes";
import type { Foto } from "@/lib/video";

/**
 * LIVRO DA CANÇÃO (ES): um álbum com as fotos do cliente e textos tirados da
 * letra, com a canção tocando. Vendido pelo app, como extra da música.
 *
 * Tudo do livro mora numa coluna só — `libro` (jsonb) da tabela `presentes` do
 * Supabase, a mesma linha que a página da canção lê. O banco do portal não tem
 * nada do livro: a VENDA fica em `upsell` (nome próprio, LIBRO_PRODUTO), como
 * os outros extras do app.
 *
 *   { pasta, fotos, dedicatoria, textos, paginas, criado_em }
 *     pasta   — onde as fotos do livro sobem: fotos/<pasta>/<n>.jpg
 *     fotos   — [{path, w, h, ordem}] as fotos do cliente, sempre na pasta do livro
 *               (as do vídeo, se já existiam, são COPIADAS pra cá)
 *     textos  — [{titulo, texto}] de 4 a 6, escritos pela IA a partir da letra
 *     paginas — o livro montado; é isto (e a dedicatória) que a página lê
 *               (abc-music-player-es/libro.php)
 *     ritmo, outra — só quando a canção tem a versão em OUTRO RITMO pronta: o ritmo da
 *               original e { ritmo, audio, pagina } da outra. O livro é um só (mesmas fotos
 *               e textos); a versão que toca vai FIXA NO LINK — <link do livro>?v=2 toca a
 *               outra — e quem escolhe é quem comprou, no app, ao abrir o livro. Quem recebe
 *               o link não troca nada (decisão do João, 2026-12-02: sem seletor na página).
 *               Estão aqui porque as duas páginas não têm nada em comum no Supabase que as
 *               ligue: a página do livro não acharia sozinha o áudio da outra versão.
 *
 * Estado, deduzido: sem fotos = "fotos" (esperando o cliente) · com fotos e
 * ainda sem páginas = "criando" (faltam os textos) · com páginas = "pronto".
 *
 * COLOCOU, FICOU (decisão do João, 2026-12-02): depois que as fotos entram, o
 * cliente não troca foto nem texto. Refazer é com a equipe, pela tela do pedido
 * no painel: refazerTextos (mantém as fotos) e pedirFotosDeNovo.
 *
 * FOTOS COMPARTILHADAS COM O VÍDEO — vale o que a pessoa enviar primeiro:
 *   o vídeo já tem fotos e o livro é comprado  → abrirLibro copia
 *   o livro espera e as fotos chegam pelo vídeo → fotosDoVideoParaLibro copia
 *   o livro já tem fotos e o vídeo é pedido     → o vídeo nasce com elas (/api/app/extra)
 *   o vídeo espera e as fotos chegam pelo livro → /api/app/libro entrega ao vídeo
 * Do vídeo pro livro é sempre CÓPIA: a pasta do vídeo é o token dele (a chave das
 * páginas de fotos e do vídeo), e a página do livro é pública — não pode mostrá-lo.
 */
export const LIBRO_PRODUTO = "libro_app";
export const LIBRO_FOTOS_MIN = 4;
export const LIBRO_FOTOS_MAX = 15;
const TEXTOS_MIN = 4, TEXTOS_MAX = 6;

export type TextoLibro = { titulo: string; texto: string };
export type PaginaLibro = { foto: string; margem?: true } | TextoLibro;
export type OutraVersao = { ritmo: string; audio: string; pagina: string };
export type Libro = { pasta: string; fotos: Foto[]; dedicatoria: string; textos: TextoLibro[]; paginas: PaginaLibro[]; criado_em: string; ritmo?: string; outra?: OutraVersao | null };
export type EstadoLibro = "fotos" | "criando" | "pronto";

const lista = (v: unknown) => (Array.isArray(v) ? v : []);
const normal = (l: any): Libro | null => (l && typeof l === "object" ? {
  pasta: String(l.pasta ?? ""), fotos: lista(l.fotos), dedicatoria: String(l.dedicatoria ?? ""),
  textos: lista(l.textos), paginas: lista(l.paginas), criado_em: String(l.criado_em ?? ""),
  ...(l.outra && typeof l.outra === "object" && l.outra.audio
    ? { ritmo: String(l.ritmo ?? ""), outra: { ritmo: String(l.outra.ritmo ?? ""), audio: String(l.outra.audio), pagina: String(l.outra.pagina ?? "") } } : {}),
} : null);

export const temLibro = (upsell?: string | null) => String(upsell ?? "").split(",").some((x) => x.trim() === LIBRO_PRODUTO);

export function estadoLibro(l: Libro): EstadoLibro {
  if (l.paginas.some((p) => "foto" in p && p.foto)) return "pronto";
  return l.fotos.length ? "criando" : "fotos";
}

/** O link do livro: o da página da canção com /libro/ antes do código. */
export function linkLibro(linkPagina: string, uuid: string): string {
  try { return `${new URL(linkPagina).origin}/libro/${uuid}`; } catch { return ""; }
}

/* ── Supabase ───────────────────────────────────────────────────────── */

/** Os livros de várias páginas de uma vez: { uuid: Libro } (só as que têm). */
export async function librosDe(uuids: string[]): Promise<Record<string, Libro>> {
  const livros = await consultarLibros(uuids);
  return Object.fromEntries(Object.entries(livros).filter(([, l]) => l)) as Record<string, Libro>;
}

// Página encontrada sem livro = ainda aguarda fotos. Página ausente ou leitura
// indisponível = não há confirmação de que ainda faltem fotos.
export function estadoConsultado(livro: Libro | null | undefined) {
  if (livro === undefined) return "desconhecido";
  return livro === null ? "fotos" : estadoLibro(livro);
}

export async function consultarLibros(uuids: string[], espera = 4000): Promise<Record<string, Libro | null | undefined>> {
  const us = uuids.filter(Boolean);
  if (!us.length || !chave()) return {};
  try {
    const r = await fetch(`${SUPA}/rest/v1/presentes?select=uuid,libro&uuid=in.(${us.map(encodeURIComponent).join(",")})`,
      { headers: auth(), signal: AbortSignal.timeout(espera) });
    const linhas = r.ok ? await r.json() : [];
    return Object.fromEntries((linhas as { uuid: string; libro?: unknown }[]).map(x =>
      [x.uuid, x.libro === null ? null : normal(x.libro) ?? undefined]));
  } catch { return {}; }
}

/** undefined = não deu pra ler (Supabase fora); null = a página não tem livro. */
async function lerLibro(uuid: string): Promise<Libro | null | undefined> {
  if (!chave()) return undefined;
  const r = await fetch(`${SUPA}/rest/v1/presentes?select=uuid,libro&uuid=eq.${encodeURIComponent(uuid)}&limit=1`,
    { headers: auth(), signal: AbortSignal.timeout(4000) }).catch(() => null);
  if (!r || !r.ok) return undefined;
  const linhas = await r.json().catch(() => null);
  return Array.isArray(linhas) && linhas.length ? normal(linhas[0].libro) : undefined;
}

/**
 * Grava um pedaço do livro por cima do que está lá AGORA (lê e grava em
 * seguida: a IA demora, e nesse meio-tempo as fotos podem ter chegado).
 * Fotos e páginas, uma vez postas, não são trocadas por aqui.
 */
async function salvarLibro(uuid: string, pedaco: Partial<Libro>): Promise<Libro | null> {
  const atual = await lerLibro(uuid);
  if (atual === undefined) return null;
  const novo: Libro = { ...(atual ?? { pasta: "", fotos: [], dedicatoria: "", textos: [], paginas: [], criado_em: new Date().toISOString() }), ...pedaco };
  if (atual?.fotos.length) novo.fotos = atual.fotos;
  if (atual?.paginas.length) novo.paginas = atual.paginas;
  return gravar(uuid, novo);
}

async function gravar(uuid: string, novo: Libro): Promise<Libro | null> {
  const r = await fetch(`${SUPA}/rest/v1/presentes?uuid=eq.${encodeURIComponent(uuid)}`, {
    method: "PATCH", headers: { ...auth(), "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({ libro: novo }), signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  const linhas = r && r.ok ? await r.json().catch(() => []) : [];
  return Array.isArray(linhas) && linhas.length ? novo : null;
}

/** O livro da página, criando o registro vazio na primeira vez (a compra). `versoes`: versoesDe(pedido). */
export async function abrirLibro(uuid: string, pasta: string, fotosDoVideo: Foto[], versoes?: Versoes): Promise<Libro | null> {
  const atual = await lerLibro(uuid);
  if (atual === undefined) return null;
  if (atual) return atual;
  return salvarLibro(uuid, {
    pasta, fotos: fotosDoVideo.length >= LIBRO_FOTOS_MIN ? await copiarFotos(fotosDoVideo, pasta) : [],
    ...(versoes?.outra ? versoes : {}),
  });
}

/* ── A outra versão da canção (outro ritmo) ─────────────────────────── */

type Versoes = { ritmo: string; outra: OutraVersao | null };
const ritmoCurto = (e?: string | null) => String(e ?? "").split("·")[0].trim();   // "Cristiana · voz masculina" → "Cristiana"

/** As versões da canção, tiradas do pedido: a outra só conta com a música dela já gravada. */
export function versoesDe(p: { estilo?: string | null; estilo2?: string | null; link_audio2?: string | null; link_pagina2?: string | null }): Versoes {
  return { ritmo: ritmoCurto(p.estilo), outra: p.estilo2 && p.link_audio2 ? { ritmo: ritmoCurto(p.estilo2), audio: p.link_audio2, pagina: p.link_pagina2 ?? "" } : null };
}

/**
 * Deixa no livro a outra versão como está no pedido AGORA (chegou, mudou de áudio ou saiu).
 * Só grava se mudou — livro de canção sem outro ritmo nunca é tocado. Chamada na chegada da
 * música do outro ritmo e cada vez que o app lista as músicas (`atual` = o livro já lido). Nunca lança.
 */
export async function porVersoes(uuid: string, p: Parameters<typeof versoesDe>[0], atual?: Libro | null): Promise<void> {
  try {
    const v = versoesDe(p), l = atual ?? (await lerLibro(uuid));
    if (!l) return;
    if (JSON.stringify(l.outra ?? null) === JSON.stringify(v.outra) && (!v.outra || l.ritmo === v.ritmo)) return;
    await salvarLibro(uuid, { ritmo: v.ritmo, outra: v.outra });
  } catch (e) {
    console.error("[libro] outra versão não gravada:", uuid, String((e as Error)?.message ?? e));
  }
}

/**
 * Copia fotos (as do vídeo) pra pasta do livro, dentro do Supabase. Devolve a lista
 * com os caminhos novos, ou [] se alguma não copiou — aí o livro pede as fotos à
 * pessoa, em vez de ficar com um caminho que não é dele.
 */
export async function copiarFotos(fotos: Foto[], pasta: string): Promise<Foto[]> {
  if (!pasta || !chave()) return [];
  const copias = await Promise.all(fotos.map(async (f, i) => {
    const origem = f.path.replace(/^fotos\//, ""), destino = `${pasta}/${i + 1}.${(origem.split(".").pop() || "jpg").toLowerCase()}`;
    const r = await fetch(`${SUPA}/storage/v1/object/copy`, {
      method: "POST", headers: { ...auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ bucketId: "fotos", sourceKey: origem, destinationKey: destino }), signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    /* "já existe" = a mesma cópia feita numa tentativa anterior: serve */
    const ok = !!r && (r.ok || /duplicate|already exists/i.test(await r.text().catch(() => "")));
    if (!ok) console.error("[libro] foto não copiada:", origem, "→", destino, r?.status);
    return ok ? { ...f, path: `fotos/${destino}`, ordem: i + 1 } : null;
  }));
  return copias.every(Boolean) ? (copias as Foto[]) : [];
}

/** As fotos chegaram pelo VÍDEO (a página de fotos dele) e o livro ainda esperava as suas: usa as mesmas. */
export async function fotosDoVideoParaLibro(uuid: string, fotos: Foto[]): Promise<Libro | null> {
  if (fotos.length < LIBRO_FOTOS_MIN) return null;
  const l = await lerLibro(uuid);
  if (!l || estadoLibro(l) !== "fotos" || !l.pasta) return null;
  const copia = await copiarFotos(fotos, l.pasta);
  return copia.length ? porFotos(uuid, copia) : null;
}

/** As fotos do cliente entram (uma vez só). Se os textos já existem, o livro sai montado na hora. */
export async function porFotos(uuid: string, fotos: Foto[]): Promise<Libro | null> {
  const l = await salvarLibro(uuid, { fotos });
  if (!l || !l.textos.length || l.paginas.length) return l;
  return (await salvarLibro(uuid, { paginas: montarPaginas(l.textos, l.fotos) })) ?? l;
}

/** Endereços assinados pra o app subir `n` fotos direto no Supabase (PUT), válidos por 2 h. */
export async function assinarEnvio(pasta: string, n: number): Promise<{ path: string; url: string }[]> {
  return Promise.all(Array.from({ length: n }, async (_, i) => {
    const caminho = `${pasta}/${i + 1}.jpg`;
    // corpo '{}' obrigatório: com Content-Type JSON e corpo vazio o Storage responde 400
    const r = await fetch(`${SUPA}/storage/v1/object/upload/sign/fotos/${caminho}`, {
      method: "POST", headers: { ...auth(), "Content-Type": "application/json", "x-upsert": "true" }, body: "{}",
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) throw new Error(`assinar ${r.status}`);
    const d = await r.json();
    return { path: `fotos/${caminho}`, url: `${SUPA}/storage/v1${d.url}` };
  }));
}

/** As fotos estão mesmo no Supabase? (o livro trava depois: não pode travar com foto faltando) */
export async function fotosNoAr(fotos: Foto[]): Promise<boolean> {
  const oks = await Promise.all(fotos.map((f) =>
    fetch(`${SUPA}/storage/v1/object/public/${f.path}`, { method: "HEAD", signal: AbortSignal.timeout(5000) }).then((r) => r.ok).catch(() => false)));
  return oks.every(Boolean);
}

/* ── Textos (IA) ────────────────────────────────────────────────────── */

/** Estrofes da letra: blocos separados por linha em branco, sem marcas [Coro] e sem repetidas. */
export function estrofes(letra: string): string[] {
  const vistas = new Set<string>();
  return String(letra || "").replace(/\r/g, "").split(/\n\s*\n/)
    .map((e) => e.split("\n").map((l) => l.trim()).filter((l) => l && !/^\[[^\]]*\]$/.test(l)).join("\n"))
    .filter((e) => { const k = e.toLowerCase(); if (!e || vistas.has(k)) return false; vistas.add(k); return true; });
}

/** Quantos textos o livro tem: um por estrofe, entre 4 e 6 (regra aprovada em 2026-12-02). */
export const quantosTextos = (letra: string) => Math.max(TEXTOS_MIN, Math.min(TEXTOS_MAX, estrofes(letra).length));

const cortar = (s: unknown, max: number) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const ate = t.slice(0, max), fim = Math.max(ate.lastIndexOf(". "), ate.lastIndexOf("! "), ate.lastIndexOf("? "));
  return fim > max * 0.5 ? ate.slice(0, fim + 1) : ate.slice(0, ate.lastIndexOf(" ")) + "…";
};

/* Modelos da OpenAI, em ordem — a MESMA lista do quiz (gerar-letra.mjs, QUIZ ES V3): o primeiro
   escreve; o seguinte só entra se o anterior der erro ou devolver textos de menos. A OpenAI
   desligou o gpt-5-mini em 2026-12-11 e, sem reserva, todo livro ficou preso em "Em criação"
   (as fotos chegavam e os textos nunca saíam). Trocar de modelo é mexer aqui E no quiz. */
const MODELOS = [
  { model: "gpt-6-luna", reasoning_effort: "none" },
  { model: "gpt-6.1-terra", reasoning_effort: "low" },
];

/** Os textos do livro, escritos pela IA a partir da letra. Lança se nenhum modelo conseguir. */
export async function gerarTextos(letra: string, nome: string): Promise<{ dedicatoria: string; textos: TextoLibro[] }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY ausente");
  const n = quantosTextos(letra);
  const system = `Eres editor de un libro de recuerdos que acompaña a una canción personalizada, regalada a ${nome || "una persona querida"}.
A partir de la LETRA de la canción, escribe los textos del libro. Responde SOLO con un JSON, con esta forma:
{"dedicatoria": "...", "paginas": [{"titulo": "...", "texto": "..."}]}

Reglas:
- Exactamente ${n} páginas, en el orden de la canción.
- Cada página sale de UNA parte distinta de la letra. Si la letra tiene más partes, elige las ${n} mejores; si tiene menos o viene en un solo bloque, divídela por el sentido.
- "texto": de 1 a 3 frases (máximo 220 caracteres), en prosa, usando casi las mismas palabras de la letra. No inventes hechos, nombres ni lugares que no estén en la letra.
- "titulo": de 2 a 5 palabras, sin punto final y sin comillas, sacado de la idea de esa parte.
- No repitas el estribillo en más de una página.
- "dedicatoria": una frase corta de la letra (máximo 60 caracteres).
- En el mismo idioma de la letra. Sin emojis, sin corchetes, sin saltos de línea dentro de los textos.`;
  const pedir = async (modelo: (typeof MODELOS)[number], comFormato: boolean) => fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      ...modelo, max_completion_tokens: 2500,
      messages: [{ role: "system", content: system }, { role: "user", content: `LETRA:\n${String(letra).slice(0, 6000)}` }],
      ...(comFormato ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(60000),
  });
  let erro = "sem resposta";
  for (const modelo of MODELOS) {
    try {
      let r = await pedir(modelo, true);
      if (r.status === 400) r = await pedir(modelo, false);   // se o modelo não aceitar o formato, pede sem (o JSON é achado no texto)
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`OpenAI ${r.status}: ${String(d?.error?.message ?? "").slice(0, 200)}`);
      const bruto = String(d.choices?.[0]?.message?.content ?? "");
      let j: any = null;
      try { j = JSON.parse(bruto.slice(bruto.indexOf("{"), bruto.lastIndexOf("}") + 1)); } catch { /* cai no erro abaixo */ }
      const textos: TextoLibro[] = lista(j?.paginas)
        .map((p: any) => ({ titulo: cortar(p?.titulo, 48).replace(/[.…]+$/, ""), texto: cortar(p?.texto, 300) }))
        .filter((p: TextoLibro) => p.titulo && p.texto).slice(0, TEXTOS_MAX);
      if (textos.length < TEXTOS_MIN) throw new Error(`a IA devolveu ${textos.length} textos`);
      return { dedicatoria: cortar(j?.dedicatoria, 90) || "Esta canción es para ti.", textos };
    } catch (e) {
      erro = `${modelo.model}: ${String((e as Error)?.message ?? e).slice(0, 200)}`;
      console.error("[libro] textos não saíram com", erro);
    }
  }
  throw new Error(erro);
}

/* ── Montagem ───────────────────────────────────────────────────────── */

/**
 * As páginas do livro: começa por uma foto e espalha os textos por igual entre
 * as outras. Foto deitada entra com margem; em fotos em pé seguidas, uma sim
 * outra não vai com margem (o ritmo do álbum aprovado). A dedicatória (1ª) e o
 * fim (última) quem põe é a página.
 */
export function montarPaginas(textos: TextoLibro[], fotos: Foto[]): PaginaLibro[] {
  const fs = [...fotos].sort((a, b) => a.ordem - b.ordem);
  const out: PaginaLibro[] = [];
  let seguidas = 0;
  const poeFoto = (f: Foto) => {
    seguidas++;
    out.push(f.w > f.h || seguidas % 2 === 0 ? { foto: f.path, margem: true } : { foto: f.path });
  };
  if (fs.length) poeFoto(fs[0]);
  const resto = fs.slice(1), T = textos.length || 1;
  let i = 0;
  textos.forEach((t, k) => {
    out.push({ titulo: t.titulo, texto: t.texto }); seguidas = 0;
    const ate = Math.floor(((k + 1) * resto.length) / T);
    for (; i < ate; i++) poeFoto(resto[i]);
  });
  for (; i < resto.length; i++) poeFoto(resto[i]);   // sem textos: só as fotos
  return out;
}

/* ── Refazer (pela equipe, na tela do pedido do painel) ─────────────── */

/** Escreve os textos de novo com as MESMAS fotos. O livro só troca quando os novos estão prontos. Lança se a IA falhar. */
export async function refazerTextos(uuid: string, letra: string, nome: string): Promise<Libro | null> {
  const t = await gerarTextos(letra, nome);
  const atual = await lerLibro(uuid);
  if (!atual) return null;
  return gravar(uuid, { ...atual, dedicatoria: t.dedicatoria, textos: t.textos, paginas: atual.fotos.length ? montarPaginas(t.textos, atual.fotos) : [] });
}

/**
 * Tira as fotos e as páginas: no app o livro volta a "Faltan tus fotos" e a pessoa
 * envia outras. Pasta NOVA, pra foto antiga não voltar pelo cache; os textos ficam,
 * então o livro sai montado assim que as fotos novas chegarem.
 */
export async function pedirFotosDeNovo(uuid: string, pasta: string): Promise<Libro | null> {
  const atual = await lerLibro(uuid);
  if (!atual) return null;
  return gravar(uuid, { ...atual, pasta, fotos: [], paginas: [] });
}

/* ── Completar ──────────────────────────────────────────────────────── */

const emAndamento = new Set<string>();

/**
 * Faz o que falta no livro: gera os textos (se ainda não tem) e monta as
 * páginas (se já tem fotos e textos). Pode ser chamada quantas vezes for: a
 * compra, a chegada das fotos e a lista de músicas do app chamam, sem esperar.
 */
export async function completarLibro(uuid: string, letra: string, nome: string): Promise<void> {
  if (emAndamento.has(uuid)) return;
  emAndamento.add(uuid);
  try {
    let l = await lerLibro(uuid);
    if (!l || estadoLibro(l) === "pronto") return;
    if (!l.textos.length) {
      const t = await gerarTextos(letra, nome);
      l = await salvarLibro(uuid, { dedicatoria: t.dedicatoria, textos: t.textos });
      if (!l) throw new Error("não gravou os textos");
    }
    if (l.fotos.length && !l.paginas.length && !(await salvarLibro(uuid, { paginas: montarPaginas(l.textos, l.fotos) }))) throw new Error("não gravou as páginas");
  } catch (e) {
    console.error("[libro] não completou (tenta de novo quando o app listar as músicas):", uuid, String((e as Error)?.message ?? e).slice(0, 300));
  } finally {
    emAndamento.delete(uuid);
  }
}
