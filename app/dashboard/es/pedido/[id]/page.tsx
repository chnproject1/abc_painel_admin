"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useParams, useRouter } from "next/navigation";
import { liberacoes, dsTipoDe, DS_ROTULO } from "@/lib/es-ofertas";
import { PRODUCAO_LABEL, estadoVideoEs as estadoVideoEs_ } from "@/lib/video-estado";

interface PedidoEs {
  id: string;
  nome: string;
  email: string;
  nomefiscal?: string;
  comprador?: string;
  zip_code?: string;
  pais?: string;
  upsell_payment_id?: string;
  upsell_erro?: string;
  plano: string;
  idioma?: string;
  status: string;
  up1_status?: string | null;
  up2_status?: string | null;
  ds_status?: string | null;
  estilo?: string;
  estilo2?: string | null;   // estilo extra (up2/ds2/ds3) — vazio = funil antigo
  letra?: string;

  gerou_musica: boolean;
  erro_geracao?: boolean;
  song_id?: string;
  link_pagina?: string;
  link_basica?: string;
  link_audio?: string;
  link_mp4?: string;
  data_entrega?: string;
  entrega_email: boolean;

  pagina_entrega_email: boolean;
  pagina_data_entrega?: string;

  up_gerou_musica: boolean;
  up_erro_geracao?: boolean;
  song_id2?: string;
  link_pagina2?: string;
  link_basica2?: string;
  link_audio2?: string;
  song_id3?: string;
  link_pagina3?: string;
  link_basica3?: string;
  link_audio3?: string;
  up_data_entrega?: string;
  up_entrega_email: boolean;

  data_pedido?: string;
  valor?: string;
  up1_valor?: string;
  up2_valor?: string;
  ds_valor?: string;

  // Rastreio por oferta (UTMify/Meta/TikTok) — só vem pro admin
  rastreado?: boolean;
  up1_rastreado?: boolean;
  up2_rastreado?: boolean;
  ds_rastreado?: boolean;
  reprocesso_musica?: number; reprocesso_envio?: number; reprocesso_pagina?: number; reprocesso_video?: number;
  up_tentativa_geracao?: number;   // reprocessos do estilo extra
  reprocesso_em?: string | null;
  // Recuperação (/api/es/recuperacao): e-mail com desconto e pedido "filho"
  recuperacao?: number; recuperacao_em?: string | null;
  recovery_id?: string | null; funil?: string | null;
  recuperacao_motivo?: string | null; recuperacao_entrega?: string | null;

  // Vídeo (upsell 2 / downsell com vídeo): só existe em pedido novo (LATAM)
  video?: {
    producao: string; entrega_email: boolean; erro_msg?: string | null; fotos_qtd: number; tentativas: number;
    rastreado?: boolean;
    envio_confirmacao?: boolean; envio_confirmacao_em?: string | null;
    aberto_em?: string | null; fotos_em?: string | null; concluido_em?: string | null; entregue_em?: string | null;
    atualizado_em?: string | null; criado_em?: string | null;
    link: string; ver_link: string; video_url?: string | null;
    cartoon?: boolean; lookalike?: boolean;   // vídeo com letra (Order 1) / + fotos (Plus)
    versao?: 1 | 2;                           // 2 = feito com a música do outro ritmo (escolha no app)
  } | null;
  /* livro da canção (vendido pelo app); null = este pedido não tem */
  libro?: { estado: "fotos" | "criando" | "pronto"; fotos_qtd: number; textos_qtd: number; link: string; valor: number } | null;
  /* funil de 2026-10-30: por qual oferta (up1…ds4) cada produto entrou; null = funil antigo */
  canal?: string | null;   // "app" | "premium"; vazio = quiz
  /* de qual quiz veio (V3 = funil abc-es-v3) e, na V3 paga, a conta do cliente no app — o mesmo que o atendimento mostra */
  versao?: "V3" | "V2";
  app?: { senha: boolean; premium_ate: string | null; link: string | null } | null;
  ofertas_novas?: { novo: boolean; video: string | null; pagina: string | null; estilo: string | null } | null;
  bump1?: string | null; bump1_valor?: string | null;   // order bump 1 (vídeo com letra, Plus = + fotos)
  bump2?: string | null; bump2_valor?: string | null;   // order bump 2 (livre)
}

interface Toast { tipo: "ok" | "erro"; texto: string }

const STATUS_COR: Record<string, string> = {
  pendente:  "bg-gray-100 text-gray-600",
  pago:      "bg-green-100 text-green-700",
  recuperado: "bg-amber-100 text-amber-700",
  recusado:  "bg-gray-100 text-gray-400",
  cancelado: "bg-red-100 text-red-700",
};

const usd = (v?: string | null) =>
  v == null ? null : Number(v).toLocaleString("en-US", { style: "currency", currency: "USD" });

export default function PedidoEsPage() {
  const { id } = useParams();
  const { data: session } = useSession();
  const router = useRouter();

  const [pedido, setPedido] = useState<PedidoEs | null>(null);
  const [naoEncontrado, setNaoEncontrado] = useState(false);

  const [letra, setLetra]   = useState("");
  const [estilo, setEstilo] = useState("");
  const [letraSalva, setLetraSalva]   = useState("");
  const [estiloSalvo, setEstiloSalvo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const temAlteracao = letra !== letraSalva || estilo !== estiloSalvo;

  const [toast, setToast] = useState<Toast | null>(null);
  const [acionando, setAcionando] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState(false);

  const isAdmin = (session?.user as any)?.role === "ADMIN";

  function mostrarToast(tipo: "ok" | "erro", texto: string) {
    setToast({ tipo, texto });
    setTimeout(() => setToast(null), 4000);
  }

  useEffect(() => {
    fetch(`/api/es/pedido/${id}`)
      .then(async (r) => {
        if (r.status === 404) { setNaoEncontrado(true); return null; }
        return r.json();
      })
      .then((data) => {
        if (!data) return;
        setPedido(data);
        setLetra(data.letra ?? "");
        setEstilo(data.estilo ?? "");
        setLetraSalva(data.letra ?? "");
        setEstiloSalvo(data.estilo ?? "");
      })
      .catch(() => setNaoEncontrado(true));
  }, [id]);

  async function cancelarPedido() {
    if (!confirm("Marcar como contato inválido? O pedido sairá das listas de pendentes e erros.")) return;
    setCancelando(true);
    try {
      const res = await fetch(`/api/es/pedido/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelado" }),
      });
      if (!res.ok) throw new Error("Erro ao cancelar");
      setPedido(prev => prev ? { ...prev, status: "cancelado" } : prev);
      mostrarToast("ok", "Pedido marcado como contato inválido.");
    } catch {
      mostrarToast("erro", "Erro ao atualizar o pedido.");
    } finally {
      setCancelando(false);
    }
  }

  async function salvarLetra() {
    setSalvando(true);
    try {
      const res = await fetch(`/api/es/pedido/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ letra, estilo }),
      });
      if (!res.ok) throw new Error("Erro ao salvar");
      setLetraSalva(letra);
      setEstiloSalvo(estilo);
      mostrarToast("ok", "Alterações salvas!");
    } catch {
      mostrarToast("erro", "Erro ao salvar a letra.");
    } finally {
      setSalvando(false);
    }
  }

  // Troca a capa da página da música 1 (Supabase: Storage + presentes.cover_url)
  async function trocarCapa(foto: File) {
    const fd = new FormData();
    fd.append("foto", foto);
    try {
      const res = await fetch(`/api/es/pedido/${id}/capa`, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Erro ao trocar a capa (HTTP ${res.status})`);
      mostrarToast("ok", "Capa trocada! A página já mostra a foto nova.");
    } catch (e: any) {
      mostrarToast("erro", e.message || "Erro ao trocar a capa.");
    }
  }

  // Dispara os fluxos n8n da operação ES (LATAM)
  async function acionar(tipo: string, alvo?: string) {
    const chave = alvo ? tipo + ":" + alvo : tipo;
    setAcionando(chave);
    try {
      const res = await fetch("/api/es/trigger/" + id, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo, ...(alvo ? { alvo } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao acionar");
      /* livro: não vai pra produção — a tela só relê como ele ficou */
      if (tipo === "libro_textos" || tipo === "libro_fotos") {
        const d = await fetch(`/api/es/pedido/${id}`).then(r => r.json()).catch(() => null);
        if (d && "libro" in d) setPedido(prev => prev ? { ...prev, libro: d.libro } : prev);
        mostrarToast("ok", tipo === "libro_textos" ? "Textos do livro refeitos." : "Fotos retiradas: o cliente escolhe outras no app.");
        return;
      }
      mostrarToast("ok", tipo === "envio" || tipo === "envio_smtp" || tipo === "confirmacao_video" ? "Enviado ao cliente." : "Enviado para produção.");
    } catch (e: any) {
      mostrarToast("erro", e.message || "Erro ao acionar o fluxo.");
    } finally {
      setAcionando(null);
    }
  }

  if (naoEncontrado) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-gray-50">
        <p className="text-gray-500">Pedido não encontrado.</p>
        <button onClick={() => router.push("/dashboard/es")} className="text-sm text-avocado-600 hover:text-avocado-700 font-medium">
          ← Voltar ao dashboard ES
        </button>
      </div>
    );
  }

  if (!pedido) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-gray-500">Carregando...</p>
      </div>
    );
  }

  const musicaGerada = pedido.gerou_musica || !!pedido.link_audio || !!pedido.link_pagina;
  /* O que o cliente tem direito: regra em lib/es-ofertas.ts. As páginas Premium
     são sempre geradas; a oferta só decide se o link vai no e-mail. */
  const lib = liberacoes(pedido);
  const entregaPagina = lib.pagina;
  // Pedido novo: up2 = estilo extra (estilo2), música 2 nas colunas *2.
  // Funil anterior (LATAM): up2 = vídeo, com linha em PedidoVideoEs.
  // Pedido antigo (EUA): up2 = músicas 2 e 3, sem linha de vídeo.
  const temVideo  = !!pedido.video;
  const temEstilo = lib.estilo;
  /* Pedido com quadro por produto (ofertas_novas) nunca é o pacote antigo dos EUA:
     a API só manda o quadro antigo quando há `versoes` (ou vídeo com fotos). */
  const temExtras = !pedido.ofertas_novas && !temVideo && !temEstilo && (pedido.up2_status === "pago" || pedido.ds_status === "pago");
  const dsTipo = pedido.ds_status === "pago" ? dsTipoDe(pedido) : null;
  // Nenhuma oferta do funil pode ser paga sem a venda inicial ter sido paga:
  // se isso acontece, o checkout registrou o upsell mas não a confirmação.
  const ofertaPaga = entregaPagina || lib.video || temEstilo || temExtras;
  const vendaInconsistente = ofertaPaga && pedido.status !== "pago";
  const estadoVideoEs = temVideo ? estadoVideoEs_(pedido.video!) : null;
  /* V3: a Página Premium vem sempre incluída e vai no mesmo e-mail da música; o resto se compra no app */
  const v3 = pedido.versao === "V3";
  const dataCurta = (d: string) => new Date(d).toLocaleDateString("pt-BR");

  return (
    <div className="min-h-screen bg-gray-50">
      {toast && (
        <div className={`fixed top-5 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-lg text-sm font-medium ${
          toast.tipo === "ok" ? "bg-avocado-600 text-white" : "bg-red-600 text-white"
        }`}>
          {toast.tipo === "ok" ? "✓" : "✕"} {toast.texto}
        </div>
      )}

      <header className="bg-white border-b border-gray-200 px-4 sm:px-6 py-4 flex items-center gap-3">
        <button onClick={() => router.back()} className="text-sm text-gray-500 hover:text-gray-800 font-medium shrink-0">
          ← Voltar
        </button>
        <button onClick={() => router.push("/dashboard/es")} className="text-sm text-gray-500 hover:text-gray-800 font-medium shrink-0">
          ⌂ Início
        </button>
        <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-base font-bold text-gray-900 truncate">{pedido.nome}</h1>
          <span className="text-xs font-medium px-2 py-1 rounded-full bg-blue-50 text-blue-700 shrink-0">{pedido.pais === "US" ? "🇺🇸 US" : "🌎 LATAM"}</span>
          <span className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ${STATUS_COR[pedido.status] ?? "bg-gray-100 text-gray-600"}`}>
            {pedido.status}
          </span>
          {/* de qual quiz veio e, na V3 paga, a conta no app: os mesmos selos do atendimento */}
          {pedido.versao && (
            <span className={`text-xs font-semibold px-2 py-1 rounded-full shrink-0 ${v3 ? "bg-indigo-100 text-indigo-700" : "bg-gray-100 text-gray-600"}`}>{pedido.versao}</span>
          )}
          {pedido.app && (
            <span className={`text-xs font-medium px-2 py-1 rounded-full shrink-0 ${pedido.app.senha ? "bg-avocado-100 text-avocado-700" : "bg-orange-100 text-orange-700"}`}>
              App: {pedido.app.senha ? "com senha" : "sem senha"}
            </span>
          )}
          {pedido.app?.premium_ate && (
            <span className="text-xs font-medium px-2 py-1 rounded-full shrink-0 bg-amber-100 text-amber-800">⭐ Premium até {dataCurta(pedido.app.premium_ate)}</span>
          )}
          {/* de onde a música nasceu: o mesmo selo da lista */}
          {pedido.canal && (
            <span className="text-xs font-medium px-2 py-1 rounded-full bg-gray-100 text-gray-700 shrink-0">
              {pedido.canal === "premium" ? "⭐ Premium" : pedido.canal === "app" ? "📱 App" : pedido.canal}
            </span>
          )}
        </div>
        {isAdmin && pedido.status !== "cancelado" && (
          <button
            onClick={cancelarPedido}
            disabled={cancelando}
            className="text-xs border border-red-200 text-red-400 hover:bg-red-50 hover:border-red-400 hover:text-red-600 disabled:opacity-50 font-medium rounded-lg px-3 py-1.5 transition-colors shrink-0"
          >
            {cancelando ? "..." : "Contato inválido"}
          </button>
        )}
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-4">

        {/* Funil de ofertas */}
        <section className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">Funil de ofertas</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {/* Rastreio por oferta: cada uma é um pedido próprio na UTMify. Só admin. */}
            <OfertaBox titulo="Venda inicial" descricao="Música 1"        status={pedido.status}     valor={usd(pedido.valor)}     rastreado={isAdmin ? pedido.rastreado : undefined} />
            {pedido.ofertas_novas ? (() => {
              /* Funil de 2026-10-30: um quadro por PRODUTO, com a oferta pela qual entrou */
              const o = pedido.ofertas_novas;
              /* funil anterior: up1 = página, up2 = estilo, um downsell só */
              const rot = (of: string | null) => of ? of.toUpperCase() + (o.novo ? "" : " (funil anterior)") : "não comprado";
              const temVideoLetra = !!pedido.bump1 && pedido.bump1.includes("video");
              /* Funil anterior: produto que entrou pelo downsell (ds1/ds2/ds3) mostra o
                 status e o valor do DOWNSELL, não o do upsell que a pessoa recusou. */
              const peloDs = (of: string | null) => !o.novo && !!of && of.startsWith("ds");
              const paginaDs = peloDs(o.pagina), estiloDs = peloDs(o.estilo);
              /* V3: a página vem incluída, a oferta depois da compra é o abcPremium, e estilo e vídeo se compram no app */
              if (v3) return (<>
                <OfertaBox titulo="Página Premium" descricao="incluída na V3" status={pedido.status === "pago" ? "pago" : null} rotulo={pedido.status === "pago" ? "incluída" : undefined} />
                <OfertaBox titulo="abcPremium" descricao="assinatura · oferta depois da compra" status={pedido.app?.premium_ate ? "pago" : null}
                  rotulo={pedido.app?.premium_ate ? `assina até ${dataCurta(pedido.app.premium_ate)}` : "não assina"} />
                <OfertaBox titulo="Estilo extra" descricao={o.estilo ? `${pedido.estilo2 ?? "Estilo"} · ${rot(o.estilo)}` : "vendido no app"} status={o.estilo ? "pago" : null} valor={o.estilo ? usd(pedido.up2_valor) : null} rastreado={isAdmin && o.estilo ? pedido.up2_rastreado : undefined} />
                <OfertaBox titulo="Vídeo com letra" descricao={o.video ? `Comprado no ${rot(o.video)}` : "vendido no app"} status={temVideoLetra ? "pago" : null} valor={temVideoLetra ? usd(pedido.bump1_valor) : null} rastreado={isAdmin ? pedido.video?.rastreado : undefined} />
              </>);
              return (<>
                <OfertaBox titulo="Página Premium" descricao={o.pagina ? `Comprada no ${rot(o.pagina)}` : o.novo ? "up1 · ds1 · ds4" : "up1 · ds (funil anterior)"} status={paginaDs ? pedido.ds_status : pedido.up1_status} valor={usd(paginaDs ? pedido.ds_valor : pedido.up1_valor)} rastreado={isAdmin ? (paginaDs ? pedido.ds_rastreado : pedido.up1_rastreado) : undefined} />
                <OfertaBox titulo="Estilo extra" descricao={o.estilo ? `${pedido.estilo2 ?? "Estilo"} · ${rot(o.estilo)}` : o.novo ? "up2 · ds2 · ds4" : "up2 · ds (funil anterior)"} status={estiloDs ? pedido.ds_status : pedido.up2_status} valor={usd(estiloDs ? pedido.ds_valor : pedido.up2_valor)} rastreado={isAdmin ? (estiloDs ? pedido.ds_rastreado : pedido.up2_rastreado) : undefined} />
                <OfertaBox titulo="Vídeo com letra" descricao={o.video ? `Comprado no ${rot(o.video)}` : o.novo ? "up3 · ds3 · ds4" : "não comprado"} status={temVideoLetra ? "pago" : null} valor={usd(pedido.bump1_valor)} rastreado={isAdmin ? pedido.video?.rastreado : undefined} />
              </>);
            })() : (<>
            <OfertaBox titulo="Upsell 1"      descricao="Página Premium"  status={pedido.up1_status} valor={usd(pedido.up1_valor)} rastreado={isAdmin ? pedido.up1_rastreado : undefined} />
            <OfertaBox titulo="Upsell 2"      descricao={pedido.estilo2 ? `Estilo extra · ${pedido.estilo2}` : temExtras ? "Músicas 2 e 3" : temVideo && !pedido.video?.cartoon ? "Vídeo com fotos" : "Estilo extra"} status={pedido.up2_status} valor={usd(pedido.up2_valor)} rastreado={isAdmin ? pedido.up2_rastreado : undefined} />
            {pedido.bump1 && pedido.bump1 !== "nao" && (
              <OfertaBox titulo="Bump 1" descricao={pedido.bump1.includes("video") ? "Vídeo com letra + fotos (Order 1)" : pedido.bump1} status={pedido.status} valor={usd(pedido.bump1_valor)} />
            )}
            {pedido.bump2 && pedido.bump2 !== "nao" && (
              <OfertaBox titulo="Bump 2" descricao={pedido.bump2} status={pedido.status} valor={usd(pedido.bump2_valor)} />
            )}
            <OfertaBox titulo="Downsell"      descricao={dsTipo ? DS_ROTULO[dsTipo] : (temExtras ? "Página + músicas" : "O que faltou")} status={pedido.ds_status}  valor={usd(pedido.ds_valor)} rastreado={isAdmin ? pedido.ds_rastreado : undefined} />
            </>)}
            {pedido.libro && (
              <OfertaBox titulo="Libro de recuerdos" descricao="Comprado no app" status="pago"
                valor={pedido.libro.valor ? usd(String(pedido.libro.valor)) : "abcPremium (sem cobrança)"} />
            )}
          </div>
        </section>

        {/* Entregas — cinza: comprado, ainda não gerado · amarelo: gerado, não
            enviado · verde: enviado ao cliente */}
        <section className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">Entregas</h2>
          {vendaInconsistente && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">
              <strong>Dado inconsistente:</strong> há oferta do funil paga, mas a venda inicial
              está como <strong>{pedido.status}</strong>. O checkout registrou o upsell e não a
              confirmação de pagamento — verifique o webhook da Stripe para este pedido.
            </p>
          )}
          <div className="divide-y divide-gray-100">
            <Entrega
              label="Música 1 — venda inicial"
              comprado={pedido.status === "pago"}
              gerado={pedido.gerou_musica || !!pedido.link_audio}
              entregue={pedido.entrega_email}
              quando={pedido.data_entrega}
            />
            {v3 ? (
              <Entrega
                label="Página Premium — incluída na V3 (vai no e-mail da música)"
                comprado={pedido.status === "pago"}
                gerado={!!pedido.link_pagina}
                entregue={pedido.entrega_email}
                quando={pedido.data_entrega}
              />
            ) : (
            <Entrega
              label="Página Premium — upsell 1 / downsell"
              comprado={entregaPagina}
              gerado={!!pedido.link_pagina}
              entregue={pedido.pagina_entrega_email}
              quando={pedido.pagina_data_entrega}
            />
            )}
            {temExtras && (
              <Entrega
                label="Músicas 2 e 3 — upsell 2 / downsell (pedido antigo)"
                comprado={temExtras}
                gerado={pedido.up_gerou_musica}
                entregue={pedido.up_entrega_email}
                quando={pedido.up_data_entrega}
              />
            )}
            {temEstilo && (
              <Entrega
                label={`Estilo extra (${pedido.estilo2}) — upsell 2 / downsell`}
                comprado={temEstilo}
                gerado={pedido.up_gerou_musica || !!pedido.link_audio2}
                entregue={pedido.up_entrega_email}
                quando={pedido.up_data_entrega}
              />
            )}
            {temVideo && (
              <Entrega
                label={pedido.video?.cartoon ? "Vídeo com letra + fotos — Order 1" : "Vídeo com fotos — upsell 2 / downsell"}
                comprado={lib.video}
                gerado={!!pedido.video?.video_url}
                entregue={!!pedido.video?.entrega_email}
                quando={pedido.video?.entregue_em}
              />
            )}
          </div>
          {/* Reprocessamento automático (/api/es/reprocessar) — só admin */}
          {isAdmin && pedido.reprocesso_em && (() => {
            const etapas = [
              ["música", pedido.reprocesso_musica], ["envio", pedido.reprocesso_envio],
              ["página", pedido.reprocesso_pagina], ["vídeo", pedido.reprocesso_video],
              ["estilo", temEstilo ? pedido.up_tentativa_geracao : 0],
            ].filter(([, n]) => Number(n) > 0).map(([nome, n]) => `${nome} ${n}×`);
            return (
              <p className="text-xs text-gray-500 mt-4 pt-3 border-t border-gray-100">
                🔁 Reprocessado automaticamente: {etapas.join(" · ")} · último em {new Date(pedido.reprocesso_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
              </p>
            );
          })()}
          {/* Recuperação — só admin */}
          {isAdmin && (pedido.recovery_id || (pedido.recuperacao ?? 0) > 0) && (
            <p className="text-xs text-gray-500 mt-4 pt-3 border-t border-gray-100">
              {pedido.recovery_id ? (
                <>🎁 Pedido de <b>recuperação</b> (preço com desconto) do pedido{" "}
                  <a href={`/dashboard/es/pedido/${pedido.recovery_id}`} className="font-mono text-blue-600 hover:underline">{pedido.recovery_id}</a></>
              ) : (
                <>🎁 E-mail de recuperação enviado{pedido.recuperacao_em ? " em " + new Date(pedido.recuperacao_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : ""}
                  {pedido.recuperacao_entrega === "entregue" ? <> · <b className="text-green-700">✓ entregue</b></>
                    : pedido.recuperacao_entrega ? <> · <b className="text-red-600">✕ não entregue</b> ({pedido.recuperacao_entrega.replace(/^erro:\s*/, "")})</>
                    : <> · <span className="text-gray-400">sem retorno do envio</span></>}
                  {pedido.recuperacao_motivo ? <> · motivo: <b>{pedido.recuperacao_motivo}</b></> : null}
                  {pedido.status === "recuperado" ? <> · <b className="text-amber-700">recuperado</b> (pagou pelo link)</> : null}</>
              )}
            </p>
          )}
        </section>

        {/* Cliente + Pedido */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <section className="bg-white rounded-xl border border-gray-200 p-5">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">Cliente</h2>
            <div className="space-y-3">
              <Campo label="Nome" valor={pedido.nome} />
              <Campo label="E-mail" valor={pedido.email?.split("?")[0]} />
              {isAdmin && (
                <div className="grid grid-cols-2 gap-3">
                  <Campo label="Nome fiscal" valor={pedido.nomefiscal} />
                  <Campo label="Nome no cartão" valor={pedido.comprador} />
                  <Campo label="ZIP code" valor={pedido.zip_code} />
                  <Campo label="País" valor={pedido.pais} />
                </div>
              )}
            </div>
          </section>

          <section className="bg-white rounded-xl border border-gray-200 p-5">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">Pedido</h2>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Plano" valor={pedido.plano} mono />
                <Campo label="Estilo" valor={pedido.estilo2 ? `${pedido.estilo ?? "—"} · extra: ${pedido.estilo2}` : pedido.estilo} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Idioma" valor={pedido.idioma} />
                {pedido.data_entrega && (
                  <Campo label="Entrega principal" valor={new Date(pedido.data_entrega).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} />
                )}
              </div>
              {(temExtras || temEstilo) && pedido.up_data_entrega && (
                <Campo label={temEstilo ? "Entrega do estilo extra" : "Entrega das extras"} valor={new Date(pedido.up_data_entrega).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} />
              )}
              {pedido.data_pedido && (
                <Campo label="Data do pedido" valor={new Date(pedido.data_pedido).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} />
              )}
              <Campo label="ID do pedido" valor={pedido.id} mono />
              <Campo label="Erro no upsell" valor={pedido.upsell_erro} />
            </div>
          </section>
        </div>

        {/* Músicas — um bloco por slot. Todos os links aparecem sempre. */}
        <Musica
          titulo="Música 1 — venda inicial"
          nomeArquivo={pedido.nome}
          songId={pedido.song_id}
          linkPagina={pedido.link_pagina}
          linkBasica={pedido.link_basica}
          linkAudio={pedido.link_audio}
          linkMp4={pedido.link_mp4}
          linkApp={pedido.app?.link ? { href: pedido.app.link, label: pedido.app.senha ? "📱 App" : "📱 App — criar a senha" } : undefined}
          onTrocarCapa={isAdmin && (pedido.link_pagina || pedido.link_basica) ? trocarCapa : undefined}
        />

        {temEstilo && (
          <Musica
            titulo={`Música 2 — estilo extra (${pedido.estilo2})`}
            nomeArquivo={`${pedido.nome} ${pedido.estilo2}`}
            songId={pedido.song_id2}
            linkPagina={pedido.link_pagina2}
            linkBasica={pedido.link_basica2}
            linkAudio={pedido.link_audio2}
          />
        )}

        {temExtras && (
          <>
            <Musica
              titulo="Música 2 — upsell 2"
              nomeArquivo={`${pedido.nome} 2`}
              songId={pedido.song_id2}
              linkPagina={pedido.link_pagina2}
              linkBasica={pedido.link_basica2}
              linkAudio={pedido.link_audio2}
            />
            <Musica
              titulo="Música 3 — upsell 2"
              nomeArquivo={`${pedido.nome} 3`}
              songId={pedido.song_id3}
              linkPagina={pedido.link_pagina3}
              linkBasica={pedido.link_basica3}
              linkAudio={pedido.link_audio3}
            />
          </>
        )}

        {/* Letra e Estilo */}
        <section className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">Letra e Estilo</h2>
          <div className="mb-3">
            <label className="block text-xs text-gray-400 mb-1">Estilo musical</label>
            <input
              type="text"
              value={estilo}
              onChange={(e) => setEstilo(e.target.value)}
              placeholder="Ex: Pop, Country, R&B..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-avocado-500"
            />
          </div>
          <label className="block text-xs text-gray-400 mb-1">Letra</label>
          <textarea
            value={letra}
            onChange={(e) => setLetra(e.target.value)}
            rows={14}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-avocado-500 resize-y"
          />
          <button
            onClick={salvarLetra}
            disabled={salvando || !temAlteracao}
            className={`mt-3 font-medium rounded-lg px-5 py-2 text-sm transition-all disabled:opacity-40 ${
              temAlteracao
                ? "bg-avocado-600 hover:bg-avocado-700 text-white shadow-sm"
                : "bg-gray-200 text-gray-500 cursor-default"
            }`}
          >
            {salvando ? "Salvando..." : temAlteracao ? "Salvar alterações ●" : "Salvar alterações"}
          </button>
        </section>

        {/* Ações — mesmo formato do BR, com um "gerar e enviar" a mais */}
        <section className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
          <Acao
            titulo="Enviar ao cliente (Resend)"
            descricao="Envia por e-mail tudo o que já foi gerado — música principal, extras e páginas conforme o que ele comprou."
            rotulo={acionando === "envio" ? "Enviando..." : "Enviar"}
            cor="bg-blue-600 hover:bg-blue-700"
            disabled={!!acionando}
            onClick={() => acionar("envio")}
          />

          <Acao
            titulo="Enviar pelo e-mail de suporte"
            descricao="O mesmo envio geral, pelo e-mail de suporte (SMTP). Use quando o Resend der erro."
            rotulo={acionando === "envio_smtp" ? "Enviando..." : "Enviar"}
            cor="bg-blue-600 hover:bg-blue-700"
            disabled={!!acionando}
            onClick={() => acionar("envio_smtp")}
          />

          <Acao
            titulo="Gerar música principal"
            descricao="Reenvia para produção e atualiza a música 1 do cliente. Se ele comprou a página ou o vídeo, eles são refeitos e reenviados automaticamente."
            rotulo={acionando === "principal" ? "Gerando..." : "Gerar e enviar"}
            disabled={!!acionando}
            onClick={() => acionar("principal")}
          />

          {temEstilo && (
            <Acao
              titulo="Gerar estilo extra"
              descricao={`Gera de novo a música no estilo ${pedido.estilo2} (mesma letra) e envia o link por e-mail.`}
              rotulo={acionando === "upsell" ? "Gerando..." : "Gerar e enviar"}
              disabled={!!acionando}
              onClick={() => acionar("upsell")}
            />
          )}

          {temExtras && (
            <Acao
              titulo="Gerar músicas extras"
              descricao="Pedido antigo: reenvia para produção e atualiza as músicas 2 e 3."
              rotulo={acionando === "upsell" ? "Gerando..." : "Gerar e enviar"}
              disabled={!!acionando}
              onClick={() => acionar("upsell")}
            />
          )}
        </section>

        {/* Vídeo (upsell 2 / ds2 / ds3) — mesmo desenho do bloco do BR
            (app/dashboard/pedido/[id]); a entrega aqui é por e-mail. */}
        {temVideo && estadoVideoEs && (() => {
          const v = pedido.video!; const e = estadoVideoEs;
          const dt = (d?: string | null) => d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : null;
          // Qual venda liberou o vídeo: o upsell 2, ou o downsell (ds2 = só o vídeo, ds3 = página + vídeo)
          const venda = pedido.up2_status === "pago"
            ? `Pago · ${usd(pedido.up2_valor) ?? "—"} (upsell 2)`
            : pedido.ds_status === "pago"
              ? `Pago · ${usd(pedido.ds_valor) ?? "—"} (${dsTipo ?? "downsell"})`
              : "Não pagou";
          return (
            <section className={`rounded-xl border p-5 ${e.chave === "erro" ? "bg-red-50 border-red-200" : e.chave === "pendente_envio" ? "bg-yellow-50 border-yellow-200" : "bg-white border-gray-200"}`}>
              <div className="flex items-start justify-between gap-3 mb-4">
                <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{pedido.video?.cartoon ? `🎬 Vídeo com letra${pedido.video.lookalike ? " + fotos" : ""}${pedido.video.versao === 2 ? ` · versão 2 (${pedido.estilo2 || "outro ritmo"})` : ""}` : "🎬 Vídeo (upsell)"}</h2>
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${e.cor}`}>{e.rotulo}</span>
              </div>
              <p className={`text-sm mb-4 ${e.chave === "erro" ? "text-red-700" : e.chave === "pendente_envio" ? "text-yellow-800" : "text-gray-600"}`}>{e.detalhe}</p>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-4">
                <Campo label="Venda" valor={venda} />
                <Campo label="Confirmação" valor={v.envio_confirmacao ? "✓ Enviada" : v.producao !== "aguardando_fotos" ? "— (já enviou as fotos)" : "✕ Não enviada"} />
                <Campo label="Produção" valor={PRODUCAO_LABEL[v.producao] ?? v.producao} />
                <Campo label="Fotos" valor={v.fotos_qtd ? `${v.fotos_qtd} enviadas` : "nenhuma"} />
                <Campo label="Entrega e-mail" valor={v.entrega_email ? "✓ Enviado" : "✕ Não enviado"} />
              </div>
              {/* Rastreio e linha do tempo são diagnóstico de operação: ficam só
                  para o admin, igual ao BR. */}
              {isAdmin && (
                <p className={`text-xs font-medium mb-4 ${v.rastreado ? "text-avocado-600" : "text-blue-700"}`}>
                  {v.rastreado ? "✓ Venda registrada na UTMify" : "Venda ainda não registrada na UTMify (sem rastreio)"}
                </p>
              )}
              {isAdmin && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-4">
                  <Campo label="Pago em" valor={dt(v.criado_em) ?? "—"} />
                  <Campo label="Confirmação em" valor={dt(v.envio_confirmacao_em) ?? "—"} />
                  <Campo label="Abriu o link" valor={dt(v.aberto_em) ?? "—"} />
                  <Campo label="Fotos em" valor={dt(v.fotos_em) ?? "—"} />
                  <Campo label="Concluído em" valor={dt(v.concluido_em) ?? "—"} />
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {e.chave === "erro" && (
                  <button onClick={() => acionar("video")} disabled={!!acionando}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium transition-colors">
                    {acionando === "video" ? "Enviando..." : "🔄 Mandar pra produção de novo"}
                  </button>
                )}
                {v.video_url && (
                  <a href={`/api/download?url=${encodeURIComponent(v.video_url)}&filename=${encodeURIComponent(`video-${pedido.nome || "cliente"}.mp4`)}`}
                     className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-avocado-600 hover:bg-avocado-700 text-white text-sm font-medium transition-colors">
                    ⬇️ Baixar vídeo
                  </a>
                )}
                {v.video_url && <LinkBtn href={v.ver_link} label="▶️ Ver vídeo" />}
                <LinkBtn href={v.link} label="🔗 Página de fotos" />
                {v.producao === "aguardando_fotos" && (
                  <button onClick={() => acionar("confirmacao_video")} disabled={!!acionando}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg disabled:opacity-50 text-sm font-medium transition-colors ${v.envio_confirmacao ? "border border-gray-200 bg-white hover:bg-gray-50 text-gray-700" : "bg-blue-600 hover:bg-blue-700 text-white"}`}>
                    {acionando === "confirmacao_video" ? "Enviando..." : "📧 Reenviar confirmação"}
                  </button>
                )}
              </div>
              {e.chave === "pendente_envio" && (
                <p className="text-xs text-yellow-800 mt-3">Vídeo pronto e o e-mail não saiu. Use "Enviar ao cliente" ou mande o link da página do vídeo para <span className="font-mono">{pedido.email?.split("?")[0]}</span>.</p>
              )}
            </section>
          );
        })()}

        {/* Livro da canção (vendido pelo app). O cliente não altera nada depois de
            pronto: se ele pedir, a equipe refaz por aqui. */}
        {pedido.libro && (() => {
          const l = pedido.libro!;
          const e = l.estado === "pronto"
            ? { rotulo: "Pronto", cor: "bg-avocado-100 text-avocado-700", detalhe: "O livro está no ar, na página do cliente e no app." }
            : l.estado === "criando"
              ? { rotulo: "Criando", cor: "bg-blue-100 text-blue-700", detalhe: "As fotos chegaram; os textos estão sendo escritos. Se ficar assim por mais de alguns minutos, use \"Refazer os textos\"." }
              : { rotulo: "Esperando as fotos", cor: "bg-yellow-100 text-yellow-800", detalhe: "O cliente ainda não escolheu as fotos no app (de 4 a 15)." };
          return (
            <section className="rounded-xl border p-5 bg-white border-gray-200">
              <div className="flex items-start justify-between gap-3 mb-4">
                <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">📖 Libro de recuerdos</h2>
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${e.cor}`}>{e.rotulo}</span>
              </div>
              <p className="text-sm mb-4 text-gray-600">{e.detalhe}</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-4">
                <Campo label="Venda" valor={l.valor ? `Pago · ${usd(String(l.valor))} (app)` : "abcPremium (sem cobrança)"} />
                <Campo label="Fotos" valor={l.fotos_qtd ? `${l.fotos_qtd} enviadas` : "nenhuma"} />
                <Campo label="Textos" valor={l.textos_qtd ? `${l.textos_qtd} escritos` : "ainda não"} />
              </div>
              <div className="flex flex-wrap gap-2">
                {l.link && <LinkBtn href={l.link} label="📖 Ver o livro" />}
                <button disabled={!!acionando}
                  onClick={() => { if (confirm("Refazer os textos do livro? Os textos atuais são trocados por novos, escritos a partir da letra.")) acionar("libro_textos"); }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50 text-gray-700 text-sm font-medium transition-colors">
                  {acionando === "libro_textos" ? "Refazendo..." : "✍️ Refazer os textos"}
                </button>
                {l.fotos_qtd > 0 && (
                  <button disabled={!!acionando}
                    onClick={() => { if (confirm("Pedir as fotos de novo? O livro sai do ar até o cliente escolher outras fotos no app.")) acionar("libro_fotos"); }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50 text-gray-700 text-sm font-medium transition-colors">
                    {acionando === "libro_fotos" ? "Retirando..." : "🖼️ Pedir fotos de novo"}
                  </button>
                )}
              </div>
            </section>
          );
        })()}

      </main>
    </div>
  );
}

/* ── Sub-componentes ── */


/** Uma linha de entrega, com os três estados que o pedido pode ter. */
function Entrega({
  label, comprado, gerado, entregue, quando,
}: {
  label: string;
  comprado: boolean;
  gerado: boolean;
  entregue: boolean;
  quando?: string | null;
}) {
  if (!comprado) {
    return (
      <div className="flex items-center justify-between gap-3 py-2.5">
        <span className="text-sm text-gray-300">{label}</span>
        <span className="text-xs text-gray-300 shrink-0">não comprado</span>
      </div>
    );
  }

  const estado = entregue
    ? { cor: "text-green-600", texto: "✓ Entregue" }
    : gerado
    ? { cor: "text-yellow-600", texto: "● Gerado — aguardando envio" }
    // Pagou e não tem nada produzido: é alarme, não espera tranquila
    : { cor: "text-red-600", texto: "✕ Pago — nada gerado" };

  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-sm text-gray-700">{label}</span>
      <span className={`text-sm font-medium shrink-0 ${estado.cor}`}>
        {estado.texto}
        {entregue && quando && (
          <span className="text-xs font-normal text-gray-400 ml-2">
            {new Date(quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
          </span>
        )}
      </span>
    </div>
  );
}

function Acao({
  titulo, descricao, rotulo, disabled, onClick, cor = "bg-avocado-600 hover:bg-avocado-700",
}: {
  titulo: string; descricao: string; rotulo: string; disabled: boolean;
  onClick: () => void; cor?: string;
}) {
  return (
    <div className="p-5 flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-gray-700">{titulo}</p>
        <p className="text-xs text-gray-400 mt-0.5">{descricao}</p>
      </div>
      <button
        onClick={onClick}
        disabled={disabled}
        className={`shrink-0 ${cor} disabled:opacity-50 text-white font-medium rounded-lg px-5 py-2 text-sm transition-colors`}
      >
        {rotulo}
      </button>
    </div>
  );
}

function OfertaBox({
  titulo, descricao, status, valor, rastreado, rotulo,
}: {
  titulo: string; descricao: string; status?: string | null; valor?: string | null;
  /** o texto no lugar do status (ex.: "incluída", "assina até 11/12") */
  rotulo?: string;
  /** undefined = não mostra (operador, ou pedido antigo sem o campo) */
  rastreado?: boolean;
}) {
  const cor =
    status === "pago"       ? "border-avocado-300 bg-avocado-50"
    : status === "recusado" ? "border-gray-200 bg-gray-50 opacity-60"
    : status                ? "border-yellow-200 bg-yellow-50"
    : "border-dashed border-gray-200 bg-white opacity-50";

  return (
    <div className={`rounded-lg border p-3 ${cor}`}>
      <p className="text-xs font-semibold text-gray-700">{titulo}</p>
      <p className="text-[11px] text-gray-500 mb-1.5">{descricao}</p>
      <p className="text-sm font-medium text-gray-800">{rotulo ?? status ?? "não optado"}</p>
      {valor && <p className="text-xs text-gray-500 tabular-nums mt-0.5">{valor}</p>}
      {/* Só faz sentido pra oferta paga: é ela que vira pedido na UTMify */}
      {status === "pago" && rastreado !== undefined && (
        <p className={`text-[11px] font-medium mt-1.5 ${rastreado ? "text-avocado-600" : "text-blue-700"}`}>
          {rastreado ? "✓ UTMify" : "Sem rastreio"}
        </p>
      )}
    </div>
  );
}

function Musica({
  titulo, nomeArquivo, songId, linkPagina, linkBasica, linkAudio, linkMp4, linkApp, onTrocarCapa,
}: {
  titulo: string;
  nomeArquivo: string;
  songId?: string;
  linkPagina?: string;
  linkBasica?: string;
  linkAudio?: string;
  linkMp4?: string;
  linkApp?: { href: string; label: string };   // pedido da V3: a entrada do app ou o link de criar a senha
  onTrocarCapa?: (foto: File) => Promise<void>;
}) {
  const [trocando, setTrocando] = useState(false);
  const temAlgo = songId || linkPagina || linkBasica || linkAudio || linkMp4;
  if (!temAlgo) {
    return (
      <section className="bg-white rounded-xl border border-dashed border-gray-200 p-5">
        <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{titulo}</h2>
        <p className="text-sm text-gray-400 mt-2">Ainda não gerada.</p>
      </section>
    );
  }

  return (
    <section className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-4 gap-3">
        <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{titulo}</h2>
        {songId && <span className="text-[11px] font-mono text-gray-400 truncate">{songId}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        {linkPagina && <LinkBtn href={linkPagina} label="🔗 Página Premium" />}
        {linkBasica && <LinkBtn href={linkBasica} label="🔗 Página Básica" />}
        {linkAudio && (
          <a
            href={`/api/download?url=${encodeURIComponent(linkAudio)}&filename=${encodeURIComponent(`${nomeArquivo || "audio"}.mp3`)}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-colors font-medium"
          >
            🎵 Áudio
          </a>
        )}
        {linkMp4 && <LinkBtn href={linkMp4} label="🎬 MP4" />}
        {linkApp && <LinkBtn href={linkApp.href} label={linkApp.label} />}
        {onTrocarCapa && (
          <label className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-colors font-medium ${trocando ? "opacity-50 pointer-events-none" : "cursor-pointer"}`}>
            {trocando ? "Enviando..." : "🖼️ Trocar capa"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f || !confirm("Trocar a capa da página desta música por esta foto?")) return;
                setTrocando(true);
                await onTrocarCapa(f);
                setTrocando(false);
              }}
            />
          </label>
        )}
      </div>
    </section>
  );
}

function Campo({
  label, valor, mono,
}: {
  label: string; valor?: string | null; mono?: boolean;
}) {
  if (!valor) return null;
  return (
    <div>
      <p className="text-xs text-gray-400 mb-0.5">{label}</p>
      <p className={`text-sm font-medium text-gray-800 break-words ${mono ? "font-mono text-xs" : ""}`}>{valor}</p>
    </div>
  );
}

function LinkBtn({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-colors font-medium"
    >
      {label}
    </a>
  );
}
