/// <reference lib="esnext" />
/// <reference lib="webworker" />
// Service Worker do MAYaMenu (Serwist).
// Compilado sob demanda pela rota src/app/serwist/[path]/route.ts.

import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, RuntimeCaching, SerwistGlobalConfig } from "serwist";
import {
  CacheFirst,
  CacheableResponsePlugin,
  ExpirationPlugin,
  Serwist,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// Cache compartilhado com o pré-cache operacional (src/lib/media-cache-operacional.ts)
// para fotos leves versionadas (<= 800x800 px) do Firebase Storage e da Biblioteca Base.
// Na mesa do cliente (/r/[slug]), nada é pré-carregado; apenas o que é exibido em tela
// sob demanda (loading="lazy") entra em cache HTTP/CacheFirst.
const midiaCardapioRuntimeCaching: RuntimeCaching[] = [
  {
    matcher({ url, request }) {
      if (request.method !== "GET") return false;
      const ehStorageFirebase =
        url.hostname === "firebasestorage.googleapis.com" ||
        url.hostname === "storage.googleapis.com";
      const ehBibliotecaBase =
        url.origin === self.location.origin &&
        (url.pathname.startsWith("/images/demo/") ||
          url.pathname.startsWith("/images/biblioteca-base/"));
      return (
        ehBibliotecaBase ||
        (ehStorageFirebase &&
          (request.destination === "image" ||
            url.pathname.includes("/o/restaurantes%2F")))
      );
    },
    handler: new CacheFirst({
      cacheName: "mayamenu-op-midia-v1",
      plugins: [
        new CacheableResponsePlugin({
          statuses: [0, 200],
        }),
        new ExpirationPlugin({
          maxEntries: 180,
          maxAgeSeconds: 30 * 24 * 60 * 60, // 30 dias (URLs versionadas imutáveis)
        }),
      ],
    }),
  },
  {
    matcher({ url, request }) {
      return (
        request.method === "GET" &&
        url.origin === self.location.origin &&
        url.pathname === "/_next/image"
      );
    },
    handler: new CacheFirst({
      cacheName: "mayamenu-next-image-v1",
      plugins: [
        new CacheableResponsePlugin({
          statuses: [200],
        }),
        new ExpirationPlugin({
          maxEntries: 180,
          maxAgeSeconds: 30 * 24 * 60 * 60,
        }),
      ],
    }),
  },
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [...midiaCardapioRuntimeCaching, ...defaultCache],
  fallbacks: {
    entries: [
      {
        url: "/~offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

serwist.addEventListeners();
