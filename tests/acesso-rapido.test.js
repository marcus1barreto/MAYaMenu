const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function carregarModuloTs(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: fullPath,
  });

  const mod = { exports: {} };
  const localRequire = (spec) => {
    if (spec.startsWith("@/")) {
      const targetRel = path.join("src", spec.slice(2));
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (fs.existsSync(path.join(ROOT, targetRel + ext))) {
          return carregarModuloTs(targetRel + ext);
        }
      }
    }
    if (spec.startsWith("./") || spec.startsWith("../")) {
      const baseDir = path.dirname(relPath);
      const resolved = path.normalize(path.join(baseDir, spec));
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (fs.existsSync(path.join(ROOT, resolved + ext))) {
          return carregarModuloTs(resolved + ext);
        }
      }
    }
    return require(spec);
  };

  const fn = new Function("exports", "require", "module", "__filename", "__dirname", outputText);
  fn(mod.exports, localRequire, mod, fullPath, path.dirname(fullPath));
  return mod.exports;
}

async function run() {
  const acesso = carregarModuloTs("src/lib/acesso-rapido.ts");
  const cartaoImagem = carregarModuloTs("src/lib/cartao-imagem.ts");
  let passed = 0;
  let failed = 0;

  async function runTest(nome, fn) {
    try {
      await fn();
      console.log(`[PASSOU] ${nome}`);
      passed += 1;
    } catch (err) {
      console.error(`[FALHOU] ${nome}:`, err);
      failed += 1;
    }
  }

  await runTest("Código exclusivo: geração, normalização, validação e hash SHA-256", async () => {
    const cod = acesso.gerarCodigoExclusivoAcesso();
    assert.ok(acesso.validarFormatoCodigoAcesso(cod), `Formato inválido: ${cod}`);
    assert.strictEqual(acesso.normalizarCodigoAcesso("  maya7k3p9x2m "), "MAYA-7K3P-9X2M");
    assert.strictEqual(acesso.normalizarCodigoAcesso("MAYA 7k3p 9x2m"), "MAYA-7K3P-9X2M");
    assert.strictEqual(acesso.validarFormatoCodigoAcesso("INVALIDO"), false);
    assert.strictEqual(acesso.validarFormatoCodigoAcesso("MAYA-0000-1111"), false);
    const h1 = acesso.gerarHashCodigoAcesso("maya-7k3p-9x2m");
    const h2 = acesso.gerarHashCodigoAcesso("MAYA7K3P9X2M");
    assert.strictEqual(h1, h2);
    assert.strictEqual(h1.length, 64);
  });

  await runTest("Identidade, máscara de e-mail e slugify do estabelecimento", async () => {
    const id = acesso.gerarIdentidadeEstabelecimento();
    assert.match(id, /^MY-\d{8}$/);
    assert.strictEqual(acesso.mascararEmail("marcus@mayamenu.com.br"), "ma***@mayamenu.com.br");
    assert.strictEqual(acesso.slugifyEstabelecimento("Cantina São João!"), "cantina-sao-joao");
  });

  await runTest("E-mail do Cartão de Acesso: sanitiza HTML/XSS e inclui link /acesso?codigo=", async () => {
    const email = acesso.montarConteudoEmailCartaoAcesso({
      nomeEstabelecimento: "Bistrô <script>alert(1)</script>",
      emailDestino: "cliente@exemplo.com",
      identidadeEstabelecimento: "MY-12345678",
      codigoExclusivo: "maya-7k3p-9x2m",
      dataEmissaoFormatada: "03/12/2026",
      urlBase: "https://mayamenu.com.br",
    });

    assert.ok(!email.html.includes("<script>"), "HTML não pode conter script sem escape");
    assert.ok(email.html.includes("MAYA-7K3P-9X2M"));
    assert.ok(email.html.includes("MY-12345678"));
    assert.strictEqual(
      email.urlAcessoDireto,
      "https://mayamenu.com.br/acesso?codigo=MAYA-7K3P-9X2M"
    );
  });

  await runTest("Envio ACS do cartão: pendente_configuracao sem credenciais e envio mockado com sucesso", async () => {
    const semConfig = await acesso.enviarEmailCartaoAcesso(
      {
        nomeEstabelecimento: "Cantina Teste",
        emailDestino: "cliente@exemplo.com",
        identidadeEstabelecimento: "MY-12345678",
        codigoExclusivo: "MAYA-7K3P-9X2M",
        dataEmissaoFormatada: "03/12/2026",
      },
      { config: null }
    );
    assert.strictEqual(semConfig.status, "pendente_configuracao");

    let chamadoUrl = "";
    const comConfig = await acesso.enviarEmailCartaoAcesso(
      {
        nomeEstabelecimento: "Cantina Teste",
        emailDestino: "cliente@exemplo.com",
        identidadeEstabelecimento: "MY-12345678",
        codigoExclusivo: "MAYA-7K3P-9X2M",
        dataEmissaoFormatada: "03/12/2026",
      },
      {
        config: {
          endpoint: "https://acs-teste.communication.azure.com",
          accessKey: Buffer.from("chave-secreta-teste-32-bytes-ok!").toString("base64"),
          senderAddress: "DoNotReply@mayamenu.com.br",
        },
        fetchFn: async (url) => {
          chamadoUrl = String(url);
          return {
            ok: true,
            status: 202,
            headers: { get: () => "op-123" },
            json: async () => ({ id: "op-123" }),
          };
        },
      }
    );
    assert.strictEqual(comConfig.status, "enviado");
    assert.strictEqual(comConfig.operationId, "op-123");
    assert.ok(chamadoUrl.includes("/emails:send?api-version="));
  });

  await runTest("Cartão personalizado PNG: quebra de nome longo, SVG seguro, PNG 900x1200 e 1800x2400 + anexo ACS", async () => {
    const linhas = cartaoImagem.quebrarTextoEmLinhas(
      "Restaurante e Pizzaria Artesanal da Família Brasileira Tradicional",
      21,
      2
    );
    assert.strictEqual(linhas.length, 2);
    assert.ok(linhas[1].endsWith("…"));

    const svg = await cartaoImagem.gerarSvgCartaoPersonalizado({
      nomeEstabelecimento: "Cantina <script>alert(1)</script> da Praça",
      identidadeEstabelecimento: "MY-00001284",
      codigoExclusivo: "MAYA-7K3P-9X2M",
      urlAcesso: "https://mayamenu.com.br/acesso?codigo=MAYA-7K3P-9X2M",
      dataEmissaoFormatada: "03/12/2026",
    });
    assert.ok(!svg.includes("<script>"));
    assert.ok(svg.includes("MY-00001284"));
    assert.ok(svg.includes("MAYA-7K3P-9X2M"));

    const pngPadrao = await cartaoImagem.gerarPngCartaoPersonalizado({
      nomeEstabelecimento: "Cantina da Praça",
      identidadeEstabelecimento: "MY-00001284",
      codigoExclusivo: "MAYA-7K3P-9X2M",
      urlAcesso: "https://mayamenu.com.br/acesso?codigo=MAYA-7K3P-9X2M",
      dataEmissaoFormatada: "03/12/2026",
    });
    assert.strictEqual(pngPadrao.width, 900);
    assert.strictEqual(pngPadrao.height, 1200);
    assert.strictEqual(pngPadrao.buffer.slice(0, 4).toString("hex"), "89504e47");

    const pngImpressao = await cartaoImagem.gerarPngCartaoPersonalizado({
      nomeEstabelecimento: "Cantina da Praça",
      identidadeEstabelecimento: "MY-00001284",
      codigoExclusivo: "MAYA-7K3P-9X2M",
      urlAcesso: "https://mayamenu.com.br/acesso?codigo=MAYA-7K3P-9X2M",
      dataEmissaoFormatada: "03/12/2026",
      altaResolucao: true,
    });
    assert.strictEqual(pngImpressao.width, 1800);
    assert.strictEqual(pngImpressao.height, 2400);
    assert.ok(pngImpressao.filename.includes("-impressao.png"));

    let corpoEnviado = null;
    await acesso.enviarEmailCartaoAcesso(
      {
        nomeEstabelecimento: "Cantina da Praça",
        emailDestino: "cliente@exemplo.com",
        identidadeEstabelecimento: "MY-00001284",
        codigoExclusivo: "MAYA-7K3P-9X2M",
        dataEmissaoFormatada: "03/12/2026",
        anexoCartaoPng: {
          nome: pngPadrao.filename,
          conteudoBase64: pngPadrao.buffer.toString("base64"),
        },
      },
      {
        config: {
          endpoint: "https://acs-teste.communication.azure.com",
          accessKey: Buffer.from("chave-secreta-teste-32-bytes-ok!").toString("base64"),
          senderAddress: "DoNotReply@mayamenu.com.br",
        },
        fetchFn: async (_url, opts) => {
          corpoEnviado = JSON.parse(opts.body);
          return {
            ok: true,
            status: 202,
            headers: { get: () => "op-png" },
            json: async () => ({ id: "op-png" }),
          };
        },
      }
    );

    assert.ok(Array.isArray(corpoEnviado.attachments));
    assert.strictEqual(corpoEnviado.attachments.length, 1);
    assert.strictEqual(corpoEnviado.attachments[0].contentType, "image/png");
    assert.strictEqual(corpoEnviado.attachments[0].name, pngPadrao.filename);
  });

  console.log(`\nRelatório Acesso Rápido: ${passed} Passaram | ${failed} Falharam`);
  if (failed > 0) process.exit(1);
}

run();
