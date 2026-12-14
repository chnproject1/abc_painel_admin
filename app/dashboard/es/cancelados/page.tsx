"use client";

import Navegacao from "@/components/painel/Navegacao";
import Icone from "@/components/painel/Icone";
import { LinkPedido, useConsultaPedido } from "@/components/painel/ConsultaPedido";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/* Pedidos pagos que viraram "contato inválido": o e-mail voltou e o corretor
   automático não achou o erro (ou foi cancelado à mão). Corrige o e-mail aqui e
   o pedido volta pra pago e é reenviado pelo e-mail de suporte. */

type Cor = "vermelho" | "branco" | "amarelo" | "verde";
type Cancelado = { id: string; nome: string; email: string; atualizado_em: string; reenvio_cancelado_em: string | null; cor: Cor };

const situacao = {
  vermelho: ["E-mail voltou", "erro"], branco: ["Não reenviado", "pendente"],
  amarelo: ["Enviando", "pendente"], verde: ["Entregue", "enviado"],
};

const dataBR = (d: string | null) =>
  d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

export default function CanceladosPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const { aberto } = useConsultaPedido();
  const isAdmin = (session?.user as any)?.role === "ADMIN";

  const [pedidos, setPedidos] = useState<Cancelado[] | null>(null);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [busca, setBusca] = useState("");
  const [grupo, filtrar] = useState<"corrigir" | "reenviados" | "">("");
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (status === "unauthenticated") router.push("/login");
    if (status === "authenticated" && !isAdmin) router.push("/dashboard/es");
  }, [status, isAdmin, router]);

  async function carregar() {
    try {
      const r = await fetch("/api/es/cancelados", { cache: "no-store" });
      if (!r.ok) throw new Error();
      const j = await r.json();
      setPedidos(j.pedidos ?? []);
      setErro("");
    } catch { setErro("Não foi possível atualizar a lista."); }
  }
  // atualiza sozinho: amarelo vira verde (entregue) ou vermelho (voltou de novo)
  useEffect(() => {
    if (!isAdmin || aberto) return;
    carregar();
    const t = setInterval(carregar, 30000);
    return () => clearInterval(t);
  }, [isAdmin, aberto]);

  async function reenviar(p: Cancelado) {
    const email = (emails[p.id] ?? p.email.split("?")[0]).trim();
    if (!confirm("Salvar e reenviar o pedido de " + p.nome + " para " + email + "?")) return;
    setEnviando(p.id); setAviso(null);
    try {
      const r = await fetch("/api/es/cancelados", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p.id, email }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Erro ao salvar");
      setEmails(anteriores => {
        const restantes = { ...anteriores };
        delete restantes[p.id];
        return restantes;
      });
      const t = await fetch("/api/es/trigger/" + encodeURIComponent(p.id), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: "envio_smtp" }),
      });
      if (!t.ok) throw new Error("O e-mail foi salvo e o pedido voltou para pago. O envio falhou. Tente novamente na ficha.");
      setAviso({ tipo: "ok", texto: `${p.nome} · envio solicitado para ${j.email}.` });

    } catch (e: any) {
      setAviso({ tipo: "erro", texto: e.message });
    } finally {
      await carregar();
      setEnviando(null);
    }
  }

  if (status === "loading" || !isAdmin) return null;

  const termo = busca.trim().toLowerCase().replace(/^#/, "");
  const resultados = pedidos?.filter(p => [p.nome, p.email, p.id].some(v => v.toLowerCase().includes(termo)));
  const corrigir = resultados?.filter(p => p.cor === "branco" || p.cor === "vermelho");
  const reenviados = resultados?.filter(p => p.cor === "amarelo" || p.cor === "verde");
  const lista = grupo === "corrigir" ? corrigir : grupo === "reenviados" ? reenviados : resultados;

  return <div>
    <Navegacao ativa="cancelar" regiao="es" />
    <main className="pa-apoio space-y-4">
      <h1>Cancelados</h1>
      <p className="pa-aux">E-mails de entrega que voltaram. Abra um pedido para corrigir o endereço e reenviar pelo suporte.</p>
      <label className="pa-busca">
        <Icone nome="lupa" />
        <input type="search" aria-label="Buscar cancelados" placeholder="Nome, e-mail ou pedido"
          value={busca} onChange={e => setBusca(e.target.value)} />
      </label>
      <div className="pa-rapidos" role="group" aria-label="Situação do e-mail">
        <button data-cor="erro" aria-pressed={grupo === "corrigir"}
          onClick={() => filtrar(grupo === "corrigir" ? "" : "corrigir")}>
          <strong>{corrigir?.length ?? "–"}</strong>A corrigir
        </button>
        <button data-cor="enviados" aria-pressed={grupo === "reenviados"}
          onClick={() => filtrar(grupo === "reenviados" ? "" : "reenviados")}>
          <strong>{reenviados?.length ?? "–"}</strong>Reenviados
        </button>
      </div>
      {aviso && <p role={aviso.tipo === "ok" ? "status" : "alert"} className="pa-ok">{aviso.texto}</p>}
      {erro && <p role="alert">{erro}</p>}
      {lista?.length ? <div className="pa-lista pa-cancelados">
        {lista.map(p => <details key={p.id}>
          <summary className="pa-linha">
            <span>{p.nome}</span>
            <span className="pa-selo" data-selo={situacao[p.cor][1]}>{situacao[p.cor][0]}</span>
          </summary>
          <form className="pa-form" onSubmit={e => { e.preventDefault(); reenviar(p); }}>
            <div className="pa-titulo-linha">
              <span>Atualizado em {dataBR(p.atualizado_em)}</span>
              {p.reenvio_cancelado_em && <span>Último reenvio em {dataBR(p.reenvio_cancelado_em)}</span>}
            </div>
            <label>E-mail de entrega
              <input type="email" required disabled={!!enviando} value={emails[p.id] ?? p.email.split("?")[0]}
                onChange={e => { const valor = e.target.value; setEmails(m => ({ ...m, [p.id]: valor })); }} />
            </label>
            <div className="pa-botoes">
              <LinkPedido regiao="es" id={p.id} className="pa-btn">Ver pedido</LinkPedido>
              <button type="submit" disabled={!!enviando} className="pa-btn pa-primario">
                {enviando === p.id ? "Enviando…" : "Salvar e reenviar"}
              </button>
            </div>
          </form>
        </details>)}
      </div> : !erro && <p className="pa-vazio">{pedidos ? "Nenhum pedido encontrado." : "Carregando…"}</p>}
      <p className="pa-aux">Atualização a cada 30 segundos. Os pedidos entregues saem da lista depois de 24 horas.</p>
    </main>
  </div>;
}
