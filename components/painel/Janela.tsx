"use client";
import { useEffect, useRef } from "react";

export default function Janela({ titulo, fechar, children }: {
  titulo: string; fechar: () => void; children: React.ReactNode;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialogo.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return <dialog ref={dialogo} aria-label={titulo} className="pa-janela"
    onCancel={e => { e.preventDefault(); fechar(); }}
    onClick={e => { if (e.target === e.currentTarget) fechar(); }}>
    <div className="pa-conteudo">{children}</div>
  </dialog>;
}
