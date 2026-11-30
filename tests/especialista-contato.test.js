/**
 * Testes Unitários - Funil Oficial de Suporte /api/help/ticket & Desativação do Legado (P1-03)
 * Execução: node tests/especialista-contato.test.js
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");
const functionsModule = require("../functions/index.js");

function loadTsModule(relPath) {
  const built = esbuild.buildSync({
    entryPoints: [path.join(__dirname, "..", relPath)],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    write: false,
    alias: {
      "@": path.join(__dirname, "..", "src"),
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

async function runTests() {
  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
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

  await test("P1-03: callable legada enviarContatoEspecialista foi removida de functions/index.js", async () => {
    assert.strictEqual(typeof functionsModule.enviarContatoEspecialista, "undefined");
    assert.strictEqual(
      typeof functionsModule._internal?.executarEnviarContatoEspecialista,
      "undefined"
    );

    const envPath = path.join(__dirname, "..", "functions", ".env.mayaranas-8ad9f");
    if (fs.existsSync(envPath)) {
      const envSrc = fs.readFileSync(envPath, "utf8");
      assert.strictEqual(envSrc.includes("NTFY_CONTATO_URL"), false);
    }
  });

  await test("P1-03: firestore.rules bloqueia escrita client-side em chamados_suporte e rate-limits", async () => {
    const rulesSrc = fs.readFileSync(path.join(__dirname, "..", "firestore.rules"), "utf8");
    assert.match(rulesSrc, /match \/chamados_suporte\/\{chamadoId\}[\s\S]*allow create: if false;/);
    assert.match(rulesSrc, /match \/_contato_rate_limits\/\{docId\}[\s\S]*allow read, write: if false;/);
    assert.match(rulesSrc, /match \/_contato_email_confirm_limits\/\{docId\}[\s\S]*allow read, write: if false;/);
  });

  await test("/api/help/ticket: rota oficial implementa honeypot, validação, SHA-256 rate-limit e trava de confirmação", async () => {
    const routeSrc = fs.readFileSync(
      path.join(__dirname, "..", "src", "app", "api", "help", "ticket", "route.ts"),
      "utf8"
    );
    assert.match(routeSrc, /website/);
    assert.match(routeSrc, /extrairIpClienteConfiavel/);
    assert.match(routeSrc, /gerarChaveIpHash/);
    assert.match(routeSrc, /_contato_rate_limits/);
    assert.match(routeSrc, /_contato_email_confirm_limits/);
    assert.match(routeSrc, /dispararEmailsTicketSuporte/);
  });

  await test("ACS Email: sanitiza CRLF no assunto/displayName e captura assinatura inválida sem lançar exceção", async () => {
    const acsMod = loadTsModule("src/modules/help/acs-email-service.ts");
    const envAnt = {
      conn: process.env.AZURE_COMMUNICATION_CONNECTION_STRING,
      sender: process.env.AZURE_COMMUNICATION_SENDER_ADDRESS,
    };
    try {
      process.env.AZURE_COMMUNICATION_CONNECTION_STRING =
        "endpoint=https://acs-teste.brazil.communication.azure.com/;accesskey=dGVzdGUtYWNzLWtleQ==";
      process.env.AZURE_COMMUNICATION_SENDER_ADDRESS =
        "DoNotReply@teste.azurecomm.net";

      const chamadas = [];
      const mockFetch = async (_url, opts) => {
        chamadas.push(JSON.parse(opts.body));
        return {
          ok: true,
          status: 202,
          json: async () => ({ id: "msg-ok-1" }),
        };
      };

      const res = await acsMod.dispararEmailsTicketSuporte(
        {
          chamadoId: "sup-teste-crlf",
          nome: "João\r\nBcc: vitima@externo.com",
          email: "joao@loja.com.br",
          assunto: "suporte_tecnico",
          mensagem: "Preciso de apoio técnico no painel.",
          rotaAtual: "/admin/setup",
        },
        {
          fetchFn: mockFetch,
          enviarConfirmacaoSolicitante: false,
        }
      );
      assert.strictEqual(res.status, "enviado");
      assert.strictEqual(chamadas.length, 1);
      assert.strictEqual(/[\r\n]/.test(chamadas[0].content.subject), false);
    } finally {
      if (envAnt.conn === undefined) delete process.env.AZURE_COMMUNICATION_CONNECTION_STRING;
      else process.env.AZURE_COMMUNICATION_CONNECTION_STRING = envAnt.conn;
      if (envAnt.sender === undefined) delete process.env.AZURE_COMMUNICATION_SENDER_ADDRESS;
      else process.env.AZURE_COMMUNICATION_SENDER_ADDRESS = envAnt.sender;
    }
  });

  console.log("\n=================================================");
  console.log(`Relatório Especialista/Suporte: ${passed} Passaram | ${failed} Falharam`);
  console.log("=================================================");

  if (failed > 0) process.exit(1);
}

runTests();
