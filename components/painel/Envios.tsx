import { produtos, type FontePedido, type DataPedido, type Leitura, type Regiao } from "@/lib/painel/pedidos";
import { cidades, fusos } from "@/lib/painel/periodo";
import Icone, { type NomeIcone } from "./Icone";
import { simbolos } from "./Relatorios";

type Dados = FontePedido & {
  data_pedido?: DataPedido; reprocesso_em?: DataPedido; recuperacao_em?: DataPedido;
};
type Props = { pedido: Dados; regiao: Regiao; leitura: Leitura };
export function dataHora(d: DataPedido | undefined, regiao: Regiao) {
  if (!d || !Number.isFinite(+new Date(d))) return "";
  return new Date(d).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: fusos[regiao],
  }).replace(",", " ·");
}

function Linha({ icone, nome, valor, cor }: {
  icone: NomeIcone; nome: string; valor: string; cor?: string;
}) {
  return <div className="pa-entrega" data-cor={cor}>
    <span><Icone nome={icone} tamanho={16} />{nome}</span><b>{valor}</b>
  </div>;
}

export function Envios({ pedido: p, regiao, leitura, historico, admin }: Props & { historico: () => void; admin: boolean }) {
  const v = p.video;
  const convite = v?.envio_confirmacao_em || v?.enviado_em;
  const hora = (d?: DataPedido) => dataHora(d, regiao);
  const faltamFotos = v?.producao === "aguardando_fotos" && !v.fotos_qtd;
  return <section className="pa-cartao pa-envios">
    <div className="pa-titulo-linha">
      <h3>Envio e acesso</h3>
      <button className="pa-link" onClick={historico}>Histórico<Icone nome="direita" tamanho={15} /></button>
    </div>
    {leitura.entregas.map(e => {
      const musica = e.produto === "musica";
      const titulo = musica && p.versao === "V3" ? "Música e página" : produtos[e.produto];
      const status = e.enviada ? hora(e.quando) || (e.produto === "livro" ? "Disponível no app" : "Enviado")
        : leitura.encerrado ? "Não enviado" : e.situacao || (e.erro ? "Com erro" : e.semFotos ? "Aguarda fotos" : "Pendente");
      return <div key={e.produto} className="pa-etapa">
        <Linha icone={e.erro ? "erro" : simbolos[e.produto]} nome={titulo} valor={status}
          cor={e.enviada ? "enviados" : leitura.encerrado ? "" : e.erro ? "erro" : "pendentes"} />
        {e.enviada && e.produto !== "livro" && <p className="pa-canal">
          {e.canal ? "Envio por " + e.canal : regiao === "es" ? "Envio por e-mail" : "Envio registrado"}
          {!e.quando && " · horário não registrado"}
        </p>}
        {musica && e.enviada && <Linha icone="link" nome="Abertura do link da música" valor="Sem medição" />}
      </div>;
    })}
    {!leitura.entregas.length && <p className="pa-aux">Nenhum item pago para enviar.</p>}
    {v && <>
      <Linha icone="enviar" nome="Convite para enviar fotos" valor={hora(convite) || (v.envio_confirmacao ? "Enviado" : "Sem registro")}
        cor={convite || v.envio_confirmacao ? "enviados" : ""} />
      <Linha icone="link" nome={v.aberto_em ? "Link de fotos aberto" : "Abertura do link de fotos"}
        valor={hora(v.aberto_em) || "Sem registro"} cor={v.aberto_em ? "enviados" : ""} />
      <Linha icone="fotos" nome="Fotos do vídeo" valor={v.fotos_qtd ?
        [v.fotos_qtd + (v.fotos_qtd === 1 ? " foto" : " fotos"), hora(v.fotos_em)].filter(Boolean).join(" · ")
        : faltamFotos ? "Aguardando" : "Nenhuma"}
        cor={v.fotos_qtd ? "enviados" : faltamFotos ? "fotos" : ""} />
    </>}
    {admin && leitura.semRastreio && <Linha icone="rastreio" nome="Venda na UTMify" valor="Sem rastreio" cor="rastreio" />}
  </section>;
}

export function Historico({ pedido: p, regiao, leitura }: Props) {
  const eventos: { data: Date; texto: string }[] = [];
  function incluir(data: DataPedido | undefined, texto: string) {
    if (data && Number.isFinite(+new Date(data))) eventos.push({ data: new Date(data), texto });
  }
  incluir(p.data_pedido || p.criado_em, "Pedido registrado");
  incluir(p.recuperacao_em, "E-mail de recuperação");
  incluir(p.reprocesso_em, "Último reprocessamento automático");
  const v = p.video;
  incluir(v?.pago_em, "Pagamento do vídeo");
  incluir(v?.envio_confirmacao_em || v?.enviado_em, "Convite para enviar fotos");
  incluir(v?.aberto_em, "Link de fotos aberto");
  incluir(v?.fotos_em, "Fotos do vídeo recebidas");
  incluir(v?.concluido_em, "Produção do vídeo concluída");
  for (const e of leitura.entregas) {
    if (e.enviada) incluir(e.quando, `Envio de ${produtos[e.produto].toLowerCase()} por ${e.canal || "e-mail"}`);
  }
  eventos.sort((a, b) => +a.data - +b.data);
  return <section className="pa-cartao">
    <h2>Histórico</h2>
    <p className="pa-aux">Horários registrados em {cidades[regiao]}</p>
    {!eventos.length && <p className="pa-vazio">Ainda não há horários registrados.</p>}
    <ol className="pa-historico">
      {eventos.map(({ data, texto }, i) => <li key={i}>
        <time dateTime={data.toISOString()}>{dataHora(data, regiao)}</time><span>{texto}</span>
      </li>)}
    </ol>
  </section>;
}
