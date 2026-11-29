// src/lib/media-cache-operacional.ts
// Pré-cache client-side leve em Cache Storage exclusivo para equipamentos da operação
// (/admin, /cozinha KDS/Receitas e /garcom).
//
// Regra da Circular de Imagens e Cache:
// - Operação: pré-cache leve das fotos otimizadas do cardápio ativo, removendo automaticamente
//   versões antigas quando um item é alterado ou excluído (reduz egress do Firebase Storage).
// - Cliente na mesa (/r/[slug]): NUNCA chama este sincronizador (usa loading="lazy" + cache HTTP).

export const CACHE_NAME_MIDIA_OPERACIONAL = "mayamenu-op-midia-v1";
export const PREFIXO_CACHE_MIDIA_OPERACIONAL = "mayamenu-op-midia-v1";
export const MAX_URLS_CACHE_OPERACIONAL = 120;

export function obterNomeCacheMidiaOperacional(_restauranteId?: string): string {
  return CACHE_NAME_MIDIA_OPERACIONAL;
}

/**
 * Filtra, normaliza e deduplica URLs elegíveis para o cache operacional:
 * aceita apenas fotos do Firebase Storage ou da Biblioteca Base local (/images/...).
 */
export function coletarUrlsMidiaOperacional(
  urls: Array<string | null | undefined>,
  origemBase?: string
): string[] {
  const base =
    origemBase ||
    (typeof window !== "undefined" ? window.location.origin : "https://mayamenu.com.br");
  const unicas = new Set<string>();

  for (const raw of urls) {
    if (typeof raw !== "string") continue;
    const limpa = raw.trim();
    if (!limpa) continue;

    try {
      if (limpa.startsWith("/images/")) {
        const absoluta = new URL(limpa, base).toString();
        unicas.add(absoluta);
      } else if (limpa.startsWith("https://")) {
        const parsed = new URL(limpa);
        if (
          parsed.hostname === "firebasestorage.googleapis.com" ||
          parsed.hostname === "storage.googleapis.com"
        ) {
          unicas.add(parsed.toString());
        }
      }
    } catch {
      // Ignora URL malformada
    }

    if (unicas.size >= MAX_URLS_CACHE_OPERACIONAL) break;
  }

  return Array.from(unicas);
}

export interface ResultadoSyncCacheMidia {
  suportado: boolean;
  adicionadas: number;
  mantidas: number;
  removidas: number;
}

/**
 * Sincroniza o Cache Storage do navegador com as URLs de mídia ativas do restaurante,
 * removendo versões antigas/órfãs e baixando em baixa concorrência apenas o que faltar.
 */
export async function sincronizarCacheMidiaOperacional(
  restauranteId: string,
  urlsAtivas: Array<string | null | undefined>,
  deps?: {
    cacheStorage?: CacheStorage;
    fetchFn?: typeof fetch;
    origemBase?: string;
  }
): Promise<ResultadoSyncCacheMidia> {
  const cacheStorage =
    deps?.cacheStorage ??
    (typeof window !== "undefined" && "caches" in window ? window.caches : undefined);
  const fetchFn =
    deps?.fetchFn ?? (typeof fetch === "function" ? fetch.bind(globalThis) : undefined);

  if (!restauranteId || !cacheStorage || !fetchFn) {
    return { suportado: false, adicionadas: 0, mantidas: 0, removidas: 0 };
  }

  const urlsElegiveis = coletarUrlsMidiaOperacional(urlsAtivas, deps?.origemBase);
  const conjuntoAtivo = new Set(urlsElegiveis);
  const nomeCache = obterNomeCacheMidiaOperacional(restauranteId);

  try {
    const cache = await cacheStorage.open(nomeCache);
    const chavesExistentes = await cache.keys();
    const urlsJaEmCache = new Set<string>();

    let removidas = 0;
    let mantidas = 0;

    for (const req of chavesExistentes) {
      if (!conjuntoAtivo.has(req.url)) {
        const apagou = await cache.delete(req);
        if (apagou) removidas += 1;
      } else {
        urlsJaEmCache.add(req.url);
        mantidas += 1;
      }
    }

    const faltantes = urlsElegiveis.filter((u) => !urlsJaEmCache.has(u));
    let adicionadas = 0;
    const CONCORRENCIA = 3;

    for (let i = 0; i < faltantes.length; i += CONCORRENCIA) {
      const lote = faltantes.slice(i, i + CONCORRENCIA);
      await Promise.all(
        lote.map(async (url) => {
          try {
            const mesmaOrigem =
              typeof window !== "undefined" && url.startsWith(window.location.origin);
            const res = await fetchFn(url, {
              mode: mesmaOrigem ? "same-origin" : "no-cors",
              credentials: "omit",
              cache: "force-cache",
            });
            // Respostas ok (same-origin/CORS) ou opaque (no-cors cross-origin de imagem) são cacheáveis
            if (res && (res.ok || res.type === "opaque")) {
              await cache.put(url, res);
              adicionadas += 1;
            }
          } catch {
            // Falha pontual (ex.: dispositivo temporariamente offline) não quebra a sincronização
          }
        })
      );
    }

    return { suportado: true, adicionadas, mantidas, removidas };
  } catch {
    return { suportado: false, adicionadas: 0, mantidas: 0, removidas: 0 };
  }
}

/**
 * Remove caches de mídia operacional do restaurante informado (ou de todos, se omitido).
 */
export async function limparCacheMidiaOperacional(
  restauranteId?: string
): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    if (restauranteId) {
      await window.caches.delete(obterNomeCacheMidiaOperacional(restauranteId));
      return;
    }
    const nomes = await window.caches.keys();
    await Promise.all(
      nomes
        .filter((n) => n.startsWith(PREFIXO_CACHE_MIDIA_OPERACIONAL))
        .map((n) => window.caches.delete(n))
    );
  } catch {
    // Silencioso
  }
}
