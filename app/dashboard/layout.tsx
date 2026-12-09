import { Suspense } from "react";
import { Topo } from "@/components/painel/Casca";

/* Todas as telas do painel ficam dentro de .painel (as cores e as peças estão em
   app/globals.css) e ganham a troca de operação no topo. As abas de baixo são de cada tela. */
export default function PainelLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="painel">
      <div className="tela">
        <Suspense fallback={<div className="cima" />}><Topo /></Suspense>
        {children}
      </div>
    </div>
  );
}
