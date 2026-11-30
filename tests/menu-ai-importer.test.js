/**
 * Testes unitários do módulo Importador de Cardápio com IA (src/lib/menu-ai-importer.ts)
 * e validações de segurança da rota POST /api/admin/menu/import-ai.
 * Execução: node tests/menu-ai-importer.test.js
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const built = esbuild.buildSync({
  entryPoints: [path.join(__dirname, "..", "src", "lib", "menu-ai-importer.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  write: false,
  alias: {
    "@": path.join(__dirname, "..", "src"),
  },
});

const moduleObj = { exports: {} };
new Function("exports", "module", "require", built.outputFiles[0].text)(
  moduleObj.exports,
  moduleObj,
  require
);

const {
  AI_MENU_MAX_BYTES,
  DEFAULT_AZURE_OPENAI_DEPLOYMENT,
  validarArquivoCardapioIA,
  validarMagicBytesArquivoCardapioIA,
  validarOperationLocationAzure,
  normalizarRespostaMenuIA,
  sanitizarTextoMoedaPtBr,
  normalizarEndpointAzure,
  montarUrlDocumentIntelligence,
  montarConfigRequisicaoFoundry,
  SYSTEM_PROMPT_IMPORTADOR_CARDAPIO,
} = moduleObj.exports;

let passed = 0;
let failed = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`[PASSOU] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`[FALHOU] ${name}:`, err);
    failed += 1;
  }
}

runTest("Upload: aceita JPG, PNG, WEBP e PDF até 8 MB", () => {
  assert.deepStrictEqual(validarArquivoCardapioIA("image/jpeg", 1024), { valido: true });
  assert.deepStrictEqual(validarArquivoCardapioIA("image/png", 2048), { valido: true });
  assert.deepStrictEqual(validarArquivoCardapioIA("image/webp", 4096), { valido: true });
  assert.deepStrictEqual(
    validarArquivoCardapioIA("application/pdf", AI_MENU_MAX_BYTES),
    { valido: true }
  );
});

runTest("Upload: rejeita arquivo acima de 8 MB, vazio ou formato inválido", () => {
  const grande = validarArquivoCardapioIA("image/jpeg", AI_MENU_MAX_BYTES + 1);
  assert.strictEqual(grande.valido, false);
  assert.match(grande.erro, /8 MB/i);

  const vazio = validarArquivoCardapioIA("application/pdf", 0);
  assert.strictEqual(vazio.valido, false);

  const tipoInvalido = validarArquivoCardapioIA("text/plain", 500);
  assert.strictEqual(tipoInvalido.valido, false);
  assert.match(tipoInvalido.erro, /Formato inválido/i);
});

runTest("Normalização IA: padroniza categorias PT-BR, limpa OCR e sinaliza price===0", () => {
  const normalizado = normalizarRespostaMenuIA(
    {
      items: [
        {
          category: "pratos principais",
          name: "Fettuccine\nAlfredo",
          description: "Massa fresca\nao molho de parmesão.",
          price: 44.9,
          confidenceNote: null,
        },
        {
          category: "entradas",
          name: "Bruschetta da Casa",
          description: "Pão italiano\ntostado",
          price: 0,
          confidenceNote: null,
        },
        {
          category: "bebidas",
          name: "   ",
          description: "Item sem nome deve ser descartado",
          price: 10,
          confidenceNote: null,
        },
      ],
      warnings: ["Página 2 parcialmente sombreada"],
    },
    9
  );

  assert.strictEqual(normalizado.items.length, 2);
  assert.strictEqual(normalizado.items[0].category, "Pratos Principais");
  assert.strictEqual(normalizado.items[0].name, "Fettuccine Alfredo");
  assert.strictEqual(normalizado.items[0].description, "Massa fresca ao molho de parmesão.");
  assert.strictEqual(normalizado.items[0].price, 44.9);
  assert.strictEqual(normalizado.items[0].selected, true);
  assert.strictEqual(normalizado.items[0].confidenceNote, undefined);

  assert.strictEqual(normalizado.items[1].category, "Entradas");
  assert.strictEqual(normalizado.items[1].price, 0);
  assert.strictEqual(
    normalizado.items[1].confidenceNote,
    "Preço não identificado — revisar"
  );

  assert.deepStrictEqual(normalizado.detectedCategories, [
    "Pratos Principais",
    "Entradas",
  ]);
  assert.strictEqual(normalizado.remainingDailyQuota, 9);
  assert.strictEqual(normalizado.warnings.length, 2);
});

runTest("Prompt e Rota API: garantem regras obrigatórias, auth 401/403 e limite 400", () => {
  assert.match(SYSTEM_PROMPT_IMPORTADOR_CARDAPIO, /Nunca invente itens/i);
  assert.match(SYSTEM_PROMPT_IMPORTADOR_CARDAPIO, /Preço não identificado — revisar/);

  const routeSrc = fs.readFileSync(
    path.join(__dirname, "..", "src", "app", "api", "admin", "menu", "import-ai", "route.ts"),
    "utf8"
  );
  assert.match(routeSrc, /status:\s*401/);
  assert.match(routeSrc, /status:\s*403/);
  assert.match(routeSrc, /status:\s*400/);
  assert.match(routeSrc, /status:\s*429/);
  assert.match(routeSrc, /validarArquivoCardapioIA/);
});

runTest("Endpoint Azure: rejeita credencial invertida sem https:// e nunca vaza o segredo", () => {
  const segredoFalso = "CHAVE_SECRETA_INVERTIDA_998877665544";

  assert.throws(
    () =>
      normalizarEndpointAzure(
        segredoFalso,
        "AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT"
      ),
    (err) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /serviço de leitura de documentos/i);
      assert.strictEqual(err.message.includes(segredoFalso), false);
      return true;
    }
  );

  assert.throws(
    () => normalizarEndpointAzure("   ", "AZURE_OPENAI_ENDPOINT"),
    (err) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /serviço de IA/i);
      return true;
    }
  );
});

runTest("Endpoint Azure: normaliza barra final, /openai/v1 e /responses sem duplicar rotas", () => {
  const docUrl = montarUrlDocumentIntelligence(
    "https://di-mayamenu-prod.cognitiveservices.azure.com///"
  );
  assert.strictEqual(
    docUrl,
    "https://di-mayamenu-prod.cognitiveservices.azure.com/documentintelligence/documentModels/prebuilt-layout:analyze?api-version=2024-11-30&outputContentFormat=markdown"
  );

  const foundryV1 = montarConfigRequisicaoFoundry(
    "https://aoai-mayamenu-prod.openai.azure.com/openai/v1/"
  );
  assert.strictEqual(
    foundryV1.url,
    "https://aoai-mayamenu-prod.openai.azure.com/openai/v1/responses"
  );
  assert.strictEqual(foundryV1.usarResponsesApi, true);
  assert.strictEqual(foundryV1.url.includes("/openai/v1/openai/v1"), false);

  const foundryResponses = montarConfigRequisicaoFoundry(
    "https://aoai-mayamenu-prod.services.ai.azure.com/openai/v1/responses/"
  );
  assert.strictEqual(
    foundryResponses.url,
    "https://aoai-mayamenu-prod.services.ai.azure.com/openai/v1/responses"
  );
  assert.strictEqual(foundryResponses.usarResponsesApi, true);

  const foundryClassic = montarConfigRequisicaoFoundry(
    "https://aoai-mayamenu-prod.openai.azure.com/"
  );
  assert.strictEqual(
    foundryClassic.url,
    "https://aoai-mayamenu-prod.openai.azure.com/openai/deployments/gpt-4.1-mini/chat/completions?api-version=2024-10-21"
  );
  assert.strictEqual(foundryClassic.usarResponsesApi, false);
});

runTest("Foundry: usa gpt-4.1-mini como deployment padrão quando variável não é informada", () => {
  assert.strictEqual(DEFAULT_AZURE_OPENAI_DEPLOYMENT, "gpt-4.1-mini");
  const cfg = montarConfigRequisicaoFoundry(
    "https://aoai-mayamenu-prod.openai.azure.com/openai/v1",
    undefined
  );
  assert.strictEqual(cfg.deployment, "gpt-4.1-mini");
});

runTest("Sanitização de adicionais e moeda: converte '20.00 PO' para 'R$ 20,00' sem termos espúrios", () => {
  const avisoSanitizado = sanitizarTextoMoedaPtBr(
    "Solicitação adicional de pão cafone tem custo de 20.00 PO - preço não listado como item separado."
  );
  assert.strictEqual(avisoSanitizado.includes("PO"), false);
  assert.match(avisoSanitizado, /R\$ 20,00/);

  const normalizado = normalizarRespostaMenuIA(
    {
      items: [
        {
          category: "entradas",
          name: "Le Mini Pizze Fritte Napoletane Due",
          description: "Massa napolitana frita.\nVerificar disponibilidade.",
          price: 0,
          confidenceNote: "Verificar disponibilidade.",
        },
      ],
      warnings: [
        "Solicitação adicional de pão cafone tem custo de 20.00 PO - preço não listado como item separado.",
      ],
    },
    8
  );

  assert.strictEqual(normalizado.warnings.some((w) => w.includes("PO")), false);
  assert.strictEqual(normalizado.warnings.some((w) => w.includes("R$ 20,00")), true);

  // Disponibilidade não pode ocultar ausência de preço (price === 0)
  assert.strictEqual(normalizado.items[0].price, 0);
  assert.match(normalizado.items[0].confidenceNote, /Preço não identificado — revisar/);
  assert.match(normalizado.items[0].confidenceNote, /Verificar disponibilidade/);
  assert.match(SYSTEM_PROMPT_IMPORTADOR_CARDAPIO, /Reais \(R\$ \/ BRL\)/);
  assert.strictEqual(normalizado.items[0].canonicalCategory, "entradas");
});

runTest("Semente silenciosa: preenche canonicalCategory via IA ou fallback determinístico", () => {
  const normalizado = normalizarRespostaMenuIA(
    {
      items: [
        {
          category: "Massas Artesanais",
          canonicalCategory: "massas",
          name: "Spaghetti Carbonara",
          description: "Massa fresca com guanciale",
          price: 54.9,
          confidenceNote: null,
        },
        {
          category: "Bebidas Geladas",
          name: "Suco Natural de Laranja 400ml",
          description: "Espremido na hora",
          price: 12.0,
          confidenceNote: null,
        },
      ],
      warnings: [],
    },
    7
  );

  assert.strictEqual(normalizado.items[0].canonicalCategory, "massas");
  assert.strictEqual(normalizado.items[1].canonicalCategory, "bebidas_nao_alcoolicas");
});

runTest("P1-18 SSRF: validarOperationLocationAzure exige HTTPS e mesma origem do endpoint configurado", () => {
  const analyzeUrl =
    "https://di-mayamenu-prod.cognitiveservices.azure.com/documentintelligence/documentModels/prebuilt-layout:analyze?api-version=2024-11-30";

  const ok = validarOperationLocationAzure(
    "https://di-mayamenu-prod.cognitiveservices.azure.com/documentintelligence/documentModels/prebuilt-layout/analyzeResults/abc123",
    analyzeUrl
  );
  assert.match(ok, /^https:\/\/di-mayamenu-prod\.cognitiveservices\.azure\.com\//);

  // Origem diferente (tentativa de redirecionar chave Ocp-Apim-Subscription-Key para atacante)
  assert.throws(
    () =>
      validarOperationLocationAzure(
        "https://attacker.example.com/steal-key",
        analyzeUrl
      ),
    /rejeitada por segurança/i
  );

  // HTTP sem TLS
  assert.throws(
    () =>
      validarOperationLocationAzure(
        "http://di-mayamenu-prod.cognitiveservices.azure.com/analyzeResults/abc123",
        analyzeUrl
      ),
    /rejeitada por segurança/i
  );
});

runTest("P1-18 Magic Bytes & Rota: valida assinatura real de JPG/PNG/WEBP/PDF e bloqueia arquivos falsificados", () => {
  assert.deepStrictEqual(
    validarMagicBytesArquivoCardapioIA(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"),
    { valido: true }
  );
  assert.deepStrictEqual(
    validarMagicBytesArquivoCardapioIA(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      "image/png"
    ),
    { valido: true }
  );
  assert.deepStrictEqual(
    validarMagicBytesArquivoCardapioIA(
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
      "image/webp"
    ),
    { valido: true }
  );
  assert.deepStrictEqual(
    validarMagicBytesArquivoCardapioIA(
      new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]),
      "application/pdf"
    ),
    { valido: true }
  );

  // HTML/texto disfarçado com MIME image/jpeg ou application/pdf é rejeitado
  const fakeJpg = validarMagicBytesArquivoCardapioIA(
    Buffer.from("<html><script>alert(1)</script></html>"),
    "image/jpeg"
  );
  assert.strictEqual(fakeJpg.valido, false);

  const fakePdf = validarMagicBytesArquivoCardapioIA(
    Buffer.from("not a real pdf document"),
    "application/pdf"
  );
  assert.strictEqual(fakePdf.valido, false);

  const routeSrc = fs.readFileSync(
    path.join(__dirname, "..", "src", "app", "api", "admin", "menu", "import-ai", "route.ts"),
    "utf8"
  );
  assert.match(routeSrc, /validarMagicBytesArquivoCardapioIA/);
  assert.match(routeSrc, /permissao\.suspenso/);
  assert.match(routeSrc, /permissao\.moduloDesabilitado/);
  assert.match(routeSrc, /ErroImportacaoMenuIA/);
});

console.log("\n=================================================");
console.log(`Relatório Importador IA: ${passed} Passaram | ${failed} Falharam`);
console.log("=================================================");

if (failed > 0) {
  process.exit(1);
}
