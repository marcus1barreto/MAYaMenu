/**
 * Testes unitários da Sprint 3.1:
 * - Taxonomia canônica, UF/município e TenantModulos (src/lib/taxonomia-canonica.ts)
 * - Política de imagens leves, Biblioteca Base e cache operacional (media-cache-operacional.ts, maya-media-library.ts)
 * - Help Contextual ancorado em docs/help/*.md (src/modules/help/help-knowledge.ts, help-ai-service.ts)
 * - Azure Communication Services Email REST API HMAC-SHA256 (src/modules/help/acs-email-service.ts)
 * - Regra de ouro de desacoplamento arquitetural
 *
 * Execução: node tests/sprint-3-1-help-midia-taxonomia.test.js
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");

function carregarModuloTs(relPath) {
  const built = esbuild.buildSync({
    entryPoints: [path.join(ROOT, relPath)],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    write: false,
    external: ["firebase/*", "firebase-admin/*"],
    alias: {
      "@": path.join(ROOT, "src"),
    },
  });
  const mod = { exports: {} };
  new Function("exports", "module", "require", built.outputFiles[0].text)(
    mod.exports,
    mod,
    require
  );
  return mod.exports;
}

const taxonomia = carregarModuloTs("src/lib/taxonomia-canonica.ts");
const mediaCache = carregarModuloTs("src/lib/media-cache-operacional.ts");
const biblioteca = carregarModuloTs("src/lib/maya-media-library.ts");
const helpKnowledge = carregarModuloTs("src/modules/help/help-knowledge.ts");
const helpAi = carregarModuloTs("src/modules/help/help-ai-service.ts");
const helpSuggestions = carregarModuloTs("src/modules/help/help-suggestions.ts");
const acsEmail = carregarModuloTs("src/modules/help/acs-email-service.ts");
const apiServerUtils = carregarModuloTs("src/lib/api-server-utils.ts");

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    console.log(`[PASSOU] ${name}`);
    passed++;
  } catch (err) {
    console.error(`[FALHOU] ${name}`);
    console.error(err);
    failed++;
  }
}

async function main() {
  await runTest("Taxonomia e localização: normaliza UF, município, categoriaCanonica e TenantModulos", () => {
    assert.strictEqual(taxonomia.normalizarUf(" sp "), "SP");
    assert.strictEqual(taxonomia.normalizarUf("XX"), undefined);
    assert.strictEqual(
      taxonomia.normalizarMunicipio("  são   josé   dos campos "),
      "São José dos Campos"
    );

    assert.strictEqual(
      taxonomia.inferirCategoriaCanonica("Massas Italianas", "Fettuccine Alfredo"),
      "massas"
    );
    assert.strictEqual(
      taxonomia.inferirCategoriaCanonica("Drinks", "Caipirinha de Limão"),
      "bebidas_alcoolicas"
    );
    assert.strictEqual(
      taxonomia.inferirCategoriaCanonica("Refrigerantes", "Coca-Cola Lata"),
      "bebidas_nao_alcoolicas"
    );
    assert.strictEqual(
      taxonomia.inferirCategoriaCanonica("Sobremesas", "Petit Gateau"),
      "sobremesas"
    );

    const modulosPadrao = taxonomia.resolverTenantModulos(undefined);
    assert.strictEqual(modulosPadrao.cardapioDigital, true);
    assert.strictEqual(modulosPadrao.pedidosMesaKds, true);
    assert.strictEqual(modulosPadrao.importadorIa, true);
    assert.strictEqual(modulosPadrao.helpContextualIa, true);
    assert.strictEqual(modulosPadrao.laboratorioChef, false);
    assert.strictEqual(modulosPadrao.nutricaoAlergenicos, false);
    assert.strictEqual(modulosPadrao.controleEstoque, false);
    assert.strictEqual(modulosPadrao.compartilharTelemetriaAnonima, false);
  });

  await runTest("Circular de Imagens: Biblioteca Base MAYaMenu tem apenas ativos locais <= 800x800 px e <= 145 KB", async () => {
    assert.ok(biblioteca.MAYA_MEDIA_LIBRARY.length >= 4);
    for (const foto of biblioteca.MAYA_MEDIA_LIBRARY) {
      assert.ok(
        foto.url.startsWith("/images/"),
        `URL da Biblioteca Base deve ser local: ${foto.url}`
      );
      const caminhoDisco = path.join(ROOT, "public", foto.url.replace(/^\//, ""));
      assert.ok(fs.existsSync(caminhoDisco), `Arquivo ausente: ${caminhoDisco}`);
      const buf = fs.readFileSync(caminhoDisco);
      assert.ok(
        buf.length <= 145 * 1024,
        `${foto.url} excede 145 KB (${Math.round(buf.length / 1024)} KB)`
      );
      const meta = await sharp(buf).metadata();
      assert.ok(
        meta.width <= 800 && meta.height <= 800,
        `${foto.url} excede 800x800 (${meta.width}x${meta.height})`
      );
    }

    const sugestaoPizza = biblioteca.sugerirFotoBibliotecaBase("Pizzas", "Calabresa");
    assert.strictEqual(sugestaoPizza?.id, "maya-pizza-napolitana");
  });

  await runTest("Cache operacional: sincroniza fotos ativas, veta links externos e remove versões obsoletas", async () => {
    const urlsFiltradas = mediaCache.coletarUrlsMidiaOperacional(
      [
        "/images/demo/pizza.webp",
        "https://firebasestorage.googleapis.com/v0/b/mayaranas-8ad9f.firebasestorage.app/o/item-v2.webp?alt=media",
        "https://images.unsplash.com/photo-externo-vetado.jpg",
        "",
        null,
      ],
      "https://mayamenu.com.br"
    );
    assert.strictEqual(urlsFiltradas.length, 2);
    assert.strictEqual(
      urlsFiltradas.some((u) => u.includes("unsplash")),
      false
    );

    const store = new Map([
      [
        "https://firebasestorage.googleapis.com/v0/b/mayaranas-8ad9f.firebasestorage.app/o/item-v1-antiga.webp?alt=media",
        { ok: true },
      ],
      ["https://mayamenu.com.br/images/demo/pizza.webp", { ok: true }],
    ]);

    const fakeCache = {
      async keys() {
        return Array.from(store.keys()).map((url) => ({ url }));
      },
      async delete(req) {
        return store.delete(req.url);
      },
      async put(url, res) {
        store.set(url, res);
      },
    };
    const fakeCacheStorage = {
      async open() {
        return fakeCache;
      },
    };
    const fetched = [];
    const fakeFetch = async (url) => {
      fetched.push(url);
      return { ok: true, type: "opaque" };
    };

    const res = await mediaCache.sincronizarCacheMidiaOperacional(
      "rest-123",
      [
        "/images/demo/pizza.webp",
        "https://firebasestorage.googleapis.com/v0/b/mayaranas-8ad9f.firebasestorage.app/o/item-v2.webp?alt=media",
      ],
      {
        cacheStorage: fakeCacheStorage,
        fetchFn: fakeFetch,
        origemBase: "https://mayamenu.com.br",
      }
    );

    assert.strictEqual(res.suportado, true);
    assert.strictEqual(res.removidas, 1);
    assert.strictEqual(res.mantidas, 1);
    assert.strictEqual(res.adicionadas, 1);
    assert.strictEqual(fetched.length, 1);
    assert.strictEqual(
      store.has(
        "https://firebasestorage.googleapis.com/v0/b/mayaranas-8ad9f.firebasestorage.app/o/item-v1-antiga.webp?alt=media"
      ),
      false
    );
  });

  await runTest("Base docs/help/*.md: carrega artigos versionados e ranqueia por rota + consulta", () => {
    const artigos = helpKnowledge.carregarBaseConhecimentoHelp(
      path.join(ROOT, "docs", "help")
    );
    assert.ok(artigos.length >= 6, `Esperado >= 6 artigos, encontrado ${artigos.length}`);

    const topGerencial = helpKnowledge.selecionarArtigosRelevantes({
      pergunta: "Como importar meu cardápio em PDF com IA e revisar preço pendente?",
      rotaAtual: "/admin/gerencial",
      artigos,
    });
    assert.strictEqual(topGerencial[0].id, "cardapio-e-importador-ia");

    const topImpressora = helpKnowledge.selecionarArtigosRelevantes({
      pergunta: "Minha impressora térmica 80mm USB não está pareando no KDS",
      rotaAtual: "/cozinha",
      artigos,
    });
    assert.strictEqual(topImpressora[0].id, "impressora-termica-e-offline");

    const sugestoesGerencial = helpSuggestions.obterSugestoesContextuais("/admin/gerencial");
    assert.ok(sugestoesGerencial.some((s) => /IA/i.test(s.pergunta)));
  });

  await runTest("Help IA: fallback local funciona sem Azure e resposta Foundry normaliza JSON corretamente", async () => {
    const prevKey = process.env.AZURE_OPENAI_API_KEY;
    const prevEndpoint = process.env.AZURE_OPENAI_ENDPOINT;
    delete process.env.AZURE_OPENAI_API_KEY;
    delete process.env.AZURE_OPENAI_ENDPOINT;

    try {
      const respFallback = await helpAi.responderHelpContextual({
        pergunta: "Como ativar um voucher de patrocínio?",
        rotaAtual: "/admin/setup",
      });
      assert.strictEqual(respFallback.usouFallbackLocal, true);
      assert.ok(respFallback.fontes.length >= 1);
      assert.ok(respFallback.resposta.length > 20);
    } finally {
      if (prevKey !== undefined) process.env.AZURE_OPENAI_API_KEY = prevKey;
      if (prevEndpoint !== undefined) process.env.AZURE_OPENAI_ENDPOINT = prevEndpoint;
    }

    // Simulação de resposta do Microsoft Foundry (Responses API)
    process.env.AZURE_OPENAI_API_KEY = "chave-teste-mock";
    process.env.AZURE_OPENAI_ENDPOINT = "https://aoai-mayamenu-prod.openai.azure.com/openai/v1";
    try {
      const respIa = await helpAi.responderHelpContextual({
        pergunta: "Preciso falar com especialista sobre condições para 4 lojas",
        rotaAtual: "/precos",
        fetchFn: async () => ({
          ok: true,
          async json() {
            return {
              output_text: JSON.stringify({
                resposta: "Para múltiplas unidades, recomendamos abrir um ticket comercial.",
                passosSugeridos: ["Clique em Falar com Especialista abaixo"],
                precisaEspecialista: true,
                categoriaSugerida: "comercial_pro",
                resumoParaTicket: "Proposta comercial para rede com 4 unidades",
              }),
            };
          },
        }),
      });
      assert.strictEqual(respIa.precisaEspecialista, true);
      assert.strictEqual(respIa.categoriaSugerida, "comercial_pro");
      assert.strictEqual(respIa.passosSugeridos.length, 1);
      assert.strictEqual(respIa.usouFallbackLocal, undefined);
    } finally {
      if (prevKey !== undefined) process.env.AZURE_OPENAI_API_KEY = prevKey;
      else delete process.env.AZURE_OPENAI_API_KEY;
      if (prevEndpoint !== undefined) process.env.AZURE_OPENAI_ENDPOINT = prevEndpoint;
      else delete process.env.AZURE_OPENAI_ENDPOINT;
    }
  });

  await runTest("Azure Communication Services Email: connection string, assinatura HMAC-SHA256 e envio mockado", async () => {
    const conn =
      "endpoint=https://acs-mayamenu-prod.communication.azure.com/;accesskey=dGVzdGUtY2hhdmUtYmFzZTY0LWFjcy0zMmJ5dGVz";
    const parsed = acsEmail.parsearAcsConnectionString(conn);
    assert.strictEqual(parsed.endpoint, "https://acs-mayamenu-prod.communication.azure.com");
    assert.strictEqual(parsed.accessKey, "dGVzdGUtY2hhdmUtYmFzZTY0LWFjcy0zMmJ5dGVz");

    const cfg = acsEmail.obterConfigAcsEmail({
      AZURE_COMMUNICATION_CONNECTION_STRING: conn,
      AZURE_COMMUNICATION_SENDER_ADDRESS: "DoNotReply@mayamenu.com.br",
    });
    assert.ok(cfg);
    assert.strictEqual(cfg.senderAddress, "DoNotReply@mayamenu.com.br");

    const headers = acsEmail.assinarRequisicaoAcs({
      method: "POST",
      url: "https://acs-mayamenu-prod.communication.azure.com/emails:send?api-version=2023-03-31",
      body: '{"test":true}',
      accessKeyBase64: parsed.accessKey,
      dateUtc: "Sun, 29 Nov 2026 13:00:00 GMT",
    });
    assert.strictEqual(headers["x-ms-date"], "Sun, 29 Nov 2026 13:00:00 GMT");
    assert.ok(headers["x-ms-content-sha256"].length > 20);
    assert.match(
      headers.Authorization,
      /^HMAC-SHA256 SignedHeaders=x-ms-date;host;x-ms-content-sha256&Signature=[A-Za-z0-9+/=]+$/
    );

    assert.strictEqual(
      acsEmail.resolverDestinatarioTicket("comercial_pro", {}).address,
      "comercial@mayamenu.com.br"
    );
    assert.strictEqual(
      acsEmail.resolverDestinatarioTicket("suporte_tecnico", {}).address,
      "suporte@mayamenu.com.br"
    );

    // Sem configuração: fail-soft pendente_configuracao
    const semConfig = await acsEmail.enviarEmailViaAcs(
      {
        para: [{ address: "suporte@mayamenu.com.br" }],
        assunto: "Teste",
        textoSimples: "Corpo",
        html: "<p>Corpo</p>",
      },
      { config: null }
    );
    assert.strictEqual(semConfig.status, "pendente_configuracao");

    // Com configuração + resposta 202 Accepted mockada
    let capturedAuth = "";
    let capturedBody = null;
    const comConfig = await acsEmail.dispararEmailsTicketSuporte(
      {
        chamadoId: "sup-abc-123",
        nome: "João Silva",
        email: "joao@bistro.com.br",
        assunto: "comercial_pro",
        mensagem: "Quero proposta para 3 unidades.",
        entidadeId: "rest-1",
        entidadeNome: "Bistrô Central",
        rotaAtual: "/precos",
        resumoIa: "Solicitação de proposta para 3 lojas",
      },
      {
        config: cfg,
        fetchFn: async (_url, opts) => {
          if (!capturedAuth) {
            capturedAuth = opts.headers.Authorization;
            capturedBody = JSON.parse(opts.body);
          }
          return {
            ok: true,
            status: 202,
            headers: { get: () => "https://acs/op/1" },
            async json() {
              return { id: "op-acs-999" };
            },
          };
        },
      }
    );

    assert.strictEqual(comConfig.status, "enviado");
    assert.strictEqual(comConfig.operationId, "op-acs-999");
    assert.match(capturedAuth, /^HMAC-SHA256 SignedHeaders=/);
    assert.strictEqual(capturedBody.recipients.to[0].address, "comercial@mayamenu.com.br");
    assert.strictEqual(capturedBody.replyTo[0].address, "joao@bistro.com.br");

    // Trava de anti-email-bombing: enviarConfirmacaoSolicitante=false envia apenas 1 e-mail (para equipe)
    let chamadasFetch = 0;
    const semConfirmacao = await acsEmail.dispararEmailsTicketSuporte(
      {
        chamadoId: "sup-abc-124",
        nome: "Visitante\r\nInjetado",
        email: "vitima@terceiro.com",
        assunto: "suporte_tecnico",
        mensagem: "Teste com trava de confirmação.",
        rotaAtual: "/precos",
      },
      {
        config: cfg,
        enviarConfirmacaoSolicitante: false,
        fetchFn: async (_url, opts) => {
          chamadasFetch += 1;
          const b = JSON.parse(opts.body);
          assert.strictEqual(b.content.subject.includes("\r"), false);
          assert.strictEqual(b.content.subject.includes("\n"), false);
          return {
            ok: true,
            status: 202,
            headers: { get: () => "https://acs/op/2" },
            async json() {
              return { id: "op-acs-1000" };
            },
          };
        },
      }
    );
    assert.strictEqual(semConfirmacao.status, "enviado");
    assert.strictEqual(chamadasFetch, 1);
  });

  await runTest("Onda 1 (P0-04): extração confiável de IP ignora spoofing à esquerda, x-real-ip e proxy privado, e rateMemoria é limitada", () => {
    const reqSpoof = new Request("https://mayamenu.com.br/api/help/ask", {
      headers: {
        "x-forwarded-for": "1.2.3.4, 200.150.10.25, 10.128.0.4",
        "x-real-ip": "9.9.9.9",
      },
    });
    assert.strictEqual(
      apiServerUtils.extrairIpClienteConfiavel(reqSpoof),
      "200.150.10.25"
    );

    const reqSemXff = new Request("https://mayamenu.com.br/api/help/ask", {
      headers: { "x-real-ip": "9.9.9.9" },
    });
    assert.strictEqual(
      apiServerUtils.extrairIpClienteConfiavel(reqSemXff),
      "unknown_ip"
    );

    const store = new Map();
    const agora = 1_700_000_000_000;
    for (let i = 0; i < 15; i += 1) {
      apiServerUtils.verificarRateLimitMemoriaLimitada(
        store,
        `ip_${i}`,
        60_000,
        2,
        agora,
        10
      );
    }
    assert.ok(store.size <= 10, `Esperado store.size <= 10, obtido ${store.size}`);
    assert.strictEqual(
      apiServerUtils.verificarRateLimitMemoriaLimitada(store, "ip_fixo", 60_000, 2, agora, 10),
      true
    );
    assert.strictEqual(
      apiServerUtils.verificarRateLimitMemoriaLimitada(store, "ip_fixo", 60_000, 2, agora, 10),
      true
    );
    assert.strictEqual(
      apiServerUtils.verificarRateLimitMemoriaLimitada(store, "ip_fixo", 60_000, 2, agora, 10),
      false
    );
  });

  await runTest("Onda 3 (P3-01, P3-10): formatarMoedaBRL, sanitizarCelulaCSV (anti-fórmula) e text-utils", () => {
    const formatadores = carregarModuloTs("src/lib/formatadores.ts");
    const textUtils = carregarModuloTs("src/lib/text-utils.ts");

    assert.match(formatadores.formatarMoedaBRL(49.9), /49,90/);
    assert.match(formatadores.formatarMoedaBRL(NaN), /0,00/);

    // Neutraliza injeção de fórmulas em planilhas (=, +, -, @, tab, CR) e escapa aspas duplas
    assert.strictEqual(formatadores.sanitizarCelulaCSV("=CMD|' /C calc'!A0"), `"'=CMD|' /C calc'!A0"`);
    assert.strictEqual(formatadores.sanitizarCelulaCSV("+1+1"), `"'+1+1"`);
    assert.strictEqual(formatadores.sanitizarCelulaCSV("@SUM(A1)"), `"'@SUM(A1)"`);
    assert.strictEqual(formatadores.sanitizarCelulaCSV('Bistrô "Ouro"'), '"Bistrô ""Ouro"""');

    assert.strictEqual(textUtils.normalizarTextoSemAcentos("Açaí & Café"), "Acai & Cafe");
    assert.strictEqual(textUtils.slugifyTexto("Bistrô São João! 2026"), "bistro-sao-joao-2026");
  });

  await runTest("Fase UX-1 (UX-P0-05, UX-P0-18): resolverContrasteCorPrimaria garante WCAG AA >= 4.5:1 e feedback-ui opera sem window.alert", async () => {
    const corContraste = carregarModuloTs("src/lib/cor-contraste.ts");
    const feedbackUi = carregarModuloTs("src/lib/feedback-ui.ts");

    const amostras = [
      "#E11D48",
      "#EA1D2C",
      "#06B6D4",
      "#F97316",
      "#D97706",
      "#059669",
      "#C26D2B",
      "#FFFF00",
      "#FFFFFF",
      "#000000",
      "#888888",
      "cor-invalida",
      "",
    ];

    for (const hex of amostras) {
      const res = corContraste.resolverContrasteCorPrimaria(hex);
      assert.ok(
        res.contrast >= 4.5,
        `Contraste abaixo de 4.5:1 para "${hex}": ${JSON.stringify(res)}`
      );
      assert.ok(res.text === "#FFFFFF" || res.text === "#111827");
    }

    // Cores claras devem escolher texto escuro; vermelho oficial mantém texto branco
    assert.strictEqual(corContraste.resolverContrasteCorPrimaria("#FFFF00").text, "#111827");
    assert.strictEqual(corContraste.resolverContrasteCorPrimaria("#E11D48").text, "#FFFFFF");

    // Barramento de toast e confirmação sem window.alert/confirm
    const recebidos = [];
    const unsubToast = feedbackUi.assinarToasts((t) => recebidos.push(t));
    feedbackUi.notificarToast("Pedido atualizado", "sucesso");
    unsubToast();
    assert.strictEqual(recebidos.length, 1);
    assert.strictEqual(recebidos[0].mensagem, "Pedido atualizado");
    assert.strictEqual(recebidos[0].tipo, "sucesso");

    const unsubConfirm = feedbackUi.assinarConfirmacoes((pedido) => {
      assert.strictEqual(pedido.titulo, "Excluir item");
      pedido.resolver(true);
    });
    const confirmado = await feedbackUi.confirmarAcao({
      titulo: "Excluir item",
      descricao: "Confirma?",
      destrutivo: true,
    });
    unsubConfirm();
    assert.strictEqual(confirmado, true);
  });

  await runTest("Regra de ouro de desacoplamento: módulos Help e Taxonomia não importam Mesa, Garçom ou Comanda", () => {
    const arquivos = [
      "src/lib/taxonomia-canonica.ts",
      "src/modules/help/help-suggestions.ts",
      "src/modules/help/help-knowledge.ts",
      "src/modules/help/help-ai-service.ts",
      "src/modules/help/acs-email-service.ts",
    ];
    for (const rel of arquivos) {
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      const linhasImport = src
        .split(/\r?\n/)
        .filter((l) => /^\s*import\b/.test(l))
        .join("\n");
      assert.strictEqual(
        /\b(Mesa|Garcom|Comanda|garcom-view|mesas-service)\b/i.test(linhasImport),
        false,
        `Import acoplado detectado em ${rel}: ${linhasImport}`
      );
    }
  });

  await runTest("Fase UX-3: formatarMetodoPagamento, traduzirErroUsuario e sugestões de /parceiros em pt-BR", () => {
    const formatadores = carregarModuloTs("src/lib/formatadores.ts");
    assert.strictEqual(formatadores.formatarMetodoPagamento("pix"), "Pix");
    assert.strictEqual(formatadores.formatarMetodoPagamento("cartao_garcom"), "Cartão (no salão)");
    assert.strictEqual(formatadores.formatarMetodoPagamento("DINHEIRO_GARCOM"), "Dinheiro (no salão)");
    assert.strictEqual(formatadores.formatarMetodoPagamento(undefined), "Confirmado");
    assert.strictEqual(formatadores.formatarMetodoPagamento("desconhecido_xyz"), "Confirmado");

    const fallback = "Não foi possível concluir agora.";
    assert.strictEqual(formatadores.traduzirErroUsuario(new Error("internal"), fallback), fallback);
    assert.strictEqual(
      formatadores.traduzirErroUsuario(new Error("Missing or insufficient permissions."), fallback),
      fallback
    );
    assert.strictEqual(
      formatadores.traduzirErroUsuario(new Error("Mesa já está encerrada. (functions/failed-precondition)"), fallback),
      "Mesa já está encerrada."
    );
    assert.strictEqual(formatadores.traduzirErroUsuario(null, fallback), fallback);

    const sugestoesParceiros = helpSuggestions.obterSugestoesContextuais("/parceiros");
    assert.ok(Array.isArray(sugestoesParceiros) && sugestoesParceiros.length > 0);
  });

  console.log("\n=================================================");
  console.log(`Relatório Sprint 3.1: ${passed} Passaram | ${failed} Falharam`);
  console.log("=================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

main();
