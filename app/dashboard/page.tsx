"use client";
import { useState, useEffect, Suspense, useCallback } from "react";
import { useSession, signOut } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Abas } from "@/components/painel/Casca";
import { Titulo, Pil, Caixa, Atencao, BarraEntrega, FiltrosFinos, Paginacao, num, TOM_VIDEO, type Corte, type Tom } from "@/components/painel/Pecas";
import { estadoVideo, type VideoResumo } from "@/lib/video-estado";

/* Painel do Brasil. Três abas (embaixo): Resumo — sempre o total, sem filtro de data —,
   Pedidos — a busca, os filtros (estado, datas, plano) e a lista — e Mais.
   Quem não é admin só tem a busca. O desenho é o do painel inteiro (components/painel). */

interface Pedido {
  id: string;
  nome: string;
  telefone: string;
  email: string;
  plano: string;
  status: string;
  estilo?: string;
  gerou_musica: boolean;
  link_audio?: string;
  link_pagina?: string;
  data_entrega?: string;
  data_pedido?: string;
  entrega_whatsapp?: boolean;
  entrega_email?: boolean;
  video?: VideoResumo | null;
}

interface Stats {
  total: number;
  pagos: number;
  pendentes_envio: number;
  erro_geracao: number;
  pendentes_rastreio: number;
  entregues?: number;
  video?: { total: number; pagos: number; pendentes_envio: number; erro_geracao: number; sem_rastreio: number; entregues?: number };
  // Order bumps por item — mesma regra das cores do pedido (lib/br-entregas.ts)
  bumps?: Record<string, { todos: number; entregue: number; pendente: number; erro: number }>;
}

const BUMPS_INICIO: [string, string][] = [["pagina", "✨ Página Premium"], ["estilo", "🎶 Estilo extra"], ["video", "🎬 Vídeo com letra"]];

const TOM_STATUS: Record<string, Tom> = { pendente: "cinza", pago: "ok", concluido: "ok", cancelado: "ruim", processando: "sol" };

const FILTRO_LABEL: Record<string, string> = {
  todos:     "Todos os pedidos",
  pagos:     "Compraram",
  entregues: "Música entregue",
  pendentes: "Pendentes envio",
  erro:      "Erro de geração",
  rastreio:  "Pendentes de rastreio",
  video_todos:     "Vídeo (upsell): todos os links",
  video_pagos:     "Vídeo (upsell): compraram",
  video_entregues: "Vídeo (upsell): entregue",
  video_pendentes: "Vídeo (upsell): pendentes envio",
  video_erro:      "Vídeo (upsell): erro de geração",
  video_rastreio:  "Vídeo (upsell): sem rastreio",
};
// Order bumps: bump_<item>_<corte>
for (const [item, rotulo] of [["pagina", "Página Premium"], ["estilo", "Estilo extra"], ["video", "Vídeo com letra"]]) {
  for (const [corte, nome] of [["todos", "compraram"], ["entregue", "entregues"], ["pendente", "pendentes envio"], ["erro", "erro de geração"], ["rastreio", "sem rastreio (vai na venda da frente)"]]) {
    FILTRO_LABEL[`bump_${item}_${corte}`] = `${rotulo}: ${nome}`;
  }
}

/* Os filtros de estado da aba Pedidos (os chips). O número de cada um vem do Resumo. */
const CHIPS: [string, string][] = [["todos", "Todos"], ["erro", "Com erro"], ["pendentes", "Pendente envio"], ["entregues", "Entregues"], ["rastreio", "Sem rastreio"]];

/* Uma linha da lista: a faixa da esquerda avisa do que está parado (vermelho = pago sem música;
   amarelo = música gerada e não entregue). A linha inteira abre o pedido. */
function LinhaPedido({ p }: { p: Pedido }) {
  const gerada = p.gerou_musica || !!p.link_audio || !!p.link_pagina;
  const naoEntregue = gerada && !p.entrega_whatsapp && !p.entrega_email;
  const alertaPago  = p.status === "pago" && !gerada;
  const entregue    = p.entrega_whatsapp || p.entrega_email;
  const video = p.video ? estadoVideo(p.video) : null;

  return (
    <Link href={`/dashboard/pedido/${p.id}`} className={`linha ${alertaPago ? "erro" : naoEntregue ? "pend" : ""}`}>
      <span className="mono">{(p.nome || "?").trim().charAt(0).toUpperCase() || "?"}</span>
      <span className="tx">
        <b>{p.nome || "(sem nome)"}</b>
        <span>{p.telefone} · {p.email?.split("?")[0]}</span>
        {(p.plano || p.estilo) && <span className="capitalize">{[p.plano, p.estilo].filter(Boolean).join(" · ")}</span>}
        <span className="pils">
          <Pil tom={TOM_STATUS[p.status] ?? "cinza"}>{p.status}</Pil>
          {alertaPago  && <Pil tom="ruim">pago — música não gerada</Pil>}
          {naoEntregue && <Pil tom="sol">música gerada — aguardando entrega</Pil>}
          {entregue    && <Pil tom="ok">✓ entregue</Pil>}
          {video && <Pil tom={TOM_VIDEO[video.chave] ?? "cinza"}>🎬 Vídeo: {video.rotulo}</Pil>}
        </span>
      </span>
      {p.data_pedido && (
        <span className="dir">
          <span className="num">{new Date(p.data_pedido).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "")}</span>
        </span>
      )}
    </Link>
  );
}

function DashboardContent() {
  const { data: session, status: sessao } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAdmin = (session?.user as any)?.role === "ADMIN";

  // Busca
  const [busca, setBusca]           = useState(searchParams.get("q") ?? "");
  const [resultados, setResultados] = useState<Pedido[]>([]);
  const [carregandoBusca, setCarregandoBusca] = useState(false);
  const [erroBusca, setErroBusca]   = useState("");
  const [buscaFeita, setBuscaFeita] = useState(false);

  // Stats
  const [stats, setStats] = useState<Stats | null>(null);

  // Filtro da lista — estado espelhado na URL
  const [filtroAtivo, setFiltroAtivo]       = useState<string | null>(searchParams.get("view"));
  const [filtroData, setFiltroData]         = useState(searchParams.get("data") ?? "");
  const [filtroDesde, setFiltroDesde]       = useState(searchParams.get("desde") ?? "");
  const [filtroAte, setFiltroAte]           = useState(searchParams.get("ate") ?? "");
  const [filtroPlano, setFiltroPlano]       = useState(searchParams.get("plano") ?? "");
  const [planos, setPlanos]                 = useState<string[]>([]);
  const [pedidosFiltro, setPedidosFiltro]   = useState<Pedido[]>([]);
  const [paginaAtual, setPaginaAtual]       = useState(parseInt(searchParams.get("page") ?? "1"));
  const [totalPaginas, setTotalPaginas]     = useState(1);
  const [totalFiltro, setTotalFiltro]       = useState(0);
  const [carregandoFiltro, setCarregandoFiltro] = useState(false);

  /* A aba vem da URL: ?aba=mais, ?aba=pedidos, ou qualquer filtro/busca (= Pedidos). Sem nada, o Resumo. */
  const naLista = ["view", "q", "plano", "data", "desde", "ate"].some((k) => searchParams.get(k));
  const aba = searchParams.get("aba") === "mais" ? "mais" : searchParams.get("aba") === "pedidos" || naLista || !isAdmin ? "pedidos" : "resumo";

  useEffect(() => {
    const q     = searchParams.get("q");
    const view  = searchParams.get("view");
    const page  = parseInt(searchParams.get("page") ?? "1");
    const data  = searchParams.get("data") ?? "";
    const desde = searchParams.get("desde") ?? "";
    const ate   = searchParams.get("ate") ?? "";
    const plano = searchParams.get("plano") ?? "";
    if (q)    { setBusca(q); executarBusca(q); }
    if (view || plano) { carregarFiltro(view ?? "todos", page, data, desde, ate, plano); }
  }, []);

  // Busca stats e planos apenas quando a sessão confirmar admin
  useEffect(() => {
    if (isAdmin) {
      fetch("/api/stats").then(r => r.json()).then(setStats).catch(() => {});
      fetch("/api/planos").then(r => r.json()).then(setPlanos).catch(() => {});
    }
  }, [isAdmin]);

  async function executarBusca(q: string) {
    setFiltroAtivo(null);
    setFiltroData("");
    setFiltroDesde("");
    setFiltroPlano("");
    setCarregandoBusca(true);
    setErroBusca("");
    setResultados([]);
    setBuscaFeita(false);
    try {
      const res  = await fetch(`/api/search?${new URLSearchParams({ q })}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro na busca");
      setResultados(data);
      setBuscaFeita(true);
    } catch (e: any) {
      setErroBusca(e.message);
    } finally {
      setCarregandoBusca(false);
    }
  }

  /* `empilha`: vindo do Resumo, a lista entra no histórico (o voltar do celular volta ao Resumo);
     mexer nos filtros dentro de Pedidos só troca o endereço. */
  const carregarFiltro = useCallback(async (filtro: string, pagina = 1, data = "", desde = "", ate = "", plano = "", empilha = false) => {
    setBuscaFeita(false);
    setCarregandoFiltro(true);
    setFiltroAtivo(filtro);
    setPaginaAtual(pagina);
    setFiltroData(data);
    setFiltroDesde(desde);
    setFiltroAte(ate);
    setFiltroPlano(plano);
    const params = new URLSearchParams({ view: filtro, page: String(pagina) });
    if (data)  params.set("data", data);
    if (desde) params.set("desde", desde);
    if (ate)   params.set("ate", ate);
    if (plano) params.set("plano", plano);
    if (empilha) router.push(`/dashboard?${params.toString()}`); else router.replace(`/dashboard?${params.toString()}`);
    try {
      const apiParams = new URLSearchParams({ filtro, page: String(pagina) });
      if (data)  apiParams.set("data", data);
      if (desde) apiParams.set("desde", `${desde}:00-03:00`);
      if (ate)   apiParams.set("ate", `${ate}:00-03:00`);
      if (plano) apiParams.set("plano", plano);
      const res  = await fetch(`/api/pedidos?${apiParams.toString()}`);
      const json = await res.json();
      setPedidosFiltro(json.pedidos);
      setTotalPaginas(json.pages);
      setTotalFiltro(json.total);
    } finally {
      setCarregandoFiltro(false);
    }
  }, []);

  // Entrou em Pedidos sem nada escolhido (pela aba): mostra todos
  const semEscolha = aba === "pedidos" && isAdmin && !filtroAtivo && !buscaFeita && !carregandoBusca && !searchParams.get("q");
  useEffect(() => {
    if (semEscolha) carregarFiltro("todos");
  }, [semEscolha, carregarFiltro]);

  /* Um número do Resumo abre a lista com a mesma regra que o contou — sem data nem plano, para bater com o total. */
  const abrir = (filtro: string) => carregarFiltro(filtro, 1, "", "", "", "", true);
  const filtrar = (filtro: string) => carregarFiltro(filtro, 1, filtroData, filtroDesde, filtroAte, filtroPlano);

  function handleDataChange(novaData: string) {
    carregarFiltro(filtroAtivo ?? "todos", 1, novaData, "", "", filtroPlano);
  }
  function handleDesdeChange(novoDesde: string) {
    carregarFiltro(filtroAtivo ?? "todos", 1, "", novoDesde, filtroAte, filtroPlano);
  }
  function handleAteChange(novoAte: string) {
    carregarFiltro(filtroAtivo ?? "todos", 1, "", filtroDesde, novoAte, filtroPlano);
  }
  function limparFiltroData() {
    carregarFiltro(filtroAtivo ?? "todos", 1, "", "", "", filtroPlano);
  }
  function handlePlanoClick(plano: string) {
    const novo = filtroPlano === plano ? "" : plano;
    carregarFiltro(filtroAtivo ?? "todos", 1, filtroData, filtroDesde, filtroAte, novo);
  }

  async function handleBuscar(e: React.FormEvent) {
    e.preventDefault();
    if (!busca.trim()) return;
    router.replace(`/dashboard?q=${encodeURIComponent(busca.trim())}`);
    executarBusca(busca.trim());
  }

  if (sessao === "loading") return <p className="conta">Carregando…</p>;

  /* ---------- Resumo ---------- */
  const corteMusica: Record<Corte, string> = { todos: "pagos", ok: "entregues", pend: "pendentes", erro: "erro", rastreio: "rastreio" };
  const corteVideo: Record<Corte, string>  = { todos: "video_pagos", ok: "video_entregues", pend: "video_pendentes", erro: "video_erro", rastreio: "video_rastreio" };
  const corteBump: Record<Corte, string>   = { todos: "todos", ok: "entregue", pend: "pendente", erro: "erro", rastreio: "rastreio" };
  const atencao: { chave: string; texto: string; erro?: boolean }[] = [];
  if (stats) {
    if (stats.erro_geracao)    atencao.push({ chave: "erro", texto: `${num(stats.erro_geracao)} música(s) com erro de geração`, erro: true });
    if (stats.pendentes_envio) atencao.push({ chave: "pendentes", texto: `${num(stats.pendentes_envio)} música(s) sem entregar` });
    for (const [item, rotulo] of BUMPS_INICIO) {
      const b = stats.bumps?.[item];
      if (b?.erro)     atencao.push({ chave: `bump_${item}_erro`, texto: `${rotulo}: ${num(b.erro)} com erro de geração`, erro: true });
      if (b?.pendente) atencao.push({ chave: `bump_${item}_pendente`, texto: `${rotulo}: ${num(b.pendente)} sem entregar` });
    }
    if (stats.video?.erro_geracao)    atencao.push({ chave: "video_erro", texto: `🎬 Vídeo com fotos: ${num(stats.video.erro_geracao)} com erro de geração`, erro: true });
    if (stats.video?.pendentes_envio) atencao.push({ chave: "video_pendentes", texto: `🎬 Vídeo com fotos: ${num(stats.video.pendentes_envio)} pendente(s) de envio` });
    if (stats.pendentes_rastreio)     atencao.push({ chave: "rastreio", texto: `${num(stats.pendentes_rastreio)} venda(s) sem rastreio` });
    if (stats.video?.sem_rastreio)    atencao.push({ chave: "video_rastreio", texto: `🎬 Vídeo com fotos: ${num(stats.video.sem_rastreio)} sem rastreio` });
  }

  /* ---------- Pedidos ---------- */
  const semFiltroExtra = !filtroData && !filtroDesde && !filtroAte && !filtroPlano;
  const contagem: Record<string, number | undefined> = stats && semFiltroExtra
    ? { erro: stats.erro_geracao, pendentes: stats.pendentes_envio, entregues: stats.entregues, rastreio: stats.pendentes_rastreio }
    : {};
  const foraDosChips = !!filtroAtivo && !CHIPS.some(([k]) => k === filtroAtivo);

  return (
    <>
      {aba === "resumo" && (
        <>
          <Titulo sobre="abcMusic · Brasil">Resumo</Titulo>
          {!stats ? <p className="conta">Carregando…</p> : (
            <>
              <Caixa rotulo="PEDIDOS PAGOS" valor={num(stats.pagos)} itens={[
                { rotulo: "Entregues", valor: num(stats.entregues ?? 0), onClick: () => abrir("entregues") },
                { rotulo: "Pendentes", valor: num(stats.pendentes_envio), onClick: () => abrir("pendentes") },
                { rotulo: "Com erro",  valor: num(stats.erro_geracao),    onClick: () => abrir("erro") },
              ]} />
              <div className="colunas">
                <div>
                  <Atencao itens={atencao.map((a) => ({ ...a, onClick: () => abrir(a.chave) }))} />
                </div>
                <div>
                  {/* Entregas: uma barra por produto. Os order bumps não têm rastreio próprio (vão na venda da frente). */}
                  <div className="sec">
                    <h2>Entregas <span>por produto</span></h2>
                    <div className="grupo">
                      <BarraEntrega nome="🎵 Música" total={stats.pagos} ok={stats.entregues ?? 0} pend={stats.pendentes_envio} erro={stats.erro_geracao}
                        semRastreio={stats.pendentes_rastreio} ver={(c) => abrir(corteMusica[c])} />
                      {BUMPS_INICIO.filter(([item]) => stats.bumps?.[item]).map(([item, titulo]) => {
                        const b = stats.bumps![item];
                        return <BarraEntrega key={item} nome={titulo} nota="order bump" total={b.todos} ok={b.entregue} pend={b.pendente} erro={b.erro}
                          ver={(c) => abrir(`bump_${item}_${corteBump[c]}`)} />;
                      })}
                      {stats.video && (
                        <BarraEntrega nome="🎬 Vídeo com fotos" nota={`upsell · ${num(stats.video.total)} links enviados`} total={stats.video.pagos}
                          ok={stats.video.entregues ?? 0} pend={stats.video.pendentes_envio} erro={stats.video.erro_geracao}
                          semRastreio={stats.video.sem_rastreio} ver={(c) => abrir(corteVideo[c])} />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {aba === "pedidos" && (
        <>
          <Titulo sobre="abcMusic · Brasil">Pedidos</Titulo>
          <form onSubmit={handleBuscar} className="buscar">
            <input type="text" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Telefone ou e-mail do cliente" className="busca" />
            <button type="submit" disabled={carregandoBusca || !busca.trim()}>{carregandoBusca ? "Buscando…" : "Buscar"}</button>
          </form>
          {erroBusca && <p className="erro-msg">{erroBusca}</p>}

          {/* Resultado da busca */}
          {buscaFeita && (
            <>
              <p className="conta">
                {resultados.length} pedido(s) encontrado(s) ·{" "}
                <button type="button" style={{ color: "var(--terracota)", fontWeight: 600 }}
                  onClick={() => { setBuscaFeita(false); setBusca(""); router.replace("/dashboard?aba=pedidos"); }}>✕ limpar busca</button>
              </p>
              {resultados.length > 0 && <div className="grupo">{resultados.map(p => <LinhaPedido key={p.id} p={p} />)}</div>}
            </>
          )}

          {/* Filtros e lista — apenas admin, ocultos durante a busca */}
          {isAdmin && !buscaFeita && (
            <>
              <div className="rolar">
                {foraDosChips && <button type="button" className="chip sel">{FILTRO_LABEL[filtroAtivo!] ?? filtroAtivo}</button>}
                {CHIPS.map(([k, rotulo]) => (
                  <button key={k} type="button" className={`chip${filtroAtivo === k ? " sel" : ""}`} onClick={() => filtrar(k)}>
                    {rotulo}{contagem[k] != null && <b>{num(contagem[k]!)}</b>}
                  </button>
                ))}
              </div>
              <FiltrosFinos dia={filtroData} de={filtroDesde} ate={filtroAte} comHora
                onDia={handleDataChange} onDe={handleDesdeChange} onAte={handleAteChange} onLimpar={limparFiltroData}>
                {planos.map((p) => (
                  <button key={p} type="button" className={`chip fino capitalize${filtroPlano === p ? " sel" : ""}`} onClick={() => handlePlanoClick(p)}>{p}</button>
                ))}
              </FiltrosFinos>

              {carregandoFiltro ? <p className="conta">Carregando…</p> : (
                <>
                  <p className="conta">
                    {filtroAtivo ? FILTRO_LABEL[filtroAtivo] ?? filtroAtivo : "Todos os pedidos"} · {num(totalFiltro)} pedido(s)
                    {totalPaginas > 1 && ` · página ${paginaAtual} de ${totalPaginas}`}
                  </p>
                  {pedidosFiltro.length > 0 && <div className="grupo">{pedidosFiltro.map(p => <LinhaPedido key={p.id} p={p} />)}</div>}
                  <Paginacao pagina={paginaAtual} total={totalPaginas}
                    ir={(pg) => carregarFiltro(filtroAtivo ?? "todos", pg, filtroData, filtroDesde, filtroAte, filtroPlano)} />
                </>
              )}
            </>
          )}
        </>
      )}

      {aba === "mais" && (
        <>
          <Titulo sobre="abcMusic · Brasil">Mais</Titulo>
          <div className="grupo" style={{ marginTop: 14 }}>
            {/* Visão de recuperação: só admin */}
            {isAdmin && (
              <Link href="/dashboard/recuperacao" className="linha">
                <span className="ic">🎁</span>
                <span className="tx"><b>Recuperação</b><span>mensagens de recuperação pelo WhatsApp</span></span>
                <span className="seta">›</span>
              </Link>
            )}
            <button type="button" className="linha" onClick={() => signOut({ callbackUrl: "/login" })}>
              <span className="ic">↩</span>
              <span className="tx"><b>Sair</b><span>Olá, {session?.user?.name}</span></span>
              <span className="seta">›</span>
            </button>
          </div>
        </>
      )}

      <Abas op="br" ativa={aba} />
    </>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="conta">Carregando…</p>}>
      <DashboardContent />
    </Suspense>
  );
}
