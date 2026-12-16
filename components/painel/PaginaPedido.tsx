"use client";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import type { Regiao } from "@/lib/painel/pedidos";
import { inicio } from "./Navegacao";
import { DetalhePedido } from "./ConsultaPedido";

export default function PaginaPedido({ regiao, id }: { regiao: Regiao; id: string }) {
  const router = useRouter();
  const proteger = useRef(() => true);
  const voltar = () => {
    if (!proteger.current()) return;
    // Após F5 o navegador pode esvaziar o referrer, mas conserva a entrada
    // criada ao clicar na lista. Um link colado não tem essa origem.
    const veioDaLista = window.history.state?.pedidoPainel?.id === id;
    if (window.history.length > 1 && (veioDaLista || document.referrer.startsWith(location.origin + "/dashboard"))) router.back();
    else router.push(inicio(regiao));
  };
  return <main className="pa-avulsa">
    <DetalhePedido regiao={regiao} id={id} onClose={voltar} proteger={proteger} />
  </main>;
}
