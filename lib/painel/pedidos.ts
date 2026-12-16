import { bumpsMapa, linhasEntregaBr, quandoEntregueBr } from "@/lib/br-entregas";
import { liberacoes, ofertasPorProduto, type OfertasEs } from "@/lib/es-ofertas";
import { estadoVideoEs, type VideoResumo } from "@/lib/video-estado";

export type Regiao = "es" | "br";
export const caminhoPedido = (id: string) => `/dashboard/${encodeURIComponent(id)}`;
export type DataPedido = Date | string | null;
type Dinheiro = { toString(): string } | string | number | null;
export const produtos = {
  musica: "Música", pagina: "Página Premium", estilo: "Estilo extra",
  video: "Vídeo", video_bump: "Vídeo com letra", extras: "Músicas extras", livro: "Livro da canção",
} as const;
export type Produto = keyof typeof produtos;
export const grupos = {
  todos: "Todos os pedidos", compras: "Compras", pendentes: "Pendentes", enviados: "Enviados",
  erro: "Com erro", fotos: "Sem fotos", rastreio: "Sem rastreio",
} as const;
export type Grupo = keyof typeof grupos;
export const rotulos = {
  enviado: "Tudo enviado", pendente: "Pendente", erro: "Com erro", fotos: "Aguarda fotos",
  rastreio: "Sem rastreio", cancelado: "Cancelado", aguardando: "Aguarda pgto.",
  recuperado: "Recuperado", recusado: "Recusado", reembolsado: "Reembolsado", pago: "Pago",
};
export type Selo = keyof typeof rotulos;
export type VideoPainel = Partial<VideoResumo> & {
  producao: string;
  entrega_email?: boolean;
  rastreado?: boolean;
  enviado_em?: DataPedido;
  aberto_em?: DataPedido;
  entregue_em?: DataPedido;
  envio_confirmacao?: boolean;
  envio_confirmacao_em?: DataPedido;
  fotos_qtd?: number;
  valor?: Dinheiro;
};

// A fila seleciona só os campos do cartão. Links, telefone e letra ficam na ficha.
export type FontePedido = OfertasEs & {
  id: string; nome: string; status: string;
  email?: string | null; data_pedido?: DataPedido;
  canal?: string | null; funil?: string | null; versao?: string;
  gerou_musica?: boolean; erro_geracao?: boolean; up_erro_geracao?: boolean;
  entrega_email?: boolean; entrega_whatsapp?: boolean;
  pagina_entrega_email?: boolean; up_entrega_email?: boolean;
  data_entrega?: DataPedido; pagina_data_entrega?: DataPedido; up_data_entrega?: DataPedido;
  rastreado?: boolean; up1_rastreado?: boolean; up2_rastreado?: boolean; ds_rastreado?: boolean;
  bumps?: string | null; bumps_enviados?: string | null;
  link_audio?: string | null; link_pagina?: string | null; link_audio2?: string | null;
  video?: VideoPainel | null;
  libro?: { estado: "pronto" | "criando" | "fotos" | "desconhecido"; valor?: number } | null;
  valor?: Dinheiro; up1_valor?: Dinheiro; up2_valor?: Dinheiro; ds_valor?: Dinheiro;
  upsell_amount?: string | null; bump1_valor?: Dinheiro;
};
export type Entrega = {
  produto: Produto;
  enviada: boolean;
  erro: boolean;
  semFotos?: boolean;
  semConfirmacao?: boolean;
  quando?: DataPedido;
  canal?: string;
  situacao?: string;
};
export type Venda = {
  oferta: string;
  produtos: Produto[];
  valor: number;
  rastreada: boolean | null;
};
export type Leitura = {
  entregas: Entrega[];
  vendas: Venda[];
  selo: Selo;
  pendente: boolean;
  comErro: boolean;
  semFotos: boolean;
  semRastreio: boolean;
  encerrado: boolean;
};
const valor = (v?: Dinheiro) => Math.round((Number(v) || 0) * 100);
const vendeu = (p: FontePedido) => p.status === "pago" || p.status === "cancelado";

export function emailPedido(p: FontePedido) {
  return (p.email || "").split("?", 1)[0].trim();
}

// Valor em centavos do pedido inteiro, mesmo quando a lista filtra um único produto.
// Antes do pagamento, só há o preço informado no pedido.
export function valorPedido(p: FontePedido, leitura: Leitura): number | null {
  const preco = p.valor == null || !String(p.valor).trim() || !Number.isFinite(Number(p.valor))
    ? null : valor(p.valor);
  if (!leitura.vendas.length) return preco;
  const total = leitura.vendas.reduce((s, v) => s + v.valor, 0);
  return total === 0 && preco === null ? null : total;
}

function lerBr(p: FontePedido) {
  const entregas: Entrega[] = [], vendas: Venda[] = [];
  const bumps = bumpsMapa(p.bumps);
  const video = p.video;
  const linhas = linhasEntregaBr({
    ...p, video: video ? { ...video, status: video.status ?? "", entrega_whatsapp: !!video.entrega_whatsapp } : null,
  });
  for (const l of linhas) {
    const upsell = l.item === "video" && !bumps.video;
    if (upsell ? video?.status !== "pago" : !vendeu(p)) continue;
    const produto = l.item === "video" && !upsell ? "video_bump" : l.item;
    const falha = l.email === "erro" || l.whats === "erro";
    const enviada = !falha && (l.email === "ok" || l.whats === "ok");
    const erro = !enviada && (falha || l.cor === "vermelho" || (l.item === "musica" && !!p.erro_geracao && !p.gerou_musica));
    const canais = [l.whats === "ok" && "WhatsApp", l.email === "ok" && "e-mail"].filter(Boolean);
    entregas.push({
      produto, enviada, erro,
      semFotos: l.item === "video" && !enviada && video?.producao === "aguardando_fotos",
      quando: l.item === "musica" ? p.data_entrega || quandoEntregueBr(p.bumps_enviados, "musica")
        : l.quando || quandoEntregueBr(p.bumps_enviados, l.item),
      canal: canais.join(" e "),
      situacao: falha ? "Falha no envio" : !enviada && !erro && l.cor === "cinza" ? l.texto.replace(/^⏳ /, "") : undefined,
    });
  }
  if (vendeu(p)) vendas.push({ oferta: "front", produtos: entregas.map(e => e.produto).filter(x => x !== "video"), valor: valor(p.valor), rastreada: !!p.rastreado });
  if (video?.status === "pago" && !bumps.video) vendas.push({ oferta: "video", produtos: ["video"], valor: valor(video.valor), rastreada: !!video.rastreado });
  return { entregas, vendas };
}

function lerEs(p: FontePedido) {
  const entregas: Entrega[] = [], vendas: Venda[] = [];
  const direitos = liberacoes(p);
  const ofertas = ofertasPorProduto(p);
  const v = p.video;
  const incluido = p.funil === "abc-es-v3" || p.versao === "V3";
  const pagos = (p.upsell ?? "").split(",").map(x => x.trim().replace(/-teste$/, ""));
  const valores = (p.upsell_amount ?? "").split(",");
  const preco = (...chaves: string[]) => {
    const campo = valores[pagos.findIndex(x => chaves.includes(x))]?.trim();
    return campo && Number.isFinite(Number(campo)) ? valor(campo) : undefined;
  };
  const antigas = !v && !direitos.estilo && (pagos.includes("versoes") || (direitos.video && !p.bump1 && !ofertas.video && !pagos.includes("video")));
  // No funil novo, um estilo pago sem o campo estilo2 é uma pendência de produção.
  const faltaEstilo = p.up2_status === "pago" && !p.estilo2 && (!!ofertas.estilo || pagos.includes("estilo_app"));
  const segundo: Produto = direitos.estilo || faltaEstilo ? "estilo" : antigas ? "extras" : "video";
  const falha = !!p.erro_geracao && !p.gerou_musica && !p.entrega_email;
  if (vendeu(p)) {
    entregas.push({ produto: "musica", enviada: !!p.entrega_email, quando: p.data_entrega, erro: falha });
    vendas.push({ oferta: "front", produtos: ofertas.video === "order bump" ? ["musica", "video"] : ["musica"], valor: valor(p.valor), rastreada: p.canal ? null : !!p.rastreado });
  }
  // A página incluída na V3 sai com a música. Não é uma segunda compra.
  if (direitos.pagina && !incluido) {
    entregas.push({ produto: "pagina", enviada: !!p.pagina_entrega_email, quando: p.pagina_data_entrega, erro: falha && !p.pagina_entrega_email });
  }
  if (direitos.estilo || faltaEstilo || antigas) {
    entregas.push({ produto: segundo, enviada: !!p.up_entrega_email, quando: p.up_data_entrega, erro: (!!p.up_erro_geracao || faltaEstilo) && !p.up_entrega_email });
  }
  if (v || direitos.video_cartoon || (ofertas.video && ofertas.video !== "order bump") || (direitos.video && !antigas && !faltaEstilo)) {
    const estado = v && estadoVideoEs({ ...v, entrega_email: !!v.entrega_email });
    const semFotos = v?.producao === "aguardando_fotos" && !v.entrega_email;
    entregas.push({
      produto: "video", enviada: !!v?.entrega_email, quando: v?.entregue_em,
      erro: !v || (!v.entrega_email && estado?.chave === "erro"),
      semFotos, semConfirmacao: semFotos && !v?.envio_confirmacao && !v?.aberto_em,
      situacao: !v ? "Vídeo não criado" : estado?.rotulo,
    });
  }

  if (p.libro || pagos.includes("libro_app")) {
    const estado = p.libro?.estado;
    entregas.push({
      produto: "livro", enviada: estado === "pronto", erro: false, semFotos: estado === "fotos",
      situacao: estado === "pronto" ? "Disponível no app" : estado === "criando" ? "Em criação" : estado === "fotos" ? "Aguarda fotos" : "A confirmar",
    });
    vendas.push({ oferta: "livro_app", produtos: ["livro"], valor: preco("libro_app") ?? valor(p.libro?.valor), rastreada: null });
  }

  // Um combo entrega vários produtos, mas tem uma única cobrança e um único rastreio.
  if (pagos.includes("combo4")) {
    const total = preco("combo4") ?? valor(p.up1_valor) + valor(p.up2_valor) + valor(p.bump1_valor);
    vendas.push({ oferta: "ds4", produtos: ["pagina", "estilo", "video"], valor: total,
      rastreada: !!(p.up1_rastreado && p.up2_rastreado && v?.rastreado) });
  } else {
    if (!incluido && p.up1_status === "pago") vendas.push({
      oferta: ofertas.pagina || "up1", produtos: ["pagina"], valor: valor(p.up1_valor), rastreada: !!p.up1_rastreado,
    });
    if (p.up2_status === "pago") vendas.push({
      oferta: ofertas.estilo === "app" ? "estilo_app" : ofertas.estilo || "up2",
      produtos: [segundo], valor: valor(p.up2_valor), rastreada: ofertas.estilo === "app" ? null : !!p.up2_rastreado,
    });
    if (direitos.ds_tipo) vendas.push({
      oferta: direitos.ds_tipo, produtos: direitos.ds_tipo === "ds1" ? ["pagina"] : direitos.ds_tipo === "ds2" ? [segundo] : ["pagina", segundo],
      valor: valor(p.ds_valor), rastreada: !!p.ds_rastreado,
    });
    if (ofertas.video && ofertas.video !== "order bump") vendas.push({
      oferta: ofertas.video === "app" ? "video_app" : ofertas.video, produtos: ["video"],
      valor: preco("video_up", "video_ds", "ob1", "video_app") ?? valor(p.bump1_valor), rastreada: ofertas.video === "app" ? null : !!v?.rastreado,
    });
  }
  return { entregas, vendas };
}

/** A fila, os contadores e o topo da ficha usam exatamente a mesma leitura. */
export function lerPedido(regiao: Regiao, p: FontePedido): Leitura {
  const { entregas, vendas } = regiao === "es" ? lerEs(p) : lerBr(p);
  const encerrado = ["cancelado", "reembolsado", "estornado", "chargeback", "refunded", "recuperado"].includes(p.status);
  const incompletos = encerrado ? [] : entregas.filter(e => !e.enviada);
  const pendente = incompletos.length > 0;
  const semFotos = incompletos.some(e => e.semFotos);
  const comErro = incompletos.some(e => e.erro);
  const semRastreio = vendas.some(v => v.rastreada === false);
  const selo: Selo = p.status === "recuperado" ? "recuperado" : encerrado ? (p.status === "cancelado" ? "cancelado" : "reembolsado")
    : comErro ? "erro" : semFotos ? "fotos" : pendente ? "pendente" : entregas.length ? "enviado"
    : p.status === "recusado" ? "recusado" : "aguardando";
  return { entregas, vendas, pendente, semFotos, comErro, semRastreio, selo, encerrado };
}

export type OperacaoRapida = "musica" | "estilo" | "video" | "criar_video" | "envio" | "geral";

// Usar apenas operações que o fluxo da região realmente executa. A confirmação
// final (destino e efeito) é a mesma dos botões em Envios e produção.
export function acaoRapida(regiao: Regiao, p: FontePedido, leitura: Leitura, admin: boolean):
  { acao: OperacaoRapida; texto: string } | null {
  if (p.status !== "pago" || leitura.encerrado) return null;
  const falha = leitura.entregas.find(e => e.erro);
  const gerada = p.gerou_musica || p.link_audio || p.link_pagina;
  if (falha) {
    if (falha.produto === "musica" && !gerada) return { acao: "musica", texto: "Gerar música" };
    if (regiao === "es" && (falha.produto === "extras" || falha.produto === "estilo" && p.estilo2)) {
      return { acao: "estilo", texto: falha.produto === "estilo" ? "Refazer estilo" : "Refazer extras" };
    }
    if (falha.produto === "video" || falha.produto === "video_bump") {
      if (p.video && p.video.producao !== "concluido") return { acao: "video", texto: "Refazer vídeo" };
      if (!p.video && regiao === "br" && admin) return { acao: "criar_video", texto: "Criar vídeo" };
    }
  }
  if (!gerada || leitura.semFotos || (regiao === "br" && !p.link_audio && !p.link_pagina)) return null;
  const faltam = leitura.entregas.filter(e => !e.enviada);
  if (faltam.length && !faltam.some(e => e.produto === "musica")) {
    const pronto = faltam.some(e => e.produto === "pagina" ? p.link_pagina :
      e.produto === "estilo" || e.produto === "extras" ? p.link_audio2 :
      e.produto !== "livro" && p.video?.producao === "concluido");
    if (!pronto) return null;
    if (regiao === "br") return admin && p.bumps ? { acao: "geral", texto: "Envio geral" } : null;
    return { acao: "envio", texto: "Enviar por e-mail" };
  }
  return { acao: "envio", texto: leitura.pendente ? "Enviar música" : "Reenviar" };
}
