"use client";

import { useEffect, useMemo } from "react";
import { sincronizarCacheMidiaOperacional } from "@/lib/media-cache-operacional";

/**
 * Hook exclusivo para painéis operacionais fixos (/admin, /cozinha KDS/Receitas, /garcom).
 * Mantém um pré-cache leve no Cache Storage com as fotos otimizadas do cardápio ativo
 * e limpa automaticamente versões antigas quando um prato é editado ou excluído.
 */
export function useCacheMidiaOperacional(
  restauranteId: string | null | undefined,
  urls: Array<string | null | undefined>,
  ativo = true
): void {
  const assinatura = useMemo(() => {
    const validas = urls
      .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
      .map((u) => u.trim());
    return Array.from(new Set(validas)).sort().join("|");
  }, [urls]);

  useEffect(() => {
    if (!ativo || !restauranteId || typeof window === "undefined") return;
    const lista = assinatura ? assinatura.split("|") : [];

    const timer = window.setTimeout(() => {
      void sincronizarCacheMidiaOperacional(restauranteId, lista);
    }, 1200);

    return () => {
      window.clearTimeout(timer);
    };
  }, [ativo, restauranteId, assinatura]);
}
