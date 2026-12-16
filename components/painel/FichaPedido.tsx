"use client";
import { Children, isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { acaoRapida, emailPedido, lerPedido, rotulos, valorPedido, type OperacaoRapida, type FontePedido, type Regiao } from "@/lib/painel/pedidos";
import { cidades, dataHora, dataPainel } from "@/lib/painel/periodo";
import { iniciais } from "./Navegacao";
import { dinheiro } from "./Relatorios";
import { Envios, Historico } from "./Envios";
import { useConsultaPedido } from "./ConsultaPedido";
import { urlPedido, type PropsPedido } from "./usePedido";
import Icone from "./Icone";

type Dados = FontePedido & {
  telefone?: string; email: string; plano?: string; pais?: string; letra?: string;
  estilo?: string; app?: { senha: boolean; premium_ate: string | null } | null;
};
type Edicao = Partial<Record<"nome" | "telefone" | "email" | "letra" | "estilo" | "estilo2", string>>;
type Modo = "pedido" | "musica" | "cliente" | "historico";
type Props = Omit<PropsPedido, "id"> & {
  regiao: Regiao; pedido: Dados; admin: boolean; produtor: boolean; atualizar: (dados: Edicao) => void;
  aviso: { tipo: string; texto: string } | null; erro: string; ocupado: boolean;
  executar: (acao: OperacaoRapida) => void; children: ReactNode;
};

export function EstadoPedido({ erro, voltar, tentar }: { erro: string; voltar: () => void; tentar: () => void }) {
  return <div className="pa-vazio" role="status">
    {erro || "Carregando pedido…"}
    {erro && <button className="pa-btn" onClick={tentar}>Tentar novamente</button>}
    <button className="pa-link" onClick={voltar}>Voltar</button>
  </div>;
}

const atalhos = {
  enviar: "Produção", musica: "Músicas", video: "Vídeo e fotos", livro: "Livro", rastreio: "Ofertas", pedidos: "Dados",
};
type GrupoPedido = { titulo: string; icone: keyof typeof atalhos; children: ReactNode };

export function Mais({ titulo, icone, children }: GrupoPedido) {
  const { computador } = useConsultaPedido();
  return <details className="pa-mais" id={`pa-grupo-${icone}`} open={computador}>
    <summary><Icone nome={icone} /><span>{titulo}</span><Icone nome="baixo" tamanho={17} /></summary>
    <div className="pa-operacoes">{children}</div>
  </details>;
}

function Atalhos({ children, inicio }: { children: ReactNode; inicio: () => void }) {
  function irPara(icone: GrupoPedido["icone"]) {
    const grupo = document.getElementById(`pa-grupo-${icone}`);
    if (!(grupo instanceof HTMLDetailsElement)) return;
    grupo.open = true;
    grupo.scrollIntoView({ block: "start" });
    grupo.querySelector("summary")?.focus({ preventScroll: true });
  }
  return <nav className="pa-atalhos" aria-label="Seções do pedido">
    <button onClick={inicio}>Resumo e letra</button>
    {Children.map(children, item => {
      if (!isValidElement<GrupoPedido>(item) || item.type !== Mais) return null;
      const { icone, titulo } = item.props;
      return <button title={titulo} onClick={() => irPara(icone)}>{atalhos[icone]}</button>;
    })}
  </nav>;
}

function informacoes(p: Dados) {
  return { nome: p.nome || "", email: emailPedido(p), telefone: p.telefone || "" };
}
function composicao(p: Dados) {
  return { estilo: p.estilo || "", estilo2: p.estilo2 || "", letra: p.letra || "" };
}

export default function FichaPedido({ regiao, pedido: p, admin, produtor, atualizar, onClose, proteger,
  aviso, erro, ocupado, executar, children }: Props) {
  const { computador } = useConsultaPedido();
  const [modo, tela] = useState<Modo>("pedido");
  const principal = modo === "pedido";
  const ampla = computador && principal;
  const editarMusica = modo === "musica" || ampla;
  const [edicaoContato, contato] = useState<ReturnType<typeof informacoes> | null>(null);
  const cliente = edicaoContato ?? informacoes(p);
  const [edicaoMusica, editar] = useState<ReturnType<typeof composicao> | null>(null);
  const musica = edicaoMusica ?? composicao(p);
  const [salvando, gravando] = useState(false);
  const [falha, informar] = useState("");
  const [sucesso, confirmar] = useState("");
  const [grande, expandir] = useState(false);
  const topo = useRef<HTMLDivElement>(null);
  const leitura = lerPedido(regiao, p);
  const atalho = acaoRapida(regiao, p, leitura, admin);
  const selo = produtor && p.status === "pago" ? "pago" : leitura.selo;
  const total = valorPedido(p, leitura);
  const dataPedido = p.data_pedido ?? p.criado_em;
  const temExtra = admin && !!p.estilo2 && leitura.entregas.some(e => e.produto === "estilo");
  const dados = informacoes(p);
  const base = composicao(p);
  const alterouCliente = dados.nome !== cliente.nome || dados.email !== cliente.email || dados.telefone !== cliente.telefone;
  const alterouMusica = base.letra !== musica.letra || base.estilo !== musica.estilo || base.estilo2 !== musica.estilo2;
  const pendente = alterouCliente || alterouMusica;
  const origem = p.canal === "premium" ? "abcPremium" : p.canal === "app" ? "App" : p.versao ? "Quiz " + p.versao : p.funil || "Quiz";
  const nome = p.nome?.trim() || "Sem nome";

  useEffect(() => {
    const checar = () => !salvando && (!pendente || confirm("Descartar as alterações que ainda não foram salvas?"));
    proteger.current = checar;
    function saindo(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    if (pendente || salvando) window.addEventListener("beforeunload", saindo);
    return () => { proteger.current = () => true; window.removeEventListener("beforeunload", saindo); };
  }, [pendente, proteger, salvando]);

  function abrir(destino: Modo) {
    if (salvando) return;
    tela(destino);
    informar(""); confirmar("");
    topo.current?.scrollIntoView({ block: "start" });
    topo.current?.focus({ preventScroll: true });
  }

  async function salvar(evento: React.FormEvent) {
    evento.preventDefault();
    if (salvando) return;
    informar(""); confirmar("");
    const edicao: Edicao = {};
    if (modo === "cliente" && admin) {
      if (!cliente.nome.trim()) return informar("Informe o nome do cliente.");
      const email = cliente.email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(email) || email.includes("..")) return informar("Confira o e-mail do cliente.");
      if (regiao === "br" && cliente.telefone !== dados.telefone) {
        const numero = cliente.telefone.replace(/\D/g, "");
        if (numero.length < 10 || numero.length > 15) return informar("Confira o telefone com DDD.");
        edicao.telefone = numero;
      }
      if (email !== dados.email) edicao.email = email;
      if (cliente.nome.trim() !== dados.nome) edicao.nome = cliente.nome.trim();
    } else if (editarMusica) {
      if (!musica.estilo.trim()) return informar("Informe o estilo musical.");
      if (temExtra && !musica.estilo2.trim()) return informar("Informe o estilo extra.");
      if (!musica.letra.trim()) return informar("Preencha a letra da música.");
      if (musica.letra !== base.letra) edicao.letra = musica.letra;
      if (musica.estilo.trim() !== base.estilo) edicao.estilo = musica.estilo.trim();
      if (temExtra && musica.estilo2.trim() !== base.estilo2) edicao.estilo2 = musica.estilo2.trim();
    }
    if (!Object.keys(edicao).length) {
      if (editarMusica) editar(null); else contato(null);
      return confirmar("As informações já estão salvas.");
    }
    gravando(true);
    try {
      const r = await fetch(urlPedido(regiao, p.id), {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(edicao),
      });
      const resposta = await r.json().catch(() => null);
      if (!r.ok || resposta?.id !== p.id) throw new Error(resposta?.error || "Não foi possível salvar. Tente novamente.");
      atualizar(edicao);
      if (editarMusica) {
        editar(null);
        confirmar("Letra e estilo salvos.");
      } else {
        contato(null);
        tela("pedido");
        confirmar("Dados do pedido atualizados.");
      }
    } catch (e) { informar(e instanceof Error ? e.message : "Erro ao salvar. Tente novamente."); }
    finally { gravando(false); }
  }

  const alterado = editarMusica ? alterouMusica : alterouCliente;
  const detalhes = { regiao, pedido: p, leitura };
  const botaoSalvar = <button type="submit" className="pa-btn pa-primario" disabled={!alterado || salvando}>
    <Icone nome="ok" />{salvando ? "Salvando…" : editarMusica ? "Salvar letra e estilo" : "Salvar alterações"}
  </button>;
  const desfazer = alterado && <button type="button" className="pa-link" disabled={salvando} onClick={() => {
    if (editarMusica) editar(null); else contato(null);
    informar(""); confirmar("");
  }}>Desfazer</button>;
  const estado = <span className={sucesso ? "pa-ok" : "pa-aux"} role="status">{sucesso || (alterado ? "Alterações não salvas" : "")}</span>;
  return <article className="pa-ficha">
    <div tabIndex={-1} ref={topo} />
    <header className="pa-cabecalho">
      <button className="pa-icone" aria-label={principal ? "Voltar à lista" : "Voltar ao pedido"}
        onClick={() => principal ? onClose() : abrir("pedido")}><Icone nome="voltar" tamanho={21} /></button>
      <h2>Pedido <span>#{p.id}</span></h2>
      {ampla && <span className="pa-operacao">{regiao.toUpperCase()}</span>}
      <span className="pa-selo" data-selo={selo}>{rotulos[selo]}</span>
      {ampla && <Atalhos inicio={() => topo.current?.scrollIntoView({ block: "start" })}>{children}</Atalhos>}
    </header>
    {aviso && <div role="status" className="pa-aviso" data-erro={aviso.tipo === "erro"}>{aviso.texto}</div>}
    <div className={ampla ? "pa-miolo pa-ampla" : "pa-miolo"}>
      {erro && <p role="alert">{erro}</p>}
      {sucesso && principal && !ampla && <p className="pa-ok" role="status">{sucesso}</p>}
      <div className="pa-bloco">
        <section className="pa-cartao">
          <div className="pa-pessoa">
            <span className="pa-iniciais">{iniciais(p.nome)}</span>
            <div><h2>{nome}</h2>
              <p>{dados.email}</p>
              {principal && dados.telefone && <p>{dados.telefone}</p>}
            </div>
          </div>
          {principal && <>
            <dl className="pa-dados">
              <div><dt>País</dt><dd>{p.pais || (regiao === "br" ? "Brasil" : "Não informado")}</dd></div>
              <div><dt>Origem</dt><dd>{[origem, p.plano].filter(Boolean).join(" · ")}</dd></div>
              {dataPedido && <div><dt>Pedido · {cidades[regiao]}</dt><dd>{dataHora(dataPedido)}</dd></div>}
              {admin && <div><dt>{leitura.vendas.length ? "Total pago" : "Valor do pedido"}</dt>
                <dd>{total === null ? "Sem valor registrado" : dinheiro(total, regiao)}</dd></div>}
            </dl>
            {p.app && <p className="pa-aux">App {p.app.senha ? "com senha" : "sem senha"}{p.app.premium_ate && " · Premium até " + dataPainel(p.app.premium_ate)}</p>}
          </>}
        </section>
        {!produtor && (principal || editarMusica && !grande) && <Envios {...detalhes} admin={admin}
          historico={ampla ? undefined : () => abrir("historico")} />}
        {modo === "historico" && <>
          <Historico {...detalhes} />
          <div className="pa-botoes">
            <button className="pa-btn" onClick={() => abrir("pedido")}>Ver pedido</button>
            <button className="pa-btn pa-primario" onClick={() => abrir("musica")}>Letra e estilo</button>
          </div>
        </>}
        {principal && <>
          {!ampla && <button className="pa-cartao pa-musica" onClick={() => abrir("musica")}>
            <span className="pa-pessoa">
              <span className="pa-iniciais"><Icone nome="musica" /></span>
              <span><strong>Letra e estilo</strong>
                <small>{[musica.estilo, musica.estilo2].filter(Boolean).join(" · ") || "Editar música"}</small></span>
              <Icone nome="direita" tamanho={17} />
            </span>
            <span className="pa-previa">{musica.letra.trim().split("\n").slice(0, 2).join("\n") || "Adicionar letra"}</span>
            {alterouMusica && <small>Alterações não salvas</small>}
          </button>}
          {alterouCliente && <p className="pa-aux">Os dados do cliente têm alterações não salvas.</p>}
          <div className="pa-botoes">
            {admin && <button className="pa-btn" disabled={salvando} onClick={() => abrir("cliente")}><Icone nome="editar" tamanho={17} />Editar pedido</button>}
            {atalho && <button className="pa-btn pa-primario"
              disabled={ocupado || pendente} onClick={() => executar(atalho.acao)}>
              <Icone nome={atalho.acao === "envio" || atalho.acao === "geral" ? "enviar" : "recuperar"} tamanho={17} />
              {ocupado ? "Aguarde…" : atalho.texto}
            </button>}
          </div>
          {ampla && !produtor && <Historico {...detalhes} />}
        </>}
      </div>
      {(editarMusica || modo === "cliente") && <form onSubmit={salvar} className="pa-form pa-cartao">
        <div className="pa-titulo-linha">
          <h2>{ampla && <Icone nome="musica" />}{editarMusica ? "Letra e estilo" : "Editar pedido"}</h2>
          {ampla ? <div className="pa-botoes">{desfazer}{botaoSalvar}</div> :
            <button className="pa-link" type="button" onClick={() => abrir("pedido")}>Ver pedido<Icone nome="direita" tamanho={14} /></button>}
        </div>
        {ampla && (sucesso || alterado) && estado}
        {ampla && falha && <p role="alert">{falha}</p>}
        <fieldset disabled={salvando} onChange={() => { confirmar(""); informar(""); }}>
          {editarMusica ? <>
            <div className="pa-estilos">
              <label>Estilo musical<input required value={musica.estilo} onChange={e => editar({ ...musica, estilo: e.target.value })} /></label>
              {temExtra && <label>Estilo extra<input required value={musica.estilo2} onChange={e => editar({ ...musica, estilo2: e.target.value })} /></label>}
            </div>
            <div className="pa-letra">
              <div className="pa-titulo-linha"><label htmlFor="pa-letra">Letra</label>
                {!ampla && <button type="button" className="pa-link" aria-expanded={grande} aria-controls="pa-letra"
                  onClick={() => expandir(!grande)}>{grande ? "Recolher" : "Expandir"}</button>}
              </div>
              <textarea id="pa-letra" spellCheck={false} lang={regiao === "es" ? "es" : "pt-BR"}
                rows={ampla ? Math.max(16, musica.letra.split("\n").length) : grande ? 18 : 8}
                required value={musica.letra} onChange={e => editar({ ...musica, letra: e.target.value })} />
            </div>
          </> : <>
            <label>Nome<input required value={cliente.nome} onChange={e => contato({ ...cliente, nome: e.target.value })} /></label>
            <label>E-mail<input required type="email" value={cliente.email} onChange={e => contato({ ...cliente, email: e.target.value })} /></label>
            {regiao === "br" && <label>Telefone<input type="tel" value={cliente.telefone} onChange={e => contato({ ...cliente, telefone: e.target.value })} /></label>}
          </>}
          {!ampla && <>
            {falha && <p role="alert">{falha}</p>}
            <div className="pa-titulo-linha">{estado}{desfazer}</div>
            {botaoSalvar}
          </>}
        </fieldset>
        {editarMusica && !ampla && <p className="pa-aux">Para gerar de novo após salvar, abra “Envios e produção” no pedido.</p>}
      </form>}
      {principal && <fieldset disabled={pendente || salvando} className="pa-grupos">
        {children}
      </fieldset>}
    </div>
  </article>;
}
