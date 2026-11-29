/**
 * Testes unitários de verificação criptográfica do Session Cookie (__session),
 * avaliação de claims (exp obrigatório + superadmin === true) e redirecionamento do Proxy SuperAdmin.
 * Execução: node tests/superadmin-proxy.test.js
 */

const assert = require("assert");
const path = require("path");
const esbuild = require("esbuild");

function carregarTs(relPath) {
  const built = esbuild.buildSync({
    entryPoints: [path.join(__dirname, "..", relPath)],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    write: false,
    external: ["firebase-admin", "firebase-admin/*"],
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
  return moduleObj.exports;
}

const {
  avaliarClaimsSessaoSuperadmin,
  isSafeInternalRedirect,
  isPrivilegedSuperadminPath,
} = carregarTs("src/lib/superadmin-auth.ts");

const { verificarSessionCookieSuperadmin } = carregarTs(
  "src/lib/superadmin-session-server.ts"
);

let passed = 0;
let failed = 0;

async function runTest(name, testFn) {
  try {
    await testFn();
    console.log(`[PASSOU] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`[FALHOU] ${name}:`, err);
    failed += 1;
  }
}

const NOW_MS = 1_800_000_000_000;
const FUTURE_EXP = Math.floor(NOW_MS / 1000) + 3600;
const PAST_EXP = Math.floor(NOW_MS / 1000) - 60;

async function main() {
  await runTest("Cookie ausente ou JWT forjado sem assinatura é rejeitado criptograficamente", async () => {
    assert.deepStrictEqual(
      await verificarSessionCookieSuperadmin(undefined, { nowMs: NOW_MS }),
      { autorizado: false, motivo: "sem_cookie" }
    );

    const forgedUnsigned =
      Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url") +
      "." +
      Buffer.from(JSON.stringify({ superadmin: true, exp: FUTURE_EXP })).toString("base64url") +
      ".assinatura_falsa";

    const resForjado = await verificarSessionCookieSuperadmin(forgedUnsigned, {
      nowMs: NOW_MS,
      verifySessionCookie: async () => {
        const err = new Error("Decoding Firebase session cookie failed.");
        err.code = "auth/argument-error";
        throw err;
      },
    });
    assert.deepStrictEqual(resForjado, {
      autorizado: false,
      motivo: "token_invalido",
    });
  });

  await runTest("Claims sem exp, com exp vencido ou de usuário anônimo são rejeitadas", async () => {
    assert.deepStrictEqual(
      avaliarClaimsSessaoSuperadmin(
        { email: "op@mayamenu.com.br", superadmin: true },
        NOW_MS
      ),
      { autorizado: false, motivo: "token_expirado" }
    );

    assert.deepStrictEqual(
      avaliarClaimsSessaoSuperadmin(
        { email: "op@mayamenu.com.br", superadmin: true, exp: PAST_EXP },
        NOW_MS
      ),
      { autorizado: false, motivo: "token_expirado" }
    );

    const resExpiradoSdk = await verificarSessionCookieSuperadmin("cookie-expirado", {
      nowMs: NOW_MS,
      verifySessionCookie: async () => {
        const err = new Error("Firebase session cookie has expired.");
        err.code = "auth/session-cookie-expired";
        throw err;
      },
    });
    assert.deepStrictEqual(resExpiradoSdk, {
      autorizado: false,
      motivo: "token_expirado",
    });

    assert.deepStrictEqual(
      avaliarClaimsSessaoSuperadmin(
        { firebase: { sign_in_provider: "anonymous" }, exp: FUTURE_EXP },
        NOW_MS
      ),
      { autorizado: false, motivo: "anonimo" }
    );
  });

  await runTest("Usuário autenticado sem claim superadmin === true é bloqueado (mesmo se e-mail estiver na lista legada)", async () => {
    const comum = await verificarSessionCookieSuperadmin("cookie-owner", {
      nowMs: NOW_MS,
      verifySessionCookie: async () => ({
        email: "dono@restaurante.com",
        role: "owner",
        exp: FUTURE_EXP,
      }),
    });
    assert.deepStrictEqual(comum, {
      autorizado: false,
      motivo: "conta_sem_permissao",
      email: "dono@restaurante.com",
    });

    // Sem a claim superadmin: true, apenas e-mail não basta no proxy
    const semClaim = await verificarSessionCookieSuperadmin("cookie-sem-claim", {
      nowMs: NOW_MS,
      verifySessionCookie: async () => ({
        email: "marcus1fialho@gmail.com",
        exp: FUTURE_EXP,
      }),
    });
    assert.deepStrictEqual(semClaim, {
      autorizado: false,
      motivo: "conta_sem_permissao",
      email: "marcus1fialho@gmail.com",
    });
  });

  await runTest("Session cookie válido e verificado com claim superadmin === true + exp futuro é autorizado", async () => {
    let checkRevokedRecebido = false;
    const autorizado = await verificarSessionCookieSuperadmin("cookie-valido-assinado", {
      nowMs: NOW_MS,
      verifySessionCookie: async (_cookie, checkRevoked) => {
        checkRevokedRecebido = Boolean(checkRevoked);
        return {
          email: "Operador@MAYaMenu.com.br",
          superadmin: true,
          exp: FUTURE_EXP,
        };
      },
    });
    assert.strictEqual(checkRevokedRecebido, true);
    assert.deepStrictEqual(autorizado, {
      autorizado: true,
      motivo: "autorizado",
      email: "operador@mayamenu.com.br",
    });
  });

  await runTest("Valida redirecionamento interno seguro (bloqueando //, \\\\ e controle) e rotas privilegiadas", () => {
    assert.strictEqual(isSafeInternalRedirect("/superadmin"), true);
    assert.strictEqual(isSafeInternalRedirect("/superadmin/ajuda"), true);
    assert.strictEqual(isSafeInternalRedirect("//evil.com"), false);
    assert.strictEqual(isSafeInternalRedirect("/\\evil.com"), false);
    assert.strictEqual(isSafeInternalRedirect("/superadmin\r\nX-Injected: 1"), false);
    assert.strictEqual(isSafeInternalRedirect("https://evil.com"), false);
    assert.strictEqual(isPrivilegedSuperadminPath("/superadmin"), true);
    assert.strictEqual(isPrivilegedSuperadminPath("/superadmin/diagnostico"), true);
    assert.strictEqual(isPrivilegedSuperadminPath("/hq/ajuda"), true);
    assert.strictEqual(isPrivilegedSuperadminPath("/admin/operacao"), false);
    assert.strictEqual(isPrivilegedSuperadminPath("//superadmin"), false);
  });

  console.log("\n=================================================");
  console.log(`Relatório Proxy SuperAdmin: ${passed} Passaram | ${failed} Falharam`);
  console.log("=================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

main();
