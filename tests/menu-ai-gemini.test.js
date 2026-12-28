const assert = require("node:assert/strict");
const path = require("node:path");
const esbuild = require("esbuild");

const saida = esbuild.buildSync({
  entryPoints: [path.join(__dirname, "../src/lib/menu-ai-gemini.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  write: false,
  alias: { "@": path.join(__dirname, "../src") },
});
const modulo = { exports: {} };
new Function("module", "exports", "require", saida.outputFiles[0].text)(modulo, modulo.exports, require);
const { estruturarCardapioComGemini } = modulo.exports;

const arquivo = new TextEncoder().encode("%PDF-teste").buffer;
const responder = (corpo, status = 200) => async () => new Response(JSON.stringify(corpo), { status });
const comTexto = (texto, finishReason = "STOP") =>
  responder({ candidates: [{ finishReason, content: { parts: [{ text: texto }] } }] });
const ler = (fetchFn) => estruturarCardapioComGemini(arquivo, "application/pdf", 9, fetchFn);

(async () => {
  console.info = console.error = () => {};
  delete process.env.GEMINI_API_KEY;
  await assert.rejects(ler(comTexto("{}")), { statusHttp: 503 });

  process.env.GEMINI_API_KEY = "chave-de-teste";
  let enviado;
  const itens = JSON.stringify({
    items: [{ category: "bebidas", canonicalCategory: "x", name: "Suco", description: "", price: 8, confidenceNote: null }],
    warnings: [],
  });
  const ok = await ler(async (url, opts) => {
    enviado = { url, opts };
    return comTexto(itens)();
  });
  assert.equal(ok.items[0].price, 8);
  assert.equal(ok.remainingDailyQuota, 9);
  assert.ok(!enviado.url.includes("chave-de-teste"));
  assert.equal(JSON.parse(enviado.opts.body).contents[0].parts[0].inlineData.mimeType, "application/pdf");

  await assert.rejects(ler(responder({}, 500)), { statusHttp: 502 });
  await assert.rejects(ler(comTexto("{", "MAX_TOKENS")), { statusHttp: 422 });
  await assert.rejects(ler(comTexto("não é json")), { statusHttp: 422 });
  await assert.rejects(ler(comTexto('{"items":[],"warnings":[]}')), { statusHttp: 422 });
  process.stdout.write("menu-ai-gemini: ok\n");
})().catch((e) => {
  process.stderr.write(String(e.stack || e) + "\n");
  process.exit(1);
});
