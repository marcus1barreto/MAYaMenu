import { spawnSync } from "node:child_process";
import { createSerwistRoute } from "@serwist/turbopack";

// Revisão determinística usada para versionar as páginas pré-cacheadas.
const revision =
  process.env.COMMIT_SHA?.trim() ||
  process.env.K_REVISION?.trim() ||
  spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout?.trim() ||
  "mayamenu-v1";

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  additionalPrecacheEntries: [{ url: "/~offline", revision }],
  swSrc: "src/app/sw.ts",
  useNativeEsbuild: true,
  esbuildOptions: {
    sourcemap: process.env.NODE_ENV !== "production",
  },
});
