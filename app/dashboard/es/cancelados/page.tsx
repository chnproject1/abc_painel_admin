"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/* Pedidos pagos que viraram "contato inválido": o e-mail voltou e o corretor
   automático não achou o erro (ou foi cancelado à mão). Corrige o e-mail aqui e
   o pedido volta pra pago e é reenviado pelo e-mail de suporte. */

type Cor = "vermelho" | "branco" | "amarelo" | "verde";
type Cancelado = { id: string; nome: string; email: string; atualizado_em: string; reenvio_cancelado_em: string | null; cor: Cor };

const LINHA: Record<Cor, string> = { vermelho: "bg-red-50", branco: "", amarelo: "bg-yellow-50", verde: "bg-avocado-50" };
const SITUACAO: Record<Cor, { texto: string; classe: string }> = {
  vermelho: { texto: "Voltou de novo: achar outro contato", classe: "text-red-700" },
  branco:   { texto: "Não reenviado", classe: "text-gray-400" },
  amarelo:  { texto: "Enviando…", classe: "text-yellow-800" },
  verde:    { texto: "✓ Entregue", classe: "text-avocado-700" },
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
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-4 sm:px-6 py-4 flex items-center gap-3">
        <button onClick={() => router.push("/dashboard/es")} className="text-sm text-gray-500 hover:text-gray-800 font-medium shrink-0">
          ⌂ Início
        </button>
        <h1 className="text-base font-bold text-gray-900">Cancelados — e-mail inválido</h1>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4">
        <p className="text-sm text-gray-600">
          Pedidos pagos cujo e-mail de entrega voltou (endereço inexistente). Corrija o e-mail e clique em
          <b> Salvar e reenviar</b>: o pedido volta para pago e a entrega sai pelo e-mail de suporte.
          <span className="block text-xs text-gray-400 mt-1">🟡 enviando · 🟢 entregue (sai da lista 24 h depois) · 🔴 o e-mail voltou de novo. Atualiza sozinho a cada 30 s.</span>
        </p>

        {aviso && <p className={`text-sm ${aviso.tipo === "ok" ? "text-avocado-700" : "text-red-600"}`}>{aviso.texto}</p>}

        <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
          {pedidos === null ? (
            <p className="text-sm text-gray-400 px-4 py-6">Carregando...</p>
          ) : pedidos.length === 0 ? (
            <p className="text-sm text-avocado-700 px-4 py-6">✓ Nenhum pedido pago cancelado.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Atualizado em</th>
                  <th className="text-left px-4 py-3">Cliente</th>
                  <th className="text-left px-4 py-3">E-mail</th>
                  <th className="text-left px-4 py-3">Situação</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pedidos.map((p) => (
                  <tr key={p.id} className={LINHA[p.cor]}>
                    <td className="px-4 py-3 whitespace-nowrap text-gray-500">{dataBR(p.atualizado_em)}</td>
                    <td className="px-4 py-3">
                      <Link href={`/dashboard/es/pedido/${p.id}`} className="font-medium text-gray-900 hover:underline">{p.nome}</Link>
                      <span className="block text-xs text-gray-400 font-mono">{p.id}</span>
                    </td>
                    <td className="px-4 py-3">
                      <input value={emails[p.id] ?? ""} onChange={(e) => setEmails((m) => ({ ...m, [p.id]: e.target.value }))}
                             className="w-full min-w-[220px] border border-gray-300 rounded-lg px-2 py-1.5 text-sm font-mono" />
                    </td>
                    <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${SITUACAO[p.cor].classe}`}>
                      {SITUACAO[p.cor].texto}
                      {p.reenvio_cancelado_em && <span className="block font-normal text-gray-400">reenviado {dataBR(p.reenvio_cancelado_em)}</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => reenviar(p)} disabled={enviando !== null}
                              className="px-3 py-1.5 rounded-lg bg-gray-900 text-white text-sm font-medium whitespace-nowrap disabled:opacity-50">
                        {enviando === p.id ? "Enviando..." : p.cor === "branco" ? "Salvar e reenviar" : "Reenviar de novo"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
}
