"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Abas, RAIZ } from "@/components/painel/Casca";
import { Pil, Titulo, type Tom } from "@/components/painel/Pecas";

/* Pedidos pagos que viraram "contato inválido": o e-mail voltou e o corretor
   automático não achou o erro (ou foi cancelado à mão). Corrige o e-mail aqui e
   o pedido volta pra pago e é reenviado pelo e-mail de suporte. */

type Cor = "vermelho" | "branco" | "amarelo" | "verde";
type Cancelado = { id: string; nome: string; email: string; atualizado_em: string; reenvio_cancelado_em: string | null; cor: Cor };

// fundo do cartão: amarelo = enviando, vermelho = voltou de novo; o verde (entregue) não tem classe no desenho e vai por style
const CARTAO: Record<Cor, string> = { vermelho: " verm", branco: "", amarelo: " amar", verde: "" };
const SITUACAO: Record<Cor, { texto: string; tom: Tom }> = {
  vermelho: { texto: "Voltou de novo: achar outro contato", tom: "ruim" },
  branco:   { texto: "Não reenviado", tom: "cinza" },
  amarelo:  { texto: "Enviando…", tom: "sol" },
  verde:    { texto: "✓ Entregue", tom: "ok" },
};

const dataBR = (d: string | null) =>
  d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

export default function CanceladosPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const isAdmin = (session?.user as any)?.role === "ADMIN";

  const [pedidos, setPedidos] = useState<Cancelado[] | null>(null);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    if (status === "unauthenticated") router.push("/login");
    if (status === "authenticated" && !isAdmin) router.push("/dashboard/es");
  }, [status, isAdmin, router]);

  async function carregar() {
    const r = await fetch("/api/es/cancelados");
    const j = await r.json();
    setPedidos(j.pedidos ?? []);
    setEmails(Object.fromEntries((j.pedidos ?? []).map((p: Cancelado) => [p.id, p.email.split("?")[0]])));
  }
  // atualiza sozinho: amarelo vira verde (entregue) ou vermelho (voltou de novo)
  useEffect(() => {
    if (!isAdmin) return;
    carregar();
    const t = setInterval(carregar, 30000);
    return () => clearInterval(t);
  }, [isAdmin]);

  async function reenviar(p: Cancelado) {
    setEnviando(p.id); setAviso(null);
    try {
      const r = await fetch("/api/es/cancelados", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p.id, email: emails[p.id] }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Erro ao salvar");
      const t = await fetch("/api/es/trigger/" + p.id, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: "envio_smtp" }),
      });
      if (!t.ok) throw new Error("E-mail salvo e pedido voltou pra pago, mas o envio falhou: use o botão no pedido.");
      setAviso({ tipo: "ok", texto: `${p.nome}: enviado para ${j.email}.` });
      await carregar();
    } catch (e: any) {
      setAviso({ tipo: "erro", texto: e.message });
    } finally {
      setEnviando(null);
    }
  }

  if (status === "loading" || !isAdmin) return null;

  return (
    <>
      <Link href={`${RAIZ.es}?aba=mais`} className="voltar">‹ Mais</Link>
      <Titulo sobre="pedidos pagos com e-mail inválido">Cancelados</Titulo>

      <p className="nota">
        Pedidos pagos cujo e-mail de entrega voltou (endereço inexistente). Corrija o e-mail e clique em
        <b> Salvar e reenviar</b>: o pedido volta para pago e a entrega sai pelo e-mail de suporte.
        <span className="block mt-1">🟡 enviando · 🟢 entregue (sai da lista 24 h depois) · 🔴 o e-mail voltou de novo. Atualiza sozinho a cada 30 s.</span>
      </p>

      {aviso && <div className={`aviso ${aviso.tipo === "ok" ? "bom" : "ruim"}`}>{aviso.texto}</div>}

      {pedidos === null ? (
        <p className="conta">Carregando...</p>
      ) : pedidos.length === 0 ? (
        <p className="conta">✓ Nenhum pedido pago cancelado.</p>
      ) : (
        <div className="grupo" style={{ marginTop: 14 }}>
          {pedidos.map((p) => (
            <div key={p.id} className={`cartao${CARTAO[p.cor]}`} style={p.cor === "verde" ? { background: "rgba(140,184,121,.2)" } : undefined}>
              <div className="cab">
                <Link href={`/dashboard/es/pedido/${p.id}`} className="font-semibold">{p.nome} ›</Link>
                <span>{dataBR(p.atualizado_em)}</span>
              </div>
              <p className="font-mono text-xs" style={{ color: "var(--texto-3)" }}>{p.id}</p>
              <input value={emails[p.id] ?? ""} onChange={(e) => setEmails((m) => ({ ...m, [p.id]: e.target.value }))}
                     className="campo font-mono" />
              <div className="pe">
                <Pil tom={SITUACAO[p.cor].tom}>
                  {SITUACAO[p.cor].texto}
                  {p.reenvio_cancelado_em && ` · reenviado ${dataBR(p.reenvio_cancelado_em)}`}
                </Pil>
                <button type="button" className="acao" onClick={() => reenviar(p)} disabled={enviando !== null}>
                  {enviando === p.id ? "Enviando..." : p.cor === "branco" ? "Salvar e reenviar" : "Reenviar de novo"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Abas op="es" ativa="mais" />
    </>
  );
}
