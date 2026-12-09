"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useParams, useRouter } from "next/navigation";
import { estadoVideo, PRODUCAO_LABEL, type VideoResumo } from "@/lib/video-estado";
import { bumpsMapa, estadoCanal, linhasEntregaBr, type Cor, type LinhaEntrega } from "@/lib/br-entregas";
import { Pil, type Tom } from "@/components/painel/Pecas";
import { Abas } from "@/components/painel/Casca";

interface Pedido {
  id: string;
  nome: string;
  telefone: string;
  email: string;
  plano: string;
  status: string;
  estilo?: string;
  letra?: string;
  gerou_musica: boolean;
  link_pagina?: string;
  link_basica?: string;
  link_audio?: string;
  song_id?: string;
  data_entrega?: string;
  entrega_whatsapp: boolean;
  entrega_email: boolean;
  link_mp4?: string;
  bumps?: string | null;          // order bumps do BR: "video:29.90,estilo:24.90,pagina:19.90"
  estilo2?: string | null;
  link_audio2?: string | null;
  link_pagina2?: string | null;
  song_id2?: string | null;
  bumps_enviados?: string | null;
  valor?: string;
  data_pedido?: string;
  rastreado?: boolean;
  video?: (VideoResumo & {
    token: string; valor?: number | null; opcoes?: { modelo?: string } | null; fotos_qtd: number; tentativas: number; rastreado?: boolean;
    enviado_em?: string | null; aberto_em?: string | null; link: string; video_url?: string | null;
  }) | null;
}

interface Toast {
  tipo: "ok" | "erro";
  texto: string;
}

/* O selo do status e o do estado do vídeo, nos tons do desenho do painel */
const STATUS_TOM: Record<string, Tom> = { pendente: "cinza", pago: "ok", concluido: "ok", cancelado: "ruim", processando: "sol" };
const VIDEO_TOM: Record<string, Tom> = { erro: "ruim", pendente_envio: "sol", entregue: "ok" };

export default function PedidoPage() {
  const { id } = useParams();
  const { data: session } = useSession();
  const router = useRouter();

  const [pedido, setPedido] = useState<Pedido | null>(null);

  // Letra / estilo
  const [letra, setLetra]         = useState("");
  const [estilo, setEstilo]       = useState("");
  const [letraSalva, setLetraSalva]   = useState("");
  const [estiloSalvo, setEstiloSalvo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const temAlteracao = letra !== letraSalva || estilo !== estiloSalvo;

  // Normalização
  const [normalizando, setNormalizando] = useState(false);
  const [resultadoNorm, setResultadoNorm] = useState<{ emails: number; telefones: number; nomes: number } | null>(null);

  const [acionando, setAcionando] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);   // item em envio: "tudo" | "pagina" | …
  const [cancelando, setCancelando] = useState(false);
  const [refazendoVideo, setRefazendoVideo] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const role = (session?.user as any)?.role ?? "OPERADOR";
  const isAdmin = role === "ADMIN";

  function mostrarToast(tipo: "ok" | "erro", texto: string) {
    setToast({ tipo, texto });
    setTimeout(() => setToast(null), 4000);
  }

  useEffect(() => {
    fetch(`/api/pedido/${id}`)
      .then((r) => r.json())
      .then((data) => {
        setPedido(data);
        setLetra(data.letra ?? "");
        setEstilo(data.estilo ?? "");
        setLetraSalva(data.letra ?? "");
        setEstiloSalvo(data.estilo ?? "");
      });
  }, [id]);

  async function salvarLetra() {
    setSalvando(true);
    try {
      const res = await fetch(`/api/pedido/${id}`, {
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

  async function normalizarDados() {
    setNormalizando(true);
    setResultadoNorm(null);
    try {
      const res  = await fetch("/api/admin/normalizar", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResultadoNorm(data.atualizados);
      mostrarToast("ok", "Dados normalizados com sucesso!");
    } catch (e: any) {
      mostrarToast("erro", e.message || "Erro ao normalizar.");
    } finally {
      setNormalizando(false);
    }
  }

  async function cancelarPedido() {
    if (!confirm("Marcar como contato inválido? O pedido sairá das listas de pendentes e erros.")) return;
    setCancelando(true);
    try {
      const res = await fetch(`/api/pedido/${id}`, {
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

  /* item: "tudo" (botão Enviar, a música), "geral" (Envio geral) ou uma linha das Entregas. Só reenvia o que
     já foi gerado — nada vai de novo pra Suno nem pro render. */
  async function acionarEnvio(item = "tudo") {
    setEnviando(item);
    try {
      const res = await fetch(`/api/trigger-envio/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao acionar envio");
      mostrarToast("ok", `Enviado ao cliente: ${data.enviados.join(", ")}`);
      if (item === "criar_video") setTimeout(() => location.reload(), 1200);   // o quadro do vídeo aparece
    } catch (e: any) {
      mostrarToast("erro", e.message || "Erro ao enviar.");
    } finally {
      setEnviando(null);
    }
  }

  /* Devolve o vídeo pra fila de render. O estado local é atualizado na mão
     porque a página não refaz o fetch — sem isso o card continuaria vermelho
     e a atendente clicaria de novo. */
  async function refazerVideo() {
    if (!confirm("Mandar o vídeo de volta para a produção?")) return;
    setRefazendoVideo(true);
    try {
      const res = await fetch(`/api/trigger-video/${id}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao refazer o vídeo");
      setPedido(prev => prev?.video
        ? { ...prev, video: { ...prev.video, producao: "fotos_enviadas", erro_msg: null, concluido_em: null, entrega_whatsapp: false, atualizado_em: new Date().toISOString() } }
        : prev);
      mostrarToast("ok", "Vídeo devolvido para a produção.");
    } catch (e: any) {
      mostrarToast("erro", e.message || "Erro ao refazer o vídeo.");
    } finally {
      setRefazendoVideo(false);
    }
  }

  async function acionarN8n() {
    setAcionando(true);
    try {
      // Salva alterações pendentes antes de enviar
      if (temAlteracao) {
        const resSalvar = await fetch(`/api/pedido/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ letra, estilo }),
        });
        if (!resSalvar.ok) throw new Error("Erro ao salvar alterações antes de enviar");
        setLetraSalva(letra);
        setEstiloSalvo(estilo);
      }
      const res = await fetch(`/api/trigger/${id}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao acionar");
      mostrarToast("ok", "Pedido enviado para produção!");
    } catch (e: any) {
      mostrarToast("erro", e.message || "Erro ao atualizar música.");
    } finally {
      setAcionando(false);
    }
  }

  if (!pedido) {
    return (
      <>
        <p className="conta">Carregando...</p>
        <Abas op="br" ativa="pedidos" />
      </>
    );
  }

  const musicaGerada = pedido.gerou_musica || !!pedido.link_audio || !!pedido.link_pagina;
  const entregue = pedido.entrega_whatsapp || pedido.entrega_email;

  // Order bumps (mesmo Pix), o envio de cada canal e a cor de cada linha — lib/br-entregas.ts
  const bumps = bumpsMapa(pedido.bumps);
  const estado = (item: string, canal: "whats" | "email") => estadoCanal(pedido.bumps_enviados, item, canal);
  const v = pedido.video;
  const videoLetra = v?.opcoes?.modelo === "letra";
  const linhas = linhasEntregaBr(pedido);
  const linha = (item: string) => linhas.find((l) => l.item === item);
  const dt = (d?: string | null) => d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : null;
  const real = (x?: string | number | null) => x != null && x !== "" ? `R$ ${Number(x).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : null;

  return (
    <>
      {/* Toast */}
      {toast && (
        <div
          className="fixed top-5 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-lg text-sm font-medium"
          style={{ background: toast.tipo === "ok" ? "var(--verde)" : "var(--terracota)", color: "var(--creme)" }}
        >
          {toast.tipo === "ok" ? "✓" : "✕"} {toast.texto}
        </div>
      )}

      {/* Cabeçalho: voltar, contato miúdo, nome e os selos. O início fica nas abas de baixo. */}
      <button type="button" className="voltar" onClick={() => router.back()}>‹ Pedidos</button>
      <div className="topo" style={{ paddingTop: 2 }}>
        <small>{pedido.telefone || pedido.email?.split("?")[0]}</small>
        <h1 className="t-g">{pedido.nome}</h1>
        <div className="pils" style={{ marginTop: 10 }}>
          <Pil tom={STATUS_TOM[pedido.status] ?? "cinza"}>{pedido.status}</Pil>
          <Pil>🇧🇷 Brasil</Pil>
        </div>
      </div>

      <div className="colunas">
        {/* ── Esquerda: entregas, funil, links das músicas e o vídeo ── */}
        <div className="min-w-0">

          {/* Atendimento: a situação de sempre. O admin vê as Entregas e o Funil (como no ES). */}
          {!isAdmin && (
            <div className="sec">
              <h2>Entregas</h2>
              <div className="grupo">
                <div className="kv"><span>Música gerada</span><b className={musicaGerada ? "ok" : "erro"}>{musicaGerada ? "✓ Sim" : "✕ Não"}</b></div>
                <div className="kv"><span>WhatsApp</span><b className={pedido.entrega_whatsapp ? "ok" : "pend"}>{pedido.entrega_whatsapp ? "✓ Entregue" : "✕ Não entregue"}</b></div>
                <div className="kv"><span>E-mail</span><b className={pedido.entrega_email ? "ok" : "pend"}>{pedido.entrega_email ? "✓ Entregue" : "✕ Não entregue"}</b></div>
                <Kv rotulo="Data do pedido" valor={dt(pedido.data_pedido)} />
              </div>
            </div>
          )}

          {/* Entregas — cor do estado pela regra de lib/br-entregas.ts (a mesma do início) */}
          {isAdmin && (
            <div className="sec">
              <h2>Entregas</h2>
              <div className="grupo">
                <Entrega label="Música — venda inicial" linha={linha("musica")} quando={pedido.data_entrega} />
                <Entrega label="Página Premium — bump" linha={linha("pagina")} />
                <Entrega label="Estilo extra — bump" linha={linha("estilo")} />
                <Entrega label="Vídeo com letra — bump" linha={videoLetra || bumps.video ? linha("video") : undefined} quando={v?.concluido_em} />
                <Entrega label="Vídeo com fotos — upsell" linha={!videoLetra && !bumps.video ? linha("video") : undefined} quando={v?.concluido_em} />
              </div>
            </div>
          )}

          {/* Funil de ofertas — a venda da frente (os bumps vêm no mesmo Pix) e o upsell de vídeo */}
          {isAdmin && (
            <div className="sec">
              <h2>Funil de ofertas</h2>
              <div className="ofertas">
                <OfertaBox titulo="Venda inicial" descricao={`Música · ${pedido.plano}`} status={pedido.status} valor={real(pedido.valor)} rastreado={!!pedido.rastreado} />
                <OfertaBox titulo="Bump" descricao="Vídeo com letra" status={bumps.video ? pedido.status : null} valor={real(bumps.video)} />
                <OfertaBox titulo="Bump" descricao={`Estilo extra${pedido.estilo2 ? ` · ${pedido.estilo2}` : ""}`} status={bumps.estilo ? pedido.status : null} valor={real(bumps.estilo)} />
                <OfertaBox titulo="Bump" descricao="Página Premium" status={bumps.pagina ? pedido.status : null} valor={real(bumps.pagina)} />
                <OfertaBox titulo="Upsell" descricao="Vídeo com fotos" status={v && !videoLetra ? v.status : null} valor={v && !videoLetra ? real(v.valor) : null} rastreado={v && !videoLetra ? !!v.rastreado : undefined} />
              </div>
            </div>
          )}

          {/* Músicas — um bloco de links por música */}
          <Musica
            titulo="Música 1"
            sub="venda inicial"
            nomeArquivo={pedido.nome}
            songId={pedido.song_id}
            linkPagina={pedido.link_pagina}
            linkBasica={pedido.link_basica}
            linkAudio={pedido.link_audio}
            linkMp4={pedido.link_mp4}
          />
          {bumps.estilo && (
            <Musica
              titulo="Música 2"
              sub={`estilo extra${pedido.estilo2 ? ` (${pedido.estilo2})` : ""}`}
              nomeArquivo={`${pedido.nome} ${pedido.estilo2 ?? ""}`.trim()}
              songId={pedido.song_id2 ?? undefined}
              linkPagina={pedido.link_pagina2 ?? undefined}
              linkAudio={pedido.link_audio2 ?? undefined}
            />
          )}

          {/* Bump do vídeo pago e o vídeo não foi criado (o Pix caiu e a criação falhou) — só admin */}
          {isAdmin && bumps.video && !v && pedido.status === "pago" && (
            <div className="sec">
              <h2>🎬 Vídeo com letra <span>order bump</span></h2>
              <div className="pils" style={{ margin: "0 4px" }}><Pil tom="ruim">Vídeo não criado</Pil></div>
              <div className="aviso ruim solto">Pago no Pix da música ({real(bumps.video)}), mas o vídeo não foi criado. Criar agora manda o e-mail das fotos; sem fotos, sai sozinho em 2 h.</div>
              <button type="button" className="btn" onClick={() => acionarEnvio("criar_video")} disabled={!!enviando}>
                {enviando === "criar_video" ? "Criando..." : "🎬 Criar vídeo"}
              </button>
            </div>
          )}

          {/* Vídeo — dois tipos: com letra (order bump, no Pix da música) ou só de fotos (upsell /upvideo).
              A atendente pega o link e o arquivo aqui; o detalhe da produção é do admin. */}
          {pedido.video && (() => {
            const v = pedido.video;
            const e = estadoVideo(v);
            const dt = (d?: string | Date | null) => d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : null;
            const valor = v.valor != null ? ` · R$ ${Number(v.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "";
            return (
              <div className="sec">
                <h2>{videoLetra ? "🎬 Vídeo com letra" : "🎬 Vídeo com fotos"} <span>{videoLetra ? "order bump" : "upsell"}</span></h2>
                <div className="pils" style={{ margin: "0 4px" }}><Pil tom={VIDEO_TOM[e.chave] ?? "cinza"}>{e.rotulo}</Pil></div>
                {e.chave === "erro" || e.chave === "pendente_envio"
                  ? <div className={`aviso solto${e.chave === "erro" ? " ruim" : ""}`}>{e.detalhe}</div>
                  : <p className="nota">{e.detalhe}</p>}

                <div className="grupo" style={{ marginTop: 14 }}>
                  <Kv rotulo="Venda" valor={v.status === "pago" ? `Pago${valor}${isAdmin ? (videoLetra ? " (order bump)" : " (upsell)") : ""}` : "Não pagou"} />
                  <Kv rotulo="Produção" valor={PRODUCAO_LABEL[v.producao] ?? v.producao} />
                  <Kv rotulo="Fotos" valor={v.fotos_qtd ? `${v.fotos_qtd} enviadas` : "nenhuma"} />
                  <Kv rotulo="Entrega WhatsApp" valor={v.entrega_whatsapp ? "✓ Enviado" : "✕ Não enviado"} cls={v.entrega_whatsapp ? "ok" : ""} />
                  {isAdmin && <Kv rotulo="Entrega e-mail" valor={estado("video", "email") === "ok" ? "✓ Enviado" : estado("video", "email") === "erro" ? "✕ Erro" : "—"} cls={estado("video", "email") === "ok" ? "ok" : estado("video", "email") === "erro" ? "erro" : "nada"} />}
                  {/* A linha do tempo é diagnóstico de operação: não ajuda quem está no
                      atendimento e só compete por atenção com o estado e os botões. Só para o admin. */}
                  {isAdmin && (
                    <>
                      <Kv rotulo={videoLetra ? "Pedido de fotos" : "Link enviado"} valor={dt(v.enviado_em) ?? "—"} />
                      <Kv rotulo="Abriu o link" valor={dt(v.aberto_em) ?? "—"} />
                      <Kv rotulo={videoLetra ? "Fotos em" : "Pago em"} valor={dt(videoLetra ? v.fotos_em : v.pago_em) ?? "—"} />
                      <Kv rotulo="Concluído em" valor={dt(v.concluido_em) ?? "—"} />
                    </>
                  )}
                </div>
                {/* Rastreio: também só para o admin */}
                {isAdmin && v.status === "pago" && !videoLetra && (
                  <p className="conta" style={{ paddingBottom: 0 }}>
                    {v.rastreado ? "✓ Venda registrada na UTMify" : "Venda ainda não registrada na UTMify (sem rastreio)"}
                  </p>
                )}

                <div className="links" style={{ marginTop: 14 }}>
                  {v.video_url && (
                    <a
                      href={`/api/download?url=${encodeURIComponent(v.video_url)}&filename=${encodeURIComponent(`video-${pedido.nome || "cliente"}.mp4`)}`}
                      className="chip sel inline-flex items-center"
                    >
                      ⬇️ Baixar vídeo
                    </a>
                  )}
                  {v.video_url && <LinkBtn href={v.video_url} label="▶️ Ver vídeo" />}
                  <LinkBtn href={v.link} label="🔗 Página do cliente" />
                </div>
                {e.chave === "erro" && (
                  <button type="button" className="btn" onClick={refazerVideo} disabled={refazendoVideo}>
                    {refazendoVideo ? "Enviando..." : "🔄 Mandar pra produção de novo"}
                  </button>
                )}
                {isAdmin && videoLetra && v.producao === "aguardando_fotos" && (
                  <button type="button" className="btn tinto" onClick={() => acionarEnvio("fotos")} disabled={!!enviando}>
                    {enviando === "fotos" ? "Enviando..." : "📧 Reenviar pedido de fotos"}
                  </button>
                )}
                {e.chave === "pendente_envio" && (
                  <p className="nota">Baixe o vídeo e mande pro cliente no WhatsApp <span className="font-mono">{pedido.telefone}</span>.</p>
                )}
              </div>
            );
          })()}
        </div>

        {/* ── Direita: cliente, pedido, letra e ações ── */}
        <div className="min-w-0">

          <div className="sec">
            <h2>
              Cliente
              {isAdmin && (
                <button type="button" onClick={normalizarDados} disabled={normalizando} className="disabled:opacity-40">
                  {normalizando ? "..." : "Normalizar"}
                </button>
              )}
            </h2>
            <div className="grupo">
              <Kv rotulo="Nome" valor={pedido.nome} />
              <Kv rotulo="Telefone" valor={pedido.telefone} />
              <Kv rotulo="E-mail" valor={pedido.email?.split("?")[0]} />
            </div>
            {resultadoNorm && (
              <div className="aviso bom">
                ✓ {resultadoNorm.emails} e-mails · {resultadoNorm.telefones} telefones · {resultadoNorm.nomes} nomes
              </div>
            )}
          </div>

          <div className="sec">
            <h2>Pedido</h2>
            <div className="grupo">
              <Kv rotulo="Plano" valor={pedido.plano} capitalize />
              <Kv rotulo="Estilo" valor={pedido.estilo2 ? `${pedido.estilo ?? "—"} · extra: ${pedido.estilo2}` : pedido.estilo} />
              {isAdmin && <Kv rotulo="Valor" valor={real(pedido.valor)} />}
              <Kv rotulo="Entrega principal" valor={dt(pedido.data_entrega)} />
              {(linha("pagina")?.quando || linha("estilo")?.quando) && (
                <>
                  <Kv rotulo="Entrega da Página Premium" valor={dt(linha("pagina")?.quando)} />
                  <Kv rotulo="Entrega do estilo extra" valor={dt(linha("estilo")?.quando)} />
                </>
              )}
              <Kv rotulo="Data do pedido" valor={dt(pedido.data_pedido)} />
              <Kv rotulo="ID do pedido" valor={pedido.id} mono />
            </div>
          </div>

          {/* Letra e estilo */}
          <div className="sec">
            <h2>Letra e estilo</h2>
            <label className="block" style={{ padding: "0 4px", fontSize: ".8125rem", color: "var(--texto-2)" }}>Estilo musical</label>
            <input
              type="text"
              value={estilo}
              onChange={(e) => setEstilo(e.target.value)}
              placeholder="Ex: Gospel, Sertanejo, Funk..."
              className="campo"
              style={{ marginTop: 6 }}
            />
            <label className="block" style={{ padding: "12px 4px 0", fontSize: ".8125rem", color: "var(--texto-2)" }}>Letra</label>
            <textarea
              value={letra}
              onChange={(e) => setLetra(e.target.value)}
              rows={14}
              className="campo block font-mono text-sm resize-y"
              style={{ marginTop: 6 }}
            />
            <button
              type="button"
              onClick={salvarLetra}
              disabled={salvando || !temAlteracao}
              className={temAlteracao ? "btn" : "btn tinto"}
            >
              {salvando ? "Salvando..." : temAlteracao ? "Salvar alterações ●" : "Salvar alterações"}
            </button>
          </div>

          {/* Ações — todos os botões aqui, no formato do ES */}
          <div className="sec">
            <h2>Ações</h2>
            <Acao
              classe="btn"
              rotulo={enviando === "tudo" ? "Enviando..." : "Enviar música"}
              descricao="Envia a música por WhatsApp e e-mail (o envio de sempre)."
              disabled={!!enviando || acionando}
              onClick={() => acionarEnvio("tudo")}
            />
            {isAdmin && pedido.bumps && (
              <Acao
                classe="btn tinto"
                rotulo={enviando === "geral" ? "Enviando..." : "Envio geral"}
                descricao="Um e-mail só com a música e tudo o que já foi gerado do pedido (página, estilo extra, vídeo)."
                disabled={!!enviando || acionando}
                onClick={() => acionarEnvio("geral")}
              />
            )}
            <Acao
              classe="btn tinto"
              rotulo={acionando ? "Gerando..." : "Gerar música principal"}
              descricao="Reenvia para produção e atualiza a música do cliente."
              disabled={!!enviando || acionando}
              onClick={acionarN8n}
            />
            {isAdmin && pedido.status !== "cancelado" && (
              <button type="button" className="btn liso" onClick={cancelarPedido} disabled={cancelando}>
                {cancelando ? "..." : "Contato inválido"}
              </button>
            )}
          </div>
        </div>
      </div>

      <Abas op="br" ativa="pedidos" />
    </>
  );
}

/* ── Sub-componentes ── */

/* Um cartão do funil: o produto em cima, o estado no meio, o tipo da oferta e o valor embaixo */
function OfertaBox({
  titulo, descricao, status, valor, rastreado,
}: {
  titulo: string; descricao: string; status?: string | null; valor?: string | null;
  /** undefined = não mostra (o bump vai na venda da frente) */
  rastreado?: boolean;
}) {
  // sim = comprado · nao = não optado ou recusado · sem classe = ainda não pagou
  const cls = status === "pago" ? "sim" : !status || status === "recusado" ? "nao" : "";

  return (
    <div className={`oferta ${cls}`}>
      <small>{descricao}</small>
      <b>{status ?? "não optado"}</b>
      <em className="num">{titulo}{valor ? ` · ${valor}` : ""}</em>
      {status === "pago" && rastreado !== undefined && (
        <em>{rastreado ? "✓ UTMify" : "Sem rastreio"}</em>
      )}
    </div>
  );
}

/* Uma linha de Entregas; a cor vem de lib/br-entregas.ts:
     verde entregue · amarelo erro no envio / não enviado · vermelho pago e nada gerado · cinza em produção */
const COR_KV: Record<Cor, string> = { verde: "ok", amarelo: "pend", vermelho: "erro", cinza: "" };

function Entrega({ label, linha, quando }: { label: string; linha?: LinhaEntrega; quando?: string | Date | null }) {
  if (!linha) {
    return <div className="kv"><span>{label}</span><b className="nada">não comprado</b></div>;
  }
  // amarelo por erro: diz em qual canal
  const canais = [linha.whats === "erro" ? "WhatsApp" : null, linha.email === "erro" ? "e-mail" : null].filter(Boolean);
  return (
    <div className="kv">
      <span>{label}</span>
      <b className={COR_KV[linha.cor]} style={linha.cor === "cinza" ? { color: "var(--texto-2)" } : undefined}>
        {linha.texto}{canais.length ? ` (${canais.join(" e ")})` : ""}
        {linha.cor === "verde" && (quando ?? linha.quando) && (
          <small className="num block" style={{ fontWeight: 500, color: "var(--texto-3)" }}>
            {new Date((quando ?? linha.quando)!).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
          </small>
        )}
      </b>
    </div>
  );
}

/* Uma ação: o botão e, embaixo, o que ele faz */
function Acao({
  rotulo, descricao, disabled, onClick, classe,
}: {
  rotulo: string; descricao: string; disabled: boolean;
  onClick: () => void; classe: string;
}) {
  return (
    <>
      <button type="button" className={classe} onClick={onClick} disabled={disabled}>{rotulo}</button>
      <p className="nota text-center" style={{ paddingTop: 6 }}>{descricao}</p>
    </>
  );
}

/* Os links de uma música (página, áudio, MP4) */
function Musica({
  titulo, sub, nomeArquivo, songId, linkPagina, linkBasica, linkAudio, linkMp4,
}: {
  titulo: string; sub: string; nomeArquivo: string; songId?: string;
  linkPagina?: string; linkBasica?: string; linkAudio?: string; linkMp4?: string;
}) {
  const temAlgo = songId || linkPagina || linkBasica || linkAudio || linkMp4;
  if (!temAlgo) {
    return (
      <div className="sec">
        <h2>{titulo} <span>{sub}</span></h2>
        <p className="conta" style={{ paddingTop: 0 }}>Ainda não gerada.</p>
      </div>
    );
  }

  return (
    <div className="sec">
      <h2>{titulo} <span>{sub}</span></h2>
      <div className="links">
        {linkPagina && <LinkBtn href={linkPagina} label="🔗 Página Premium" />}
        {linkBasica && <LinkBtn href={linkBasica} label="🔗 Página Básica" />}
        {linkAudio && (
          <a
            href={`/api/download?url=${encodeURIComponent(linkAudio)}&filename=${encodeURIComponent(`${nomeArquivo || "audio"}.mp3`)}`}
            className="chip inline-flex items-center"
          >
            🎵 Áudio
          </a>
        )}
        {linkMp4 && <LinkBtn href={linkMp4} label="🎬 MP4" />}
      </div>
      {songId && <p className="conta font-mono break-all" style={{ paddingBottom: 0 }}>{songId}</p>}
    </div>
  );
}

/* Uma linha rótulo/valor de um .grupo; sem valor, não aparece */
function Kv({
  rotulo, valor, cls = "", capitalize, mono,
}: {
  rotulo: string;
  valor?: string | null;
  cls?: string;
  capitalize?: boolean;
  mono?: boolean;
}) {
  if (!valor) return null;
  return (
    <div className="kv">
      <span>{rotulo}</span>
      <b className={`${cls} ${capitalize ? "capitalize" : ""} ${mono ? "font-mono text-xs" : ""}`}>{valor}</b>
    </div>
  );
}

function LinkBtn({ href, label, download }: { href: string; label: string; download?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      {...(download ? { download: true } : {})}
      className="chip inline-flex items-center"
    >
      {label}
    </a>
  );
}
