"use client";
import { useState, useEffect, Suspense, useCallback } from "react";
import { useSession, signOut } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Abas } from "@/components/painel/Casca";
import { Titulo, Pil, Caixa, Atencao, BarraEntrega, FiltrosFinos, Paginacao, num, TOM_VIDEO, type Corte, type Tom } from "@/components/painel/Pecas";
import { estadoVideoEs, type VideoResumoEs } from "@/lib/video-estado";
import { ROTULO_FILTRO_ES } from "@/lib/es-resumo";

/* Painel da LATAM (ES). Três abas (embaixo): Resumo — sempre o total, sem filtro de data —,
   Pedidos — a busca, os filtros (estado, datas, plano ou canal) e a lista — e Mais.
   Quem não é admin só tem a busca. O desenho é o do painel inteiro (components/painel). */

/* Os três últimos chips de plano não são planos: é de onde a música nasceu (PedidoEs.canal). */
const ROTULO_CANAL: Record<string, string> = { "canal:quiz": "🧩 Quiz", "canal:app": "📱 App", "canal:premium": "⭐ Premium" };

interface PedidoEs {
  id: string;
  nome: string;
  email: string;
  plano: string;
  canal?: string | null;   // "app" | "premium"; vazio = quiz
  funil?: string | null;   // "abc-es-v3" = quiz V3; o resto é V2 (a busca de quem não é admin não traz)
  status: string;
  up1_status?: string | null;
  up2_status?: string | null;
  ds_status?: string | null;
  estilo?: string;
  estilo2?: string | null;   // estilo extra (up2/ds2/ds3) — vazio = funil antigo
  gerou_musica: boolean;
  up_gerou_musica: boolean;
  link_audio?: string;
  link_pagina?: string;
  data_entrega?: string;
  data_pedido?: string;
  entrega_email?: boolean;
  up_entrega_email?: boolean;
  video?: VideoResumoEs | null;   // só pedido novo (LATAM) com vídeo comprado
}

/* Resposta de /api/es/resumo (regras em lib/es-resumo.ts) */
interface ResumoEs {
  entregas: {
    musica: { compraram: number; pendente: number; entregue: number; erro: number; sem_rastreio: number };
    pagina: { compraram: number; pendente: number; entregue: number; erro: number; sem_rastreio: number };
    estilo: { compraram: number; pendente: number; entregue: number; erro: number; sem_rastreio: number };
    video:  { compraram: number; sem_confirmacao: number; pendente: number; entregue: number; erro: number; sem_rastreio: number };
  };
  rastreio: { oferta: string; rotulo: string; vendas: number; rastreadas: number; sem_rastreio: number; receita: number }[];
}

const TOM_STATUS: Record<string, Tom> = { pendente: "cinza", pago: "ok", recusado: "cinza", cancelado: "ruim" };

const FILTRO_LABEL: Record<string, string> = {
  todos:        "Todos os pedidos",
  pagos:        "Compraram",
  pendentes:    "Pendentes envio",
  erro:         "Erro de geração",
  up1:          "Compraram o upsell 1 (Página Premium)",
  up2:          "Compraram o upsell 2 (Estilo extra; antes, Vídeo)",
  ds:           "Compraram o downsell",
  pendentes_up: "Estilo extra / músicas extras pendentes",
  erro_up:      "Erro de geração (estilo extra / músicas extras)",
  video:           "Vídeo: compraram",
  video_sem_fotos: "Vídeo: sem fotos",
  video_pendentes: "Vídeo: pendentes envio",
  video_erro:      "Vídeo: erro de geração",
  rastreio:        "Sem rastreio (venda da frente)",
  video_rastreio:  "Vídeo: sem rastreio (up2 / ds2 / ds3)",
};
const rotuloFiltro = (f: string) => FILTRO_LABEL[f] ?? ROTULO_FILTRO_ES[f] ?? f;

/* Os filtros de estado da aba Pedidos (os chips), com as mesmas regras que contam os números do Resumo. */
const CHIPS: [string, string][] = [["todos", "Todos"], ["musica_erro", "Com erro"], ["musica_pendente", "Pendente envio"], ["musica_entregue", "Entregues"], ["rastreio", "Sem rastreio"]];

const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD" });

/* Quem esgotou as tentativas do reprocessamento automático (ex.: Suno sem crédito).
   Depois de resolver a causa: conta, pergunta e libera — zera as tentativas e já roda
   a rodada (POST /api/es/reprocessar?liberar=1). */
function BotaoReprocessarLimite() {
  const [rodando, setRodando] = useState(false);
  async function liberar() {
    setRodando(true);
    try {
      const c = await fetch("/api/es/reprocessar?liberar=1&simular=1", { method: "POST" }).then(r => r.json());
      const n = c.no_limite || {};
      const total = (n.musica || 0) + (n.envio || 0) + (n.video || 0) + (n.estilo || 0);
      if (!c.success) { alert(c.error || "Não deu pra contar."); return; }
      if (!total) { alert("Nenhum pedido no limite."); return; }
      if (!confirm(`${n.musica} música(s), ${n.envio} envio(s), ${n.video} vídeo(s) e ${n.estilo} estilo(s) no limite.\n\nJá resolveu a causa (ex.: crédito da Suno)? Liberar e reprocessar agora?`)) return;
      const r = await fetch("/api/es/reprocessar?liberar=1", { method: "POST" }).then(r => r.json());
      if (!r.success) { alert(r.error || "Não deu pra reprocessar."); return; }
      const disparados = ["musica", "smtp", "video", "estilo", "cartoon"].reduce((t, k) => t + (r[k]?.length || 0), 0);
      const lib = Object.values(r.liberados || {}).reduce((t: number, v: any) => t + v, 0);
      alert(`${lib} liberado(s) · ${disparados} disparado(s) agora.\nO resto sai nas próximas rodadas automáticas (a cada 10 min; envio e estilo esperam 30 min).`);
    } catch {
      alert("Não deu pra falar com o painel. Tente de novo.");
    } finally {
      setRodando(false);
    }
  }
  return (
    <button type="button" onClick={liberar} disabled={rodando} className="btn tinto">
      {rodando ? "Reprocessando…" : "↻ Reprocessar os que estão no limite"}
    </button>
  );
}

/* O Resumo: o total de pedidos pagos, o que precisa de atenção, o rastreio por venda e as entregas
   por produto. Cada número abre a lista com a MESMA regra que o contou. */
function ResumoEs({ r, abrir }: { r: ResumoEs; abrir: (chave: string) => void }) {
  const { musica, pagina, estilo, video } = r.entregas;
  const semRastreio = r.rastreio.filter(x => x.sem_rastreio > 0);
  const totalSemRastreio = semRastreio.reduce((t, x) => t + x.sem_rastreio, 0);

  /* Só o que é trabalho da operação. "Aguardando" (fotos do cliente, música
     ficar pronta) e "em produção" são o fluxo andando, não pendência. */
  const atencao: { chave: string; texto: string; erro?: boolean }[] = [];
  if (musica.erro)      atencao.push({ chave: "musica_erro", texto: `${musica.erro} música(s) com erro de geração`, erro: true });
  if (musica.pendente)  atencao.push({ chave: "musica_pendente", texto: `${musica.pendente} música(s) sem entregar` });
  if (pagina.erro)      atencao.push({ chave: "pagina_erro", texto: `${pagina.erro} página(s) travada(s) por erro na música`, erro: true });
  if (pagina.pendente)  atencao.push({ chave: "pagina_pendente", texto: `${pagina.pendente} página(s) sem entregar` });
  if (estilo.erro)      atencao.push({ chave: "estilo_erro", texto: `${estilo.erro} estilo(s) extra(s) com erro de geração`, erro: true });
  if (estilo.pendente)  atencao.push({ chave: "estilo_pendente", texto: `${estilo.pendente} estilo(s) extra(s) sem entregar` });
  if (video.sem_confirmacao) atencao.push({ chave: "video_sem_confirmacao", texto: `${video.sem_confirmacao} confirmação(ões) de vídeo não enviada(s)` });
  if (video.erro)       atencao.push({ chave: "video_erro", texto: `${video.erro} vídeo(s) com erro`, erro: true });
  if (video.pendente)   atencao.push({ chave: "video_pendentes", texto: `${video.pendente} vídeo(s) pendente(s) de envio` });
  if (totalSemRastreio) atencao.push({ chave: "rastreio", texto: `${totalSemRastreio} venda(s) sem rastreio (${semRastreio.map(x => `${x.oferta}: ${x.sem_rastreio}`).join(" · ")})` });

  const totalVendas = r.rastreio.reduce((t, x) => t + x.vendas, 0);
  const totalRastreadas = r.rastreio.reduce((t, x) => t + x.rastreadas, 0);
  const receitaTotal = r.rastreio.reduce((t, x) => t + x.receita, 0);
  const upsells = totalVendas - (r.rastreio.find(x => x.oferta === "front")?.vendas ?? 0);

  const cortes = (p: string, todos: string, pend = `${p}_pendente`): Record<Corte, string> =>
    ({ todos, ok: `${p}_entregue`, pend, erro: `${p}_erro`, rastreio: `sem_rastreio_${p}` });

  return (
    <>
      <Caixa rotulo="PEDIDOS PAGOS" valor={num(musica.compraram)} nota={`+ ${num(upsells)} upsell(s) · receita ${usd(receitaTotal)}`} itens={[
        { rotulo: "Entregues", valor: num(musica.entregue), onClick: () => abrir("musica_entregue") },
        { rotulo: "Pendentes", valor: num(musica.pendente), onClick: () => abrir("musica_pendente") },
        { rotulo: "Com erro",  valor: num(musica.erro),     onClick: () => abrir("musica_erro") },
      ]} />
      <div className="colunas">
        <div>
          <Atencao itens={atencao.map((a) => ({ ...a, onClick: () => abrir(a.chave) }))}>
            <BotaoReprocessarLimite />
          </Atencao>

          {/* Rastreio — por venda. A linha abre as vendas; o selo, as que ficaram sem rastreio. */}
          <div className="sec">
            <h2>Rastreio <span>por venda</span></h2>
            <div className="grupo">
              {r.rastreio.map(x => (
                <div key={x.oferta} className="linha">
                  <button type="button" className="cobre" aria-label={`Abrir ${x.rotulo}`} disabled={!x.vendas} onClick={() => abrir(`venda_${x.oferta}`)} />
                  <span className="ic">📍</span>
                  <span className="tx">
                    <b>{x.rotulo}</b>
                    <span>{num(x.rastreadas)} rastreada(s) · {usd(x.receita)}</span>
                    {x.sem_rastreio > 0 && (
                      <span className="pils">
                        <button type="button" className="sobe" onClick={() => abrir(`sem_rastreio_${x.oferta}`)}><Pil tom="sol">{num(x.sem_rastreio)} sem rastreio ›</Pil></button>
                      </span>
                    )}
                  </span>
                  <span className="dir"><b className={`num${x.vendas ? "" : " nada"}`}>{num(x.vendas)}</b><span>vendas</span></span>
                </div>
              ))}
              <div className="linha total">
                <span className="ic">Σ</span>
                <span className="tx"><b>Total</b><span>{num(totalRastreadas)} rastreada(s) · {usd(receitaTotal)}</span></span>
                <span className="dir"><b className="num">{num(totalVendas)}</b><span>vendas</span></span>
              </div>
            </div>
          </div>
        </div>

        <div>
          {/* Entregas — uma barra por produto: entregue · pendente · erro, e quem ficou sem rastreio */}
          <div className="sec">
            <h2>Entregas <span>por produto</span></h2>
            <div className="grupo">
              <BarraEntrega nome="🎵 Música" total={musica.compraram} ok={musica.entregue} pend={musica.pendente} erro={musica.erro}
                semRastreio={musica.sem_rastreio} ver={(c) => abrir(cortes("musica", "musica")[c])} />
              <BarraEntrega nome="✨ Página Premium" nota="up1 · ds1 · ds3" total={pagina.compraram} ok={pagina.entregue} pend={pagina.pendente} erro={pagina.erro}
                semRastreio={pagina.sem_rastreio} ver={(c) => abrir(cortes("pagina", "pagina")[c])} />
              <BarraEntrega nome="🎶 Estilo extra" nota="up2 · ds2 · ds3" total={estilo.compraram} ok={estilo.entregue} pend={estilo.pendente} erro={estilo.erro}
                semRastreio={estilo.sem_rastreio} ver={(c) => abrir(cortes("estilo", "estilo")[c])} />
              <BarraEntrega nome="🎬 Vídeo" nota="funil antigo · up2 · ds2 · ds3" total={video.compraram} ok={video.entregue} pend={video.pendente} erro={video.erro}
                semRastreio={video.sem_rastreio} ver={(c) => abrir(cortes("video", "video", "video_pendentes")[c])} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// Etiqueta de oferta do funil (up1 / up2 / ds) com a cor do status
function Oferta({ label, status }: { label: string; status?: string | null }) {
  if (!status) return null;
  return <Pil tom={status === "pago" ? "ok" : status === "recusado" ? "cinza" : "sol"}>{label}</Pil>;
}

/* Uma linha da lista: a faixa da esquerda avisa do que está parado (vermelho = pago sem música;
   amarelo = algo gerado e não entregue). As etiquetas up1/up2/ds são do funil. Sem linha de vídeo,
   o up2/ds é uma música extra: o estilo extra (com estilo2) ou as músicas 2 e 3 dos pedidos
   antigos dos EUA. A linha inteira abre o pedido. */
function LinhaPedido({ p }: { p: PedidoEs }) {
  const gerada      = p.gerou_musica || !!p.link_audio || !!p.link_pagina;
  const alertaPago  = p.status === "pago" && !gerada;
  const naoEntregue = gerada && !p.entrega_email;
  const entregue    = !!p.entrega_email;

  // Sem vídeo, o up2/ds é música extra: estilo extra, ou as duas do US antigo
  const extrasAntigas = !p.video && (p.up2_status === "pago" || p.ds_status === "pago");
  const extrasAbertas = extrasAntigas && !p.up_entrega_email;
  const video = p.video ? estadoVideoEs(p.video) : null;

  return (
    <Link href={`/dashboard/es/pedido/${p.id}`} className={`linha ${alertaPago ? "erro" : naoEntregue || extrasAbertas ? "pend" : ""}`}>
      <span className="mono">{(p.nome || "?").trim().charAt(0).toUpperCase() || "?"}</span>
      <span className="tx">
        <b>{p.nome || "(sem nome)"}</b>
        <span>{p.email?.split("?")[0]}</span>
        {(p.plano || p.estilo) && <span>{[p.plano, p.estilo && `${p.estilo}${p.estilo2 ? ` + ${p.estilo2}` : ""}`].filter(Boolean).join(" · ")}</span>}
        <span className="pils">
          <Pil tom={TOM_STATUS[p.status] ?? "cinza"}>{p.status}</Pil>
          {p.funil !== undefined && (p.funil === "abc-es-v3" ? <Pil tom="forte">V3</Pil> : <Pil>V2</Pil>)}
          {p.canal && <Pil tom="sol">{ROTULO_CANAL[`canal:${p.canal}`] ?? p.canal}</Pil>}
          <Oferta label="up1" status={p.up1_status} />
          <Oferta label="up2" status={p.up2_status} />
          <Oferta label="ds"  status={p.ds_status} />
          {alertaPago    && <Pil tom="ruim">pago — música não gerada</Pil>}
          {naoEntregue   && <Pil tom="sol">música gerada — aguardando entrega</Pil>}
          {entregue      && <Pil tom="ok">✓ entregue</Pil>}
          {video && <Pil tom={TOM_VIDEO[video.chave] ?? "cinza"}>🎬 Vídeo: {video.rotulo}</Pil>}
          {extrasAbertas && <Pil tom="sol">{p.estilo2 ? `🎶 estilo extra (${p.estilo2}) não entregue` : "músicas extras (pedido antigo) não entregues"}</Pil>}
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

function DashboardUsContent() {
  const { data: session, status: sessao } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAdmin = (session?.user as any)?.role === "ADMIN";

  // Busca
  const [busca, setBusca]           = useState(searchParams.get("q") ?? "");
  const [resultados, setResultados] = useState<PedidoEs[]>([]);
  const [carregandoBusca, setCarregandoBusca] = useState(false);
  const [erroBusca, setErroBusca]   = useState("");
  const [buscaFeita, setBuscaFeita] = useState(false);

  // Resumo (entregas + rastreio): sempre o total, sem data nem plano
  const [resumo, setResumo] = useState<ResumoEs | null>(null);

  // Filtro da lista — estado espelhado na URL
  const [filtroAtivo, setFiltroAtivo] = useState<string | null>(searchParams.get("view"));
  const [filtroData, setFiltroData]   = useState(searchParams.get("data") ?? "");
  const [filtroDesde, setFiltroDesde] = useState(searchParams.get("desde") ?? "");
  const [filtroAte, setFiltroAte]     = useState(searchParams.get("ate") ?? "");
  const [filtroPlano, setFiltroPlano] = useState(searchParams.get("plano") ?? "");
  const [planos, setPlanos]           = useState<string[]>([]);
  const [pedidosFiltro, setPedidosFiltro] = useState<PedidoEs[]>([]);
  const [paginaAtual, setPaginaAtual]     = useState(parseInt(searchParams.get("page") ?? "1"));
  const [totalPaginas, setTotalPaginas]   = useState(1);
  const [totalFiltro, setTotalFiltro]     = useState(0);
  const [carregandoFiltro, setCarregandoFiltro] = useState(false);

  /* A aba vem da URL: ?aba=mais, ?aba=pedidos, ou qualquer filtro/busca (= Pedidos). Sem nada, o Resumo. */
  const naLista = ["view", "q", "plano", "data", "desde", "ate"].some((k) => searchParams.get(k));
  const aba = searchParams.get("aba") === "mais" ? "mais" : searchParams.get("aba") === "pedidos" || naLista || !isAdmin ? "pedidos" : "resumo";

  /* `empilha`: vindo do Resumo, a lista entra no histórico (o voltar do celular volta ao Resumo);
     mexer nos filtros dentro de Pedidos só troca o endereço. */
  const carregarFiltro = useCallback(async (
    filtro: string, pagina = 1, data = "", desde = "", ate = "", plano = "", empilha = false,
  ) => {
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
    if (empilha) router.push(`/dashboard/es?${params.toString()}`); else router.replace(`/dashboard/es?${params.toString()}`);
    try {
      const apiParams = new URLSearchParams({ filtro, page: String(pagina) });
      if (data)  apiParams.set("data", data);
      if (desde) apiParams.set("desde", `${desde}:00-04:00`);
      if (ate)   apiParams.set("ate", `${ate}:00-04:00`);
      if (plano) apiParams.set("plano", plano);
      const res  = await fetch(`/api/es/pedidos?${apiParams.toString()}`);
      const json = await res.json();
      setPedidosFiltro(json.pedidos ?? []);
      setTotalPaginas(json.pages ?? 1);
      setTotalFiltro(json.total ?? 0);
    } finally {
      setCarregandoFiltro(false);
    }
  }, [router]);

  const executarBusca = useCallback(async (q: string) => {
    setFiltroAtivo(null);
    setFiltroData(""); setFiltroDesde(""); setFiltroAte(""); setFiltroPlano("");
    setCarregandoBusca(true);
    setErroBusca("");
    setResultados([]);
    setBuscaFeita(false);
    try {
      const res  = await fetch(`/api/es/search?${new URLSearchParams({ q })}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro na busca");
      setResultados(data);
      setBuscaFeita(true);
    } catch (e: any) {
      setErroBusca(e.message);
    } finally {
      setCarregandoBusca(false);
    }
  }, []);

  useEffect(() => {
    const q     = searchParams.get("q");
    const view  = searchParams.get("view");
    const page  = parseInt(searchParams.get("page") ?? "1");
    const data  = searchParams.get("data") ?? "";
    const desde = searchParams.get("desde") ?? "";
    const ate   = searchParams.get("ate") ?? "";
    const plano = searchParams.get("plano") ?? "";
    if (q) { setBusca(q); executarBusca(q); }
    if (view || plano) { carregarFiltro(view ?? "todos", page, data, desde, ate, plano); }
  }, []);

  // Planos e o Resumo apenas quando a sessão confirmar admin
  useEffect(() => {
    if (!isAdmin) return;
    fetch("/api/es/planos").then(r => r.json()).then(setPlanos).catch(() => {});
    fetch("/api/es/resumo").then(r => (r.ok ? r.json() : null)).then(setResumo).catch(() => {});
  }, [isAdmin]);

  // Entrou em Pedidos sem nada escolhido (pela aba): mostra todos
  const semEscolha = aba === "pedidos" && isAdmin && !filtroAtivo && !buscaFeita && !carregandoBusca && !searchParams.get("q");
  useEffect(() => {
    if (semEscolha) carregarFiltro("todos");
  }, [semEscolha, carregarFiltro]);

  /* Um número do Resumo abre a lista com a mesma regra que o contou — sem data nem plano, para bater com o total. */
  const abrir = (filtro: string) => carregarFiltro(filtro, 1, "", "", "", "", true);
  const filtrar = (filtro: string) => carregarFiltro(filtro, 1, filtroData, filtroDesde, filtroAte, filtroPlano);

  function handleDataChange(nova: string) {
    carregarFiltro(filtroAtivo ?? "todos", 1, nova, "", "", filtroPlano);
  }
  function handleDesdeChange(novo: string) {
    carregarFiltro(filtroAtivo ?? "todos", 1, "", novo, filtroAte, filtroPlano);
  }
  function handleAteChange(novo: string) {
    carregarFiltro(filtroAtivo ?? "todos", 1, "", filtroDesde, novo, filtroPlano);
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
    router.replace(`/dashboard/es?q=${encodeURIComponent(busca.trim())}`);
    executarBusca(busca.trim());
  }

  if (sessao === "loading") return <p className="conta">Carregando…</p>;

  const semFiltroExtra = !filtroData && !filtroDesde && !filtroAte && !filtroPlano;
  const contagem: Record<string, number | undefined> = resumo && semFiltroExtra
    ? { musica_erro: resumo.entregas.musica.erro, musica_pendente: resumo.entregas.musica.pendente, musica_entregue: resumo.entregas.musica.entregue }
    : {};
  const foraDosChips = !!filtroAtivo && !CHIPS.some(([k]) => k === filtroAtivo);

  return (
    <>
      {aba === "resumo" && (
        <>
          <Titulo sobre="abcMusic · LATAM">Resumo</Titulo>
          {resumo ? <ResumoEs r={resumo} abrir={abrir} /> : <p className="conta">Carregando…</p>}
        </>
      )}

      {aba === "pedidos" && (
        <>
          <Titulo sobre="abcMusic · LATAM">Pedidos</Titulo>
          <form onSubmit={handleBuscar} className="buscar">
            <input type="text" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="E-mail do cliente ou ID do pedido" className="busca" />
            <button type="submit" disabled={carregandoBusca || !busca.trim()}>{carregandoBusca ? "Buscando…" : "Buscar"}</button>
          </form>
          {erroBusca && <p className="erro-msg">{erroBusca}</p>}

          {/* Resultado da busca */}
          {buscaFeita && (
            <>
              <p className="conta">
                {resultados.length} pedido(s) encontrado(s) ·{" "}
                <button type="button" style={{ color: "var(--terracota)", fontWeight: 600 }}
                  onClick={() => { setBuscaFeita(false); setBusca(""); router.replace("/dashboard/es?aba=pedidos"); }}>✕ limpar busca</button>
              </p>
              {resultados.length > 0 && <div className="grupo">{resultados.map(p => <LinhaPedido key={p.id} p={p} />)}</div>}
            </>
          )}

          {/* Filtros e lista — apenas admin, ocultos durante a busca */}
          {isAdmin && !buscaFeita && (
            <>
              <div className="rolar">
                {foraDosChips && <button type="button" className="chip sel">{rotuloFiltro(filtroAtivo!)}</button>}
                {CHIPS.map(([k, rotulo]) => (
                  <button key={k} type="button" className={`chip${filtroAtivo === k ? " sel" : ""}`} onClick={() => filtrar(k)}>
                    {rotulo}{contagem[k] != null && <b>{num(contagem[k]!)}</b>}
                  </button>
                ))}
              </div>
              <FiltrosFinos dia={filtroData} de={filtroDesde} ate={filtroAte} comHora
                onDia={handleDataChange} onDe={handleDesdeChange} onAte={handleAteChange} onLimpar={limparFiltroData}>
                {planos.map((p) => (
                  <button key={p} type="button" className={`chip fino${filtroPlano === p ? " sel" : ""}`} onClick={() => handlePlanoClick(p)}>{ROTULO_CANAL[p] ?? p}</button>
                ))}
              </FiltrosFinos>

              {carregandoFiltro ? <p className="conta">Carregando…</p> : (
                <>
                  <p className="conta">
                    {filtroAtivo ? rotuloFiltro(filtroAtivo) : "Todos os pedidos"} · {num(totalFiltro)} pedido(s)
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
          <Titulo sobre="abcMusic · LATAM">Mais</Titulo>
          <div className="grupo" style={{ marginTop: 14 }}>
            {isAdmin && (
              <>
                <Link href="/dashboard/recuperacao?op=es" className="linha">
                  <span className="ic">🎁</span>
                  <span className="tx"><b>Recuperação</b><span>e-mail de recuperação e o motivo de quem não comprou</span></span>
                  <span className="seta">›</span>
                </Link>
                <Link href="/dashboard/es/cancelados" className="linha">
                  <span className="ic">🚫</span>
                  <span className="tx"><b>Cancelados</b><span>pedidos pagos com e-mail inválido</span></span>
                  <span className="seta">›</span>
                </Link>
              </>
            )}
            <button type="button" className="linha" onClick={() => signOut({ callbackUrl: "/login" })}>
              <span className="ic">↩</span>
              <span className="tx"><b>Sair</b><span>Olá, {session?.user?.name}</span></span>
              <span className="seta">›</span>
            </button>
          </div>
        </>
      )}

      <Abas op="es" ativa={aba} />
    </>
  );
}

export default function DashboardUsPage() {
  return (
    <Suspense fallback={<p className="conta">Carregando…</p>}>
      <DashboardUsContent />
    </Suspense>
  );
}
