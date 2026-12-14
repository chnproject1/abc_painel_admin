"use client";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Regiao } from "@/lib/painel/pedidos";

export type PropsPedido = {
  id: string; onClose: () => void; proteger: RefObject<() => boolean>;
};

export function urlPedido(regiao: Regiao, id: string) {
  return `/api${regiao === "es" ? "/es" : ""}/pedido/${encodeURIComponent(id)}`;
}

export function usePedido<T extends { id: string }>(regiao: Regiao, id: string) {
  const [pedido, setPedido] = useState<T | null>(null);
  const [erro, setErro] = useState("");
  const [toast, setToast] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const atual = useRef<AbortController | null>(null);
  const recarregar = useCallback(async () => {
    atual.current?.abort();
    const c = new AbortController();
    atual.current = c;
    setErro("");
    try {
      const r = await fetch(urlPedido(regiao, id), { signal: c.signal, cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.id) throw new Error(d?.error || "Falha ao consultar o pedido.");
      if (!c.signal.aborted) setPedido(d);
    } catch (e) {
      if (!c.signal.aborted) setErro(e instanceof Error ? e.message : "Erro ao consultar o pedido.");
    }
  }, [regiao, id]);
  useEffect(() => {
    recarregar();
    return () => atual.current?.abort();
  }, [recarregar]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  function mostrarToast(tipo: "ok" | "erro", texto: string) { setToast({ tipo, texto }); }
  return { pedido, setPedido, recarregar, erro, toast, mostrarToast };
}
