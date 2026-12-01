/**
 * Suíte de Regressão Funcional e Segurança Financeira MAYaMenu
 * Execução: node tests/regressions.test.js
 */

const assert = require("assert");
const crypto = require("crypto");
const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");

function hashQr(cred) {
  return crypto.createHash("sha256").update(String(cred)).digest("hex");
}

const { _internal } = require("../functions/index.js");
const {
  getCartStorageKey,
  isCarrinhoExpirado,
  fingerprintQrCredencial,
  isMesaTokenCacheValido,
  obterQrCredencialInicial,
} = require("../src/lib/cart-storage.cjs");
const {
  getMesaTokenSecret,
  verificarMesaToken,
  validarModificadoresServidor,
  executarGarantirCredencialMesa,
  executarCriacaoPedidoCliente,
  executarEmissaoSessaoMesa,
  executarLancamentoPedidoGarcom,
  executarDefinirTaxaServicoMesa,
  executarFecharComanda,
  executarCancelarPedido,
  executarLiberarMesa,
  executarProcessarSelloutOutbox,
  executarConfirmarPagamentoProBackend,
  executarLoginComQrSetor,
  executarSincronizarPerfilPublicoRestaurante,
  executarSincronizarVersaoCardapioPublico,
  executarAutenticarPatrocinador,
} = _internal;

const TEST_MESA_SECRET = "segredo-super-forte-de-teste-mayamenu-32bytes-ok";
process.env.MESA_SESSION_SECRET = TEST_MESA_SECRET;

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

function createFakeFirestore(seed = {}) {
  const store = new Map(Object.entries(seed));
  let txLock = Promise.resolve();

  function makeRef(docPath) {
    return {
      path: docPath,
      id: docPath.split("/").pop(),
      collection(subName) {
        return makeCollection(`${docPath}/${subName}`);
      },
      async get() {
        const val = store.get(docPath);
        return {
          exists: val !== undefined,
          id: docPath.split("/").pop(),
          ref: makeRef(docPath),
          data: () => (val ? JSON.parse(JSON.stringify(val)) : undefined),
        };
      },
      async update(data) {
        const prev = store.get(docPath) || {};
        store.set(docPath, { ...prev, ...data });
      },
    };
  }

  function makeCollection(colPath) {
    return {
      doc(id) {
        return makeRef(`${colPath}/${id}`);
      },
      async get() {
        const docs = [];
        for (const [k, v] of store.entries()) {
          if (k.startsWith(`${colPath}/`) && k.slice(colPath.length + 1).indexOf("/") === -1) {
            docs.push({
              exists: true,
              id: k.split("/").pop(),
              ref: makeRef(k),
              data: () => JSON.parse(JSON.stringify(v)),
            });
          }
        }
        return { empty: docs.length === 0, size: docs.length, docs, forEach: (cb) => docs.forEach(cb) };
      },
      where(field, _op, value) {
        return {
          limit() {
            return {
              async get() {
                const docs = [];
                for (const [k, v] of store.entries()) {
                  if (k.startsWith(`${colPath}/`) && k.slice(colPath.length + 1).indexOf("/") === -1) {
                    if (v && v[field] === value) {
                      docs.push({
                        exists: true,
                        id: k.split("/").pop(),
                        ref: makeRef(k),
                        data: () => JSON.parse(JSON.stringify(v)),
                      });
                    }
                  }
                }
                return { empty: docs.length === 0, docs };
              },
            };
          },
        };
      },
    };
  }

  return {
    _store: store,
    collection: makeCollection,
    runTransaction(fn) {
      const exec = txLock.then(async () => {
        const writes = [];
        const t = {
          async get(ref) {
            return ref.get();
          },
          async getAll(...refs) {
            return Promise.all(refs.map((r) => r.get()));
          },
          delete(ref) {
            writes.push({ path: ref.path, delete: true });
          },
          set(ref, data, opts = {}) {
            writes.push({ path: ref.path, data, merge: Boolean(opts.merge) });
          },
          create(ref, data) {
            if (store.has(ref.path)) {
              throw new Error(`Documento já existe em ${ref.path}`);
            }
            writes.push({ path: ref.path, data, merge: false });
          },
          update(ref, data) {
            writes.push({ path: ref.path, data, merge: true });
          },
        };
        const res = await fn(t);
        for (const w of writes) {
          if (w.delete) {
            store.delete(w.path);
          } else if (w.merge && store.has(w.path)) {
            store.set(w.path, { ...store.get(w.path), ...w.data });
          } else {
            store.set(w.path, { ...w.data });
          }
        }
        return res;
      });
      txLock = exec.catch(() => {});
      return exec;
    },
  };
}

function seedRestauranteBase() {
  return {
    "restaurantes/rest_1": {
      nome: "Bistrô Teste",
      slug: "bistro-teste",
      ownerId: "owner_1",
      maxMesas: 20,
    },
    "restaurantes/rest_1/equipe/garcom_1": {
      nome: "Garçom Teste",
      role: "garcom",
      ativo: true,
    },
    "restaurantes/rest_1/equipe/garcom_inativo": {
      nome: "Garçom Desligado",
      role: "garcom",
      ativo: false,
    },
    "restaurantes/rest_1/equipe/cozinha_1": {
      nome: "Cozinha Teste",
      role: "cozinha",
      ativo: true,
    },
    "restaurantes/rest_1/mesas/1": { numero: 1, ativa: true, statusEstrutural: "livre", qrCredencialHash: hashQr("qr-credencial-mesa-1-valida-32ch") },
    "restaurantes/rest_1/mesas/2": { numero: 2, ativa: true, statusEstrutural: "livre", qrCredencialHash: hashQr("qr-credencial-mesa-2-valida-32ch") },
    "restaurantes/rest_1/mesas/3": { numero: 3, ativa: true, statusEstrutural: "livre", qrCredencialHash: hashQr("qr-credencial-mesa-3-valida-32ch") },
    "restaurantes/rest_1/mesas/4": { numero: 4, ativa: true, statusEstrutural: "livre", qrCredencialHash: hashQr("qr-credencial-mesa-4-valida-32ch") },
    "restaurantes/rest_1/mesas/5": { numero: 5, ativa: true, statusEstrutural: "livre", qrCredencialHash: hashQr("qr-credencial-mesa-5-valida-32ch") },
    "restaurantes/rest_1/mesas/7": { numero: 7, ativa: true, statusEstrutural: "livre", qrCredencialHash: hashQr("qr-credencial-mesa-7-valida-32ch") },
    "restaurantes/rest_1/cardapio/burger-1": {
      nome: "Burger Artesanal",
      precoBase: 12.9,
      ativo: true,
      tempoPreparoEstimado: 15,
      grupoModificadores: [
        {
          nome: "Adicionais",
          obrigatorio: false,
          minimo: 0,
          maximo: 2,
          opcoes: [{ nome: "Bacon Extra", precoAdicional: 0.1 }],
        },
      ],
    },
    "restaurantes/rest_1/cardapio/item-nan": {
      nome: "Item Quebrado",
      precoBase: Number.NaN,
      ativo: true,
    },
    "restaurantes/rest_2": {
      nome: "Outro Restaurante",
      slug: "outro-rest",
      maxMesas: 10,
    },
    "restaurantes/rest_2/cardapio/pizza-externa": {
      nome: "Pizza Rest 2",
      precoBase: 60,
      ativo: true,
    },
  };
}

async function emitirToken(db, uid, restauranteId, mesa) {
  const qrCredencial = `qr-credencial-mesa-${mesa}-valida-32ch`;
  const res = await executarEmissaoSessaoMesa(db, uid, { restauranteId, mesa, qrCredencial });
  return res.mesaToken;
}

async function main() {
  console.log("=================================================");
  console.log("Iniciando Testes de Regressão e Segurança MAYaMenu");
  console.log("=================================================\n");

  const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

  await runTest("Carrinho: chave real de armazenamento isola restaurante e mesa", async () => {
    const storage = new Map();
    const keyMesa3 = getCartStorageKey("bistro", 3);
    const keyMesa5 = getCartStorageKey("bistro", 5);
    const keyOutroRestaurante = getCartStorageKey("outro", 3);
    storage.set(keyMesa3, JSON.stringify({ itens: [{ menuItemId: "burger-1" }], mesa: 3, atualizadoEm: Date.now() }));
    assert.notStrictEqual(keyMesa3, keyMesa5);
    assert.notStrictEqual(keyMesa3, keyOutroRestaurante);
    assert.strictEqual(storage.get(keyMesa5), undefined);
    assert.strictEqual(storage.get(keyOutroRestaurante), undefined);
  });

  await runTest("Expiração: helper real descarta carrinho após 4h e rejeita timestamp inválido", async () => {
    const agora = Date.now();
    assert.strictEqual(isCarrinhoExpirado(agora - FOUR_HOURS_MS - 1000, agora), true);
    assert.strictEqual(isCarrinhoExpirado(agora - 30 * 60 * 1000, agora), false);
    assert.strictEqual(isCarrinhoExpirado("timestamp-inválido", agora), true);
    assert.strictEqual(isCarrinhoExpirado(undefined, agora), true);
  });

  await runTest("QR: credencial da URL inicial não sobrescreve QR da mesa trocada", async () => {
    assert.strictEqual(
      obterQrCredencialInicial(3, 3, "qr-mesa-3", "#qr=qr-hash-mesa-3"),
      "qr-hash-mesa-3"
    );
    assert.strictEqual(
      obterQrCredencialInicial(5, 3, "qr-mesa-3", ""),
      undefined
    );
    assert.strictEqual(
      obterQrCredencialInicial(3, 3, "qr-mesa-3", ""),
      "qr-mesa-3"
    );
    // Mesmo voltando à mesa original, a credencial da URL não pode ser reaplicada.
    assert.strictEqual(
      obterQrCredencialInicial(3, 3, "qr-mesa-3-antigo", "", false),
      undefined
    );
  });

  await runTest("QR: cache de sessão não reutiliza token após rotação da credencial", async () => {
    const cache = {
      token: "mesa-token-antigo",
      expiraEm: Date.now() + 10 * 60 * 1000,
      qrFingerprint: fingerprintQrCredencial("qr-antigo-credencial-123456"),
    };
    assert.strictEqual(isMesaTokenCacheValido(cache, "qr-antigo-credencial-123456"), true);
    assert.strictEqual(isMesaTokenCacheValido(cache, "qr-novo-credencial-654321"), false);
    assert.strictEqual(isMesaTokenCacheValido({ ...cache, expiraEm: Date.now() }, "qr-antigo-credencial-123456"), false);
  });

  await runTest("Financeiro: Cliente altera preço no navegador -> Servidor ignora e calcula em centavos inteiros", async () => {
    const db = createFakeFirestore(seedRestauranteBase());
    const mesaToken = await emitirToken(db, "anon_1", "rest_1", 4);
    const res = await executarCriacaoPedidoCliente(db, "anon_1", {
      restauranteId: "rest_1",
      slug: "bistro-teste",
      pedidoId: "ped-preco-001",
      mesa: 4,
      mesaToken,
      nomeCliente: "Maria",
      subtotal: 0.01,
      itens: [
        {
          menuItemId: "burger-1",
          nome: "Burger Hackeado",
          quantidade: 2,
          precoFinal: 0.01,
          modificadores: [{ grupo: "Adicionais", opcao: "Bacon Extra", precoAdicional: 0 }],
        },
      ],
    });

    // 12.90 + 0.10 = 13.00 * 2 = 26.00 (sem erro de ponto flutuante)
    assert.strictEqual(res.subtotal, 26);
    const pedido = db._store.get("restaurantes/rest_1/mesas/4/comandas_abertas/anon_1/pedidos/ped-preco-001");
    assert.strictEqual(pedido.subtotal, 26);
    assert.strictEqual(pedido.itens[0].precoFinal, 13);
    assert.strictEqual(pedido.itens[0].nome, "Burger Artesanal");
  });

  await runTest("Financeiro: Rejeita quantidade fracionária, NaN e produto inexistente/cross-tenant", async () => {
    const db = createFakeFirestore(seedRestauranteBase());
    const mesaToken = await emitirToken(db, "anon_1", "rest_1", 1);

    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_1", {
          restauranteId: "rest_1",
          pedidoId: "ped-frac-001",
          mesa: 1,
          mesaToken,
          nomeCliente: "Maria",
          itens: [{ menuItemId: "burger-1", quantidade: 1.5 }],
        }),
      /Quantidade de item inválida/i
    );

    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_1", {
          restauranteId: "rest_1",
          pedidoId: "ped-nan-001",
          mesa: 1,
          mesaToken,
          nomeCliente: "Maria",
          itens: [{ menuItemId: "item-nan", quantidade: 1 }],
        }),
      /inválido/i
    );

    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_1", {
          restauranteId: "rest_1",
          pedidoId: "ped-cross-rest-1",
          mesa: 1,
          mesaToken,
          nomeCliente: "Maria",
          itens: [{ menuItemId: "pizza-externa", quantidade: 1 }],
        }),
      /não encontrado/i
    );
  });

  await runTest("Autorização de Mesa: Rejeita pedido sem mesaToken ou com mesaToken de outra mesa/usuário", async () => {
    const db = createFakeFirestore(seedRestauranteBase());
    const tokenMesa2 = await emitirToken(db, "anon_1", "rest_1", 2);

    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_1", {
          restauranteId: "rest_1",
          pedidoId: "ped-sem-token",
          mesa: 2,
          nomeCliente: "Maria",
          itens: [{ menuItemId: "burger-1", quantidade: 1 }],
        }),
      /Sessão da mesa inválida/i
    );

    // Tentativa de usar token da mesa 2 na mesa 5
    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_1", {
          restauranteId: "rest_1",
          pedidoId: "ped-outra-mesa",
          mesa: 5,
          mesaToken: tokenMesa2,
          nomeCliente: "Maria",
          itens: [{ menuItemId: "burger-1", quantidade: 1 }],
        }),
      /Sessão da mesa inválida/i
    );
  });

  await runTest("Idempotência: Mesmo ID e mesmo payload -> Mesmo resultado sem duplicação", async () => {
    const db = createFakeFirestore(seedRestauranteBase());
    const mesaToken = await emitirToken(db, "anon_2", "rest_1", 2);
    const payload = {
      restauranteId: "rest_1",
      pedidoId: "ped-idemp-100",
      mesa: 2,
      mesaToken,
      nomeCliente: "João",
      itens: [{ menuItemId: "burger-1", quantidade: 1, modificadores: [] }],
    };
    const r1 = await executarCriacaoPedidoCliente(db, "anon_2", payload);
    const r2 = await executarCriacaoPedidoCliente(db, "anon_2", payload);
    assert.strictEqual(r1.idempotente, false);
    assert.strictEqual(r2.idempotente, true);
    assert.strictEqual(r2.subtotal, 12.9);
  });

  await runTest("Idempotência: Mesmo ID e payload diferente ou em outra mesa -> Rejeição", async () => {
    const db = createFakeFirestore(seedRestauranteBase());
    const tokenM2 = await emitirToken(db, "anon_2", "rest_1", 2);
    const tokenM5 = await emitirToken(db, "anon_2", "rest_1", 5);

    await executarCriacaoPedidoCliente(db, "anon_2", {
      restauranteId: "rest_1",
      pedidoId: "ped-colisao-1",
      mesa: 2,
      mesaToken: tokenM2,
      nomeCliente: "João",
      itens: [{ menuItemId: "burger-1", quantidade: 1 }],
    });

    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_2", {
          restauranteId: "rest_1",
          pedidoId: "ped-colisao-1",
          mesa: 2,
          mesaToken: tokenM2,
          nomeCliente: "João",
          itens: [{ menuItemId: "burger-1", quantidade: 5 }],
        }),
      /outro conteúdo ou mesa/i
    );

    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_2", {
          restauranteId: "rest_1",
          pedidoId: "ped-colisao-1",
          mesa: 5,
          mesaToken: tokenM5,
          nomeCliente: "João",
          itens: [{ menuItemId: "burger-1", quantidade: 1 }],
        }),
      /outro conteúdo ou mesa|Conflito/i
    );
  });

  await runTest("Concorrência: Duas chamadas simultâneas iguais -> Um pedido e um ticket", async () => {
    const db = createFakeFirestore(seedRestauranteBase());
    const mesaToken = await emitirToken(db, "anon_conc", "rest_1", 3);
    const payload = {
      restauranteId: "rest_1",
      pedidoId: "ped-concurrent-1",
      mesa: 3,
      mesaToken,
      nomeCliente: "Lia",
      itens: [{ menuItemId: "burger-1", quantidade: 1 }],
    };

    const [a, b] = await Promise.all([
      executarCriacaoPedidoCliente(db, "anon_conc", payload),
      executarCriacaoPedidoCliente(db, "anon_conc", payload),
    ]);

    assert.strictEqual(a.sucesso && b.sucesso, true);
    assert.strictEqual(a.idempotente !== b.idempotente, true);
  });

  await runTest("Mesa e Comanda: Rejeita mesa reservada e comanda em estado final", async () => {
    const seed = seedRestauranteBase();
    seed["restaurantes/rest_1/mesas/8"] = {
      numero: 8,
      ativa: true,
      statusEstrutural: "reservada",
      qrCredencialHash: hashQr("qr-credencial-mesa-8-valida-32ch"),
    };
    seed["restaurantes/rest_1/mesas/1/comandas_abertas/anon_final"] = {
      id: "anon_final",
      restauranteId: "rest_1",
      status: "conta_pedida",
    };
    const db = createFakeFirestore(seed);
    const tokenM8 = await emitirToken(db, "anon_res", "rest_1", 8);
    const tokenM1 = await emitirToken(db, "anon_final", "rest_1", 1);

    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_res", {
          restauranteId: "rest_1",
          pedidoId: "ped-mesa-reservada",
          mesa: 8,
          mesaToken: tokenM8,
          nomeCliente: "Pedro",
          itens: [{ menuItemId: "burger-1", quantidade: 1 }],
        }),
      /reservada/i
    );

    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_final", {
          restauranteId: "rest_1",
          pedidoId: "ped-comanda-final",
          mesa: 1,
          mesaToken: tokenM1,
          nomeCliente: "Carlos",
          itens: [{ menuItemId: "burger-1", quantidade: 1 }],
        }),
      /fechamento ou foi encerrada/i
    );
  });

  await runTest("Segurança & Offline: Origem explícita, retry limit, PIN e auto-seed", async () => {
    const root = path.resolve(__dirname, "..");
    const pinGuard = fs.readFileSync(path.join(root, "src/components/salao/pin-lock-guard.tsx"), "utf8");
    const gestaoEquipe = fs.readFileSync(path.join(root, "src/components/admin/gestao-equipe.tsx"), "utf8");
    const adminDashboard = fs.readFileSync(path.join(root, "src/components/admin/admin-dashboard.tsx"), "utf8");
    const cartDrawer = fs.readFileSync(path.join(root, "src/components/cliente/cart-drawer.tsx"), "utf8");
    const offlineQueue = fs.readFileSync(path.join(root, "src/lib/offline-queue.ts"), "utf8");

    assert.strictEqual(pinGuard.includes('"ratazanas"'), false);
    assert.strictEqual(pinGuard.includes('"1234"'), false);
    assert.strictEqual(pinGuard.includes('"4321"'), false);
    assert.ok(pinGuard.includes("mayamenu_pin_unlocked_${role}_${targetRestId}"));

    assert.strictEqual(gestaoEquipe.includes("1234"), false);
    assert.strictEqual(gestaoEquipe.includes('"4321"'), false);
    assert.strictEqual(adminDashboard.includes("popularCardapioInicialSeVazio("), false);
    assert.ok(cartDrawer.includes("enfileirarPedidoOffline("));
    assert.ok(cartDrawer.includes("criarPedidoCliente"));
    assert.ok(cartDrawer.includes("emitirSessaoMesa"));

    assert.ok(offlineQueue.includes('if (pedido.origem === "cliente")'));
    assert.ok(offlineQueue.includes('if (pedido.origem !== "garcom")'));
    assert.ok(offlineQueue.includes('lancarPedidoGarcom'));
    assert.strictEqual(offlineQueue.includes("auth.currentUser?.isAnonymous"), false);
    assert.ok(offlineQueue.includes("MAX_TENTATIVAS_OFFLINE = 10"));
  });

  await runTest("P0 Segredo HMAC: Rejeita MESA_SESSION_SECRET ausente ou curto (zero fallback)", async () => {
    const prev = process.env.MESA_SESSION_SECRET;
    try {
      delete process.env.MESA_SESSION_SECRET;
      assert.throws(() => getMesaTokenSecret(), /não configurado/i);
      process.env.MESA_SESSION_SECRET = "curto";
      assert.throws(() => getMesaTokenSecret(), /não configurado/i);
    } finally {
      process.env.MESA_SESSION_SECRET = prev;
    }
  });

  await runTest("P0 QR Code & Mesa: Rejeita emissão sem qrCredencial, credencial errada, mesa inexistente e token expirado/malformado", async () => {
    const db = createFakeFirestore(seedRestauranteBase());

    // Sem qrCredencial
    await assert.rejects(
      () => executarEmissaoSessaoMesa(db, "anon_1", { restauranteId: "rest_1", mesa: 1 }),
      /Credencial do QR Code/i
    );
    // qrCredencial errada
    await assert.rejects(
      () =>
        executarEmissaoSessaoMesa(db, "anon_1", {
          restauranteId: "rest_1",
          mesa: 1,
          qrCredencial: "credencial-falsa-tentativa-ataque",
        }),
      /inválida/i
    );
    // Mesa inexistente no cadastro
    await assert.rejects(
      () =>
        executarEmissaoSessaoMesa(db, "anon_1", {
          restauranteId: "rest_1",
          mesa: 19,
          qrCredencial: "qr-credencial-mesa-19-valida-32c",
        }),
      /não cadastrada/i
    );

    // Token expirado e malformado
    assert.strictEqual(verificarMesaToken(`${Date.now() - 1000}.1.${"a".repeat(64)}`, "rest_1", "1", "anon_1"), false);
    assert.strictEqual(verificarMesaToken(`${Date.now() + 60000}.1.zzzz`, "rest_1", "1", "anon_1"), false);

    // Rotação de credencial QR revoga imediatamente sessões emitidas na versão anterior
    const tokenAntigo = await emitirToken(db, "anon_rot", "rest_1", 4);
    // Emissão/rotação de QR é ação privilegiada: somente titular ou admin.
    await executarGarantirCredencialMesa(db, "owner_1", {}, {
      restauranteId: "rest_1",
      mesa: 4,
      rotacionar: true,
    });
    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "anon_rot", {
          restauranteId: "rest_1",
          pedidoId: "ped-apos-rotacao-1",
          mesa: 4,
          mesaToken: tokenAntigo,
          nomeCliente: "Marcos",
          itens: [{ menuItemId: "burger-1", quantidade: 1 }],
        }),
      /revogada ou expirada/i
    );
  });

  await runTest("P1 Idempotência Pós-Alteração: Reenvio após timeout funciona mesmo se preço mudar ou produto for desativado", async () => {
    const db = createFakeFirestore(seedRestauranteBase());
    const mesaToken = await emitirToken(db, "anon_timeout", "rest_1", 2);
    const payload = {
      restauranteId: "rest_1",
      pedidoId: "ped-timeout-001",
      mesa: 2,
      mesaToken,
      nomeCliente: "Ana",
      itens: [{ menuItemId: "burger-1", quantidade: 1 }],
    };

    const primeiro = await executarCriacaoPedidoCliente(db, "anon_timeout", payload);
    assert.strictEqual(primeiro.subtotal, 12.9);
    assert.strictEqual(primeiro.idempotente, false);

    // Simula alteração de preço e desativação do produto após o primeiro envio
    db._store.set("restaurantes/rest_1/cardapio/burger-1", {
      nome: "Burger Artesanal",
      precoBase: 99.9,
      ativo: false,
    });

    const retry = await executarCriacaoPedidoCliente(db, "anon_timeout", payload);
    assert.strictEqual(retry.idempotente, true);
    assert.strictEqual(retry.subtotal, 12.9);
  });

  await runTest("P1 Modificadores: Rejeita catálogo inconsistente (maximo<=0, minimo>maximo, opção duplicada) e repetição não permitida", async () => {
    assert.throws(
      () =>
        validarModificadoresServidor([], [
          { nome: "Ponto", maximo: 0, opcoes: [{ nome: "Ao Ponto", precoAdicional: 0 }] },
        ]),
      /máximo inválida/i
    );
    assert.throws(
      () =>
        validarModificadoresServidor([], [
          { nome: "Ponto", minimo: 3, maximo: 1, opcoes: [{ nome: "Ao Ponto", precoAdicional: 0 }] },
        ]),
      /mínimo maior que máximo/i
    );
    assert.throws(
      () =>
        validarModificadoresServidor([], [
          {
            nome: "Molho",
            opcoes: [
              { nome: "Barbecue", precoAdicional: 0 },
              { nome: "Barbecue", precoAdicional: 2 },
            ],
          },
        ]),
      /Opção duplicada/i
    );
    assert.throws(
      () =>
        validarModificadoresServidor(
          [
            { grupo: "Adicionais", opcao: "Bacon Extra" },
            { grupo: "Adicionais", opcao: "Bacon Extra" },
          ],
          [{ nome: "Adicionais", maximo: 3, opcoes: [{ nome: "Bacon Extra", precoAdicional: 2 }] }]
        ),
      /mais de uma vez/i
    );
  });

  await runTest("P1 Garçom: bloqueia pedido em restaurante suspenso e mesa reservada", async () => {
    const dbSuspenso = createFakeFirestore(seedRestauranteBase());
    dbSuspenso._store.get("restaurantes/rest_1").suspenso = true;
    await assert.rejects(
      () => executarLancamentoPedidoGarcom(dbSuspenso, "garcom_1", {}, {
        restauranteId: "rest_1", pedidoId: "ped-suspenso-01", mesa: 3,
        clienteId: "cli_suspenso", itens: [{ menuItemId: "burger-1", quantidade: 1 }],
      }),
      /estabelecimento suspenso/i
    );

    const dbReservada = createFakeFirestore(seedRestauranteBase());
    dbReservada._store.get("restaurantes/rest_1/mesas/3").statusEstrutural = "reservada";
    await assert.rejects(
      () => executarLancamentoPedidoGarcom(dbReservada, "garcom_1", {}, {
        restauranteId: "rest_1", pedidoId: "ped-reservada-01", mesa: 3,
        clienteId: "cli_reservada", itens: [{ menuItemId: "burger-1", quantidade: 1 }],
      }),
      /reservada/i
    );
  });

  await runTest("P1 Garçom Idempotente & RBAC: Bloqueia cliente/inativo/cozinha, comanda paga e não duplica subtotal", async () => {
    const db = createFakeFirestore(seedRestauranteBase());

    await assert.rejects(
      () =>
        executarLancamentoPedidoGarcom(db, "anon_intruso", {}, {
          restauranteId: "rest_1",
          pedidoId: "ped-garcom-intruso",
          mesa: 3,
          clienteId: "cli_1",
          nomeCliente: "Mesa 3",
          itens: [{ menuItemId: "burger-1", quantidade: 1 }],
        }),
      /sem vínculo operacional/i
    );

    await assert.rejects(
      () =>
        executarLancamentoPedidoGarcom(db, "garcom_inativo", { role: "garcom", restauranteId: "rest_1" }, {
          restauranteId: "rest_1",
          pedidoId: "ped-garcom-inativo",
          mesa: 3,
          clienteId: "cli_1",
          nomeCliente: "Mesa 3",
          itens: [{ menuItemId: "burger-1", quantidade: 1 }],
        }),
      /inativo ou sem permissão/i
    );

    await assert.rejects(
      () =>
        executarLancamentoPedidoGarcom(db, "cozinha_1", {}, {
          restauranteId: "rest_1",
          pedidoId: "ped-cozinha-lanca",
          mesa: 3,
          clienteId: "cli_1",
          nomeCliente: "Mesa 3",
          itens: [{ menuItemId: "burger-1", quantidade: 1 }],
        }),
      /sem permissão/i
    );

    const payloadGarcom = {
      restauranteId: "rest_1",
      pedidoId: "ped-garcom-001",
      mesa: 3,
      clienteId: "cli_1",
      nomeCliente: "Mesa 3",
      itens: [{ menuItemId: "burger-1", quantidade: 2 }],
    };

    const r1 = await executarLancamentoPedidoGarcom(db, "garcom_1", {}, payloadGarcom);
    assert.strictEqual(r1.idempotente, false);
    assert.strictEqual(r1.subtotal, 25.8);

    const r2 = await executarLancamentoPedidoGarcom(db, "garcom_1", {}, payloadGarcom);
    assert.strictEqual(r2.idempotente, true);
    assert.strictEqual(r2.subtotal, 25.8);

    const comanda = db._store.get("restaurantes/rest_1/mesas/3/comandas_abertas/cli_1");
    assert.strictEqual(comanda.subtotal, 25.8);

    // Garante que garantirCredencialMesa não devolve texto claro após já configurada sem rotacionar
    const jaCfg = await executarGarantirCredencialMesa(db, "owner_1", {}, { restauranteId: "rest_1", mesa: 3 });
    assert.strictEqual(jaCfg.jaConfigurada, true);
    assert.strictEqual(jaCfg.qrCredencial, undefined);
  });

  await runTest("P1 Fechamento/Liberação/Taxa: RBAC, comanda paga, idempotência e histórico único", async () => {
    const db = createFakeFirestore(seedRestauranteBase());
    const base = { restauranteId: "rest_1", mesa: 3 };

    await executarLancamentoPedidoGarcom(db, "garcom_1", {}, {
      ...base,
      pedidoId: "ped-fecha-001",
      clienteId: "cli_f",
      nomeCliente: "Mesa 3",
      itens: [{ menuItemId: "burger-1", quantidade: 2 }],
    });
    const comandaPath = "restaurantes/rest_1/mesas/3/comandas_abertas/cli_f";
    const pedidoPath = `${comandaPath}/pedidos/ped-fecha-001`;
    assert.ok(db._store.has(pedidoPath));
    assert.ok(db._store.has("restaurantes/rest_1/kds_tickets/ped-fecha-001"));

    // RBAC: intruso, cozinha e garçom inativo não executam nenhuma das três operações
    for (const uid of ["anon_intruso", "cozinha_1", "garcom_inativo"]) {
      await assert.rejects(() => executarFecharComanda(db, uid, {}, { ...base, clienteId: "cli_f" }));
      await assert.rejects(() => executarLiberarMesa(db, uid, {}, { ...base, comandasIds: ["cli_f"] }));
      await assert.rejects(() =>
        executarDefinirTaxaServicoMesa(db, uid, {}, { ...base, comandasIds: ["cli_f"], ativa: false })
      );
    }
    assert.notStrictEqual(db._store.get(comandaPath).status, "pago");

    // Taxa: rejeita comanda inexistente e valor não booleano
    await assert.rejects(
      () => executarDefinirTaxaServicoMesa(db, "garcom_1", {}, { ...base, comandasIds: ["nao_existe"], ativa: true }),
      /não encontrada/i
    );
    await assert.rejects(
      () => executarDefinirTaxaServicoMesa(db, "garcom_1", {}, { ...base, comandasIds: ["cli_f"], ativa: "sim" }),
      /booleano/i
    );
    await executarDefinirTaxaServicoMesa(db, "garcom_1", {}, { ...base, comandasIds: ["cli_f"], ativa: false });
    assert.strictEqual(db._store.get(comandaPath).taxaServicoAtiva, false);

    // Fechamento: pedidos e KDS encerrados; repetir é idempotente
    const f1 = await executarFecharComanda(db, "garcom_1", {}, { ...base, clienteId: "cli_f" });
    assert.strictEqual(f1.idempotente, false);
    assert.strictEqual(db._store.get(comandaPath).status, "pago");
    assert.strictEqual(db._store.get(pedidoPath).status, "pago");
    assert.strictEqual(db._store.get("restaurantes/rest_1/kds_tickets/ped-fecha-001").status, "entregue");
    const f2 = await executarFecharComanda(db, "garcom_1", {}, { ...base, clienteId: "cli_f" });
    assert.strictEqual(f2.idempotente, true);

    // Taxa não altera comanda já paga
    await assert.rejects(
      () => executarDefinirTaxaServicoMesa(db, "garcom_1", {}, { ...base, comandasIds: ["cli_f"], ativa: true }),
      /encerrada/i
    );

    // Liberação: histórico recalculado a partir dos pedidos reais, pedidos/KDS/comanda removidos, métrica única
    const l1 = await executarLiberarMesa(db, "garcom_1", {}, { ...base, comandasIds: ["cli_f"] });
    assert.strictEqual(l1.idempotente, false);
    assert.strictEqual(l1.subtotalTotal, 25.8);
    assert.ok(!db._store.has(pedidoPath));
    assert.ok(!db._store.has("restaurantes/rest_1/kds_tickets/ped-fecha-001"));
    assert.ok(!db._store.has(comandaPath));
    const historicos = [...db._store.keys()].filter((k) => k.includes("/historico_sessoes_mesas/"));
    assert.strictEqual(historicos.length, 1);
    assert.strictEqual(db._store.get(historicos[0]).subtotalTotal, 25.8);
    assert.strictEqual(db._store.get(historicos[0]).liberadaPorUid, "garcom_1");

    // Repetir após exclusão da comanda retorna o mesmo resultado idempotente
    // e não duplica histórico nem métrica (inclui retry após timeout de rede).
    const l2 = await executarLiberarMesa(db, "garcom_1", {}, { ...base, comandasIds: ["cli_f"] });
    assert.strictEqual(l2.idempotente, true);
    assert.strictEqual(l2.historicoId, l1.historicoId);
    assert.strictEqual([...db._store.keys()].filter((k) => k.includes("/historico_sessoes_mesas/")).length, 1);
    const metricasKeys = [...db._store.keys()].filter((k) => k.includes("/metricas_consolidadas/"));
    assert.strictEqual(metricasKeys.length, 1);

    // Comanda de outro restaurante é rejeitada
    db._store.set("restaurantes/rest_1/mesas/4/comandas_abertas/cli_x", {
      restauranteId: "rest_2",
      status: "pedindo",
      subtotal: 10,
    });
    await assert.rejects(
      () => executarFecharComanda(db, "garcom_1", {}, { restauranteId: "rest_1", mesa: 4, clienteId: "cli_x" }),
      /não pertence/i
    );
    await assert.rejects(
      () => executarLiberarMesa(db, "garcom_1", {}, { restauranteId: "rest_1", mesa: 9, comandasIds: ["inexistente"] }),
      /Nenhuma comanda/i
    );
  });

  await runTest("Alavanca 1 Cardápio Versão: carimba cardapioAtualizadoEm, preserva ao sincronizar perfil e ignora evento antigo", async () => {
    const db = createFakeFirestore();
    // Sem perfil público ainda, ignora sem criar documento órfão
    const rVazio = await executarSincronizarVersaoCardapioPublico(db, "rest_v1", "2026-11-17T00:00:00.000Z");
    assert.strictEqual(rVazio.ignorado, true);
    assert.ok(!db._store.has("restaurantes_publicos/rest_v1"));

    // Cria espelho público e atualiza versão do cardápio
    await executarSincronizarPerfilPublicoRestaurante(
      db,
      "rest_v1",
      { nome: "Restaurante Teste", slug: "rest-v1", configuracoes: { tema: "light" } },
      "2026-11-17T00:01:00.000Z"
    );
    const rOk = await executarSincronizarVersaoCardapioPublico(db, "rest_v1", "2026-11-17T00:05:00.000Z");
    assert.strictEqual(rOk.atualizado, true);
    assert.strictEqual(db._store.get("restaurantes_publicos/rest_v1").cardapioAtualizadoEm, "2026-11-17T00:05:00.000Z");

    // Evento fora de ordem (mais antigo) não sobrescreve
    const rAntigo = await executarSincronizarVersaoCardapioPublico(db, "rest_v1", "2026-11-17T00:03:00.000Z");
    assert.strictEqual(rAntigo.ignorado, true);
    assert.strictEqual(db._store.get("restaurantes_publicos/rest_v1").cardapioAtualizadoEm, "2026-11-17T00:05:00.000Z");

    // Atualizar o perfil do restaurante preserva cardapioAtualizadoEm
    await executarSincronizarPerfilPublicoRestaurante(
      db,
      "rest_v1",
      { nome: "Restaurante Renomeado", slug: "rest-v1", configuracoes: { tema: "dark" } },
      "2026-11-17T00:06:00.000Z"
    );
    assert.strictEqual(db._store.get("restaurantes_publicos/rest_v1").nome, "Restaurante Renomeado");
    assert.strictEqual(db._store.get("restaurantes_publicos/rest_v1").cardapioAtualizadoEm, "2026-11-17T00:05:00.000Z");
  });

  await runTest("B2B Chaves: formato legado SPN-MAYAMENU-9KAD é rejeitado e nova chave gerada tem 26 caracteres", async () => {
    const b2bKeysSrc = fs.readFileSync(
      path.join(__dirname, "..", "src", "lib", "b2b-keys.ts"),
      "utf8"
    );
    const compiled = esbuild.transformSync(b2bKeysSrc, {
      loader: "ts",
      format: "cjs",
      target: "node20",
    });
    const mod = { exports: {} };
    new Function("exports", "module", "require", compiled.code)(mod.exports, mod, require);
    const { isChaveB2BValidaFormato, gerarChaveAcessoB2BSegura } = mod.exports;

    assert.strictEqual(isChaveB2BValidaFormato("SPN-MAYAMENU-9KAD"), false);
    const novaChave = gerarChaveAcessoB2BSegura();
    assert.strictEqual(isChaveB2BValidaFormato(novaChave), true);
    assert.match(novaChave, /^SPN-[A-HJ-NP-Z2-9]{26}$/);

    const db = createFakeFirestore();
    await assert.rejects(
      () => executarAutenticarPatrocinador(db, { chave: "SPN-MAYAMENU-9KAD" }, { headers: {} }),
      /inválida ou desatualizada/i
    );
  });

  await runTest("Plano Patrocinado B2B: getPlanoRestaurante libera PRO mesmo com licenca original free", async () => {
    const limitesSrc = fs.readFileSync(
      path.join(__dirname, "..", "src", "lib", "licenca-limites.ts"),
      "utf8"
    );
    const compiled = esbuild.transformSync(limitesSrc, {
      loader: "ts",
      format: "cjs",
      target: "node20",
    });
    const mod = { exports: {} };
    const customRequire = (spec) => {
      if (spec === "@/lib/licenca-service") {
        return {
          LIMITES_POR_PLANO: {
            free: { maxPratos: 9999, maxItensMenu: 9999, maxMesas: 5 },
            essencial: { maxPratos: 9999, maxItensMenu: 9999, maxMesas: 0, modulosPermitidos: ["cardapio"] },
            pro: { maxPratos: 9999, maxItensMenu: 9999, maxMesas: 20 },
            enterprise: { maxPratos: 9999, maxItensMenu: 9999, maxMesas: 999 },
          },
        };
      }
      if (spec === "@/lib/datas") {
        return {
          parseDateToMillis: (value) => {
            if (value === undefined || value === null || value === "") return null;
            if (typeof value?.toMillis === "function") return value.toMillis();
            if (value instanceof Date) return value.getTime();
            const parsed = Date.parse(value);
            return Number.isFinite(parsed) ? parsed : null;
          },
        };
      }
      return require(spec);
    };
    new Function("exports", "module", "require", compiled.code)(mod.exports, mod, customRequire);
    const { getPlanoRestaurante } = mod.exports;

    // Caso real reportado: restaurante criado no Free recebe patrocínio B2B (plan_b2b_patrocinado_v1)
    assert.strictEqual(
      getPlanoRestaurante({
        plano: "pro",
        licenca: { plano: "free", limites: { maxPratos: 15, maxMesas: 5 } },
        assinatura: { planoId: "plan_b2b_patrocinado_v1", status: "ativa" },
        patrocinio: { ativo: true },
      }),
      "pro"
    );

    // Assinatura cancelada/suspensa sem patrocínio ativo volta para free
    assert.strictEqual(
      getPlanoRestaurante({
        plano: "free",
        licenca: { plano: "free" },
        assinatura: { planoId: "plan_b2b_patrocinado_v1", status: "cancelada" },
        patrocinio: { ativo: false },
      }),
      "free"
    );

    // Free puro continua free e Enterprise continua enterprise
    assert.strictEqual(getPlanoRestaurante({ plano: "free", licenca: { plano: "free" } }), "free");
    assert.strictEqual(
      getPlanoRestaurante({
        plano: "enterprise",
        assinatura: { planoId: "plan_enterprise_v1", status: "ativa" },
      }),
      "enterprise"
    );

    const { assinaturaComercialVigente, getStatusPlanoComercial, getLimitesLicenca } = mod.exports;
    const futuro = new Date(Date.now() + 86400000).toISOString();
    const passado = new Date(Date.now() - 1000).toISOString();

    assert.strictEqual(
      assinaturaComercialVigente({ status: "ativa", planoId: "pro_mensal_2026", dataExpiracao: futuro }),
      true
    );
    assert.strictEqual(
      assinaturaComercialVigente({ status: "ativa", planoId: "plan_b2b_patrocinado_v1" }),
      true
    );
    assert.strictEqual(
      assinaturaComercialVigente({ status: "pending", planoId: "pro_mensal_2026", dataExpiracao: futuro }),
      false
    );
    assert.strictEqual(
      assinaturaComercialVigente({ planoId: "pro_mensal_2026", dataExpiracao: futuro }),
      false
    );
    assert.strictEqual(
      assinaturaComercialVigente({ status: "ativa", ativa: false, planoId: "pro_mensal_2026", dataExpiracao: futuro }),
      false
    );
    assert.strictEqual(
      assinaturaComercialVigente({ status: "ativa", planoId: "pro_mensal_2026", dataExpiracao: "data-invalida" }),
      false
    );
    assert.strictEqual(
      assinaturaComercialVigente({ status: "ativa", planoId: "pro_mensal_2026", dataExpiracao: passado }),
      false
    );

    // Status e limites rejeitam assinatura pending, ativa:false, data inválida ou vencida
    for (const assinaturaInvalida of [
      { status: "pending", planoId: "pro_mensal_2026", dataExpiracao: futuro },
      { planoId: "pro_mensal_2026", dataExpiracao: futuro },
      { status: "ativa", ativa: false, planoId: "pro_mensal_2026", dataExpiracao: futuro },
      { status: "ativa", planoId: "pro_mensal_2026", dataExpiracao: "data-invalida" },
      { status: "ativa", planoId: "pro_mensal_2026", dataExpiracao: passado },
    ]) {
      const rest = { plano: "pro", maxMesas: 20, assinatura: assinaturaInvalida };
      assert.strictEqual(getStatusPlanoComercial(rest), "trial_expired");
      assert.strictEqual(getLimitesLicenca(rest).maxMesas, 0);
    }

    // Exceções legítimas preservadas mesmo com assinatura inválida/pendente
    assert.strictEqual(
      getStatusPlanoComercial({
        plano: "pro",
        maxMesas: 20,
        assinatura: { status: "pending", planoId: "pro_mensal_2026", dataExpiracao: futuro },
        patrocinio: { ativo: true, dataExpiracao: futuro },
      }),
      "pro"
    );
    assert.strictEqual(
      getStatusPlanoComercial({
        plano: "pro",
        planoAdminOverride: "pro",
        maxMesas: 20,
        assinatura: { status: "pending", planoId: "pro_mensal_2026", dataExpiracao: futuro },
      }),
      "pro"
    );
    assert.strictEqual(getPlanoRestaurante({ plano: "enterprise", maxMesas: 999 }), "enterprise");
    assert.strictEqual(getPlanoRestaurante({ plano: "free", maxMesas: 5 }), "free");

    // Cobertura explícita de status e limites para legados, overrides e patrocínio ativo
    const enterpriseLegado = { plano: "enterprise" };
    assert.strictEqual(getStatusPlanoComercial(enterpriseLegado), "pro");
    assert.deepStrictEqual(getLimitesLicenca(enterpriseLegado), {
      maxMesas: 999,
      maxPratos: 9999,
      maxItensMenu: 9999,
      modulosPermitidos: undefined,
    });

    const freeLegado = { plano: "free" };
    assert.strictEqual(getStatusPlanoComercial(freeLegado), "legacy");
    assert.deepStrictEqual(getLimitesLicenca(freeLegado), {
      maxMesas: 5,
      maxPratos: 9999,
      maxItensMenu: 9999,
      modulosPermitidos: undefined,
    });

    const overrideFree = { plano: "pro", maxMesas: 20, planoAdminOverride: "free" };
    assert.strictEqual(getStatusPlanoComercial(overrideFree), "legacy");
    assert.deepStrictEqual(getLimitesLicenca(overrideFree), {
      maxMesas: 5,
      maxPratos: 9999,
      maxItensMenu: 9999,
      modulosPermitidos: undefined,
    });

    const overridePro = { plano: "free", maxMesas: 5, planoAdminOverride: "pro" };
    assert.strictEqual(getStatusPlanoComercial(overridePro), "pro");
    assert.deepStrictEqual(getLimitesLicenca(overridePro), {
      maxMesas: 20,
      maxPratos: 9999,
      maxItensMenu: 9999,
      modulosPermitidos: undefined,
    });

    const overrideEssencial = { plano: "pro", maxMesas: 20, planoAdminOverride: "essencial" };
    assert.strictEqual(getStatusPlanoComercial(overrideEssencial), "essencial");
    assert.deepStrictEqual(getLimitesLicenca(overrideEssencial), {
      maxMesas: 0,
      maxPratos: 9999,
      maxItensMenu: 9999,
      modulosPermitidos: ["cardapio"],
    });

    const patrocinadoComPending = {
      plano: "essencial",
      maxMesas: 0,
      assinatura: { status: "pending", planoId: "pro_mensal_2026", dataExpiracao: futuro },
      patrocinio: { ativo: true, dataExpiracao: futuro },
    };
    assert.strictEqual(getStatusPlanoComercial(patrocinadoComPending), "pro");
    assert.strictEqual(getLimitesLicenca(patrocinadoComPending).maxMesas, 20);
  });

  await runTest("Onda 2 (P1-09, P1-14, P1-15): reabertura limpa pedidos legados, cancelamento recalcula subtotal e fechamento grava ledger atômico", async () => {
    const db = createFakeFirestore();
    db._store.set("restaurantes/rest_w2", {
      nome: "Bistrô Onda 2",
      slug: "bistro-w2",
      ownerId: "owner_w2",
      maxMesas: 10,
      configuracoes: { taxaServico: 10 },
    });
    db._store.set("restaurantes/rest_w2/equipe/garcom_w2", {
      uid: "garcom_w2",
      role: "garcom",
      ativo: true,
    });
    db._store.set("restaurantes/rest_w2/mesas/2", {
      numero: 2,
      ativa: true,
      statusEstrutural: "livre",
    });
    db._store.set("restaurantes/rest_w2/cardapio/prato-1", {
      nome: "Risoto",
      precoBase: 50,
      ativo: true,
    });
    db._store.set("restaurantes/rest_w2/cardapio/bebida-1", {
      nome: "Água",
      precoBase: 10,
      ativo: true,
    });

    // Comanda arquivada de visita anterior com subtotal legado e pedido antigo residual
    const comandaPath = "restaurantes/rest_w2/mesas/2/comandas_abertas/cli_w2";
    const pedidoAntigoPath = `${comandaPath}/pedidos/ped-visita-anterior`;
    db._store.set(comandaPath, {
      id: "cli_w2",
      restauranteId: "rest_w2",
      status: "arquivada",
      arquivada: true,
      subtotal: 999,
    });
    db._store.set(pedidoAntigoPath, {
      id: "ped-visita-anterior",
      subtotal: 999,
      status: "pago",
    });

    // P1-14: Reabertura via garçom deve zerar subtotal legado, gravar arquivada: false e limpar pedido antigo
    await executarLancamentoPedidoGarcom(db, "garcom_w2", {}, {
      restauranteId: "rest_w2",
      mesa: 2,
      pedidoId: "ped-novo-001",
      clienteId: "cli_w2",
      nomeCliente: "Ana",
      itens: [{ menuItemId: "prato-1", quantidade: 1 }],
    });
    assert.strictEqual(db._store.has(pedidoAntigoPath), false);
    assert.strictEqual(db._store.get(comandaPath).subtotal, 50);
    assert.strictEqual(db._store.get(comandaPath).arquivada, false);

    // Segundo pedido na mesma visita
    await executarLancamentoPedidoGarcom(db, "garcom_w2", {}, {
      restauranteId: "rest_w2",
      mesa: 2,
      pedidoId: "ped-novo-002",
      clienteId: "cli_w2",
      nomeCliente: "Ana",
      itens: [{ menuItemId: "bebida-1", quantidade: 1 }],
    });
    assert.strictEqual(db._store.get(comandaPath).subtotal, 60);

    // P1-09: Cancelar ped-novo-002 via backend marca pedido+KDS como cancelado e recalcula subtotal para R$ 50
    const cancelRes = await executarCancelarPedido(db, "garcom_w2", {}, {
      restauranteId: "rest_w2",
      mesa: 2,
      clienteId: "cli_w2",
      pedidoId: "ped-novo-002",
      motivo: "Cliente desistiu",
    });
    assert.strictEqual(cancelRes.sucesso, true);
    assert.strictEqual(cancelRes.subtotalAtualizado, 50);
    assert.strictEqual(db._store.get(`${comandaPath}/pedidos/ped-novo-002`).status, "cancelado");
    assert.strictEqual(db._store.get("restaurantes/rest_w2/kds_tickets/ped-novo-002").status, "cancelado");
    assert.strictEqual(db._store.get(comandaPath).subtotal, 50);

    // P1-15: Fechar comanda grava movimentacoes_caixa atomicamente com subtotal (5000) + taxa 10% (500) = 5500 centavos
    const fechaRes = await executarFecharComanda(db, "garcom_w2", {}, {
      restauranteId: "rest_w2",
      mesa: 2,
      clienteId: "cli_w2",
    });
    assert.strictEqual(fechaRes.sucesso, true);
    assert.strictEqual(fechaRes.valorCentavos, 5500);
    const movDoc = db._store.get(`restaurantes/rest_w2/movimentacoes_caixa/${fechaRes.movimentacaoId}`);
    assert.ok(movDoc);
    assert.strictEqual(movDoc.valorCentavos, 5500);
    assert.strictEqual(movDoc.subtotalCentavos, 5000);
    assert.strictEqual(movDoc.taxaServicoCentavos, 500);
    assert.strictEqual(movDoc.entraNoFaturamento, true);
  });

  await runTest("Onda 2 (P1-16, P1-21): confirmarPagamentoPro rejeita paymentId divergente sem envenenar attempt e sellout respeita teto", async () => {
    const db = createFakeFirestore();
    const attemptId = "11111111-2222-4333-8444-555555555555";
    db._store.set(`pagamentos_pro/${attemptId}`, {
      ownerUid: "owner_mp",
      restauranteId: "rest_mp",
      status: "pending",
      valorCentavos: 9900,
    });

    const oldFetch = global.fetch;
    const oldToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
    try {
      process.env.MERCADO_PAGO_ACCESS_TOKEN = "TEST-token-onda2";
      global.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id: 987654321,
          status: "approved",
          external_reference: "99999999-9999-4999-8999-999999999999",
          transaction_amount: 99,
          currency_id: "BRL",
        }),
      });

      await assert.rejects(
        () =>
          executarConfirmarPagamentoProBackend(
            db,
            { uid: "owner_mp", token: { firebase: { sign_in_provider: "password" } } },
            { attemptId, paymentId: "987654321" }
          ),
        /não corresponde a esta tentativa/i
      );

      // Attempt permanece 'pending' (nunca envenenado para 'review_required')
      assert.strictEqual(db._store.get(`pagamentos_pro/${attemptId}`).status, "pending");
    } finally {
      global.fetch = oldFetch;
      if (oldToken === undefined) delete process.env.MERCADO_PAGO_ACCESS_TOKEN;
      else process.env.MERCADO_PAGO_ACCESS_TOKEN = oldToken;
    }

    // P1-21: Outbox de sellout respeita o teto de 1000 itens no array restaurantesContabilizados
    const listaCheia = Array.from({ length: 1000 }, (_, i) => `rest_old_${i}`);
    db._store.set("patrocinadores/spn_cap/metricas_sellout/prod_cap", {
      itemId: "prod_cap",
      patrocinadorId: "spn_cap",
      totalUnidadesVendidas: 1000,
      faturamentoTotalEstimado: 10000,
      restaurantesContabilizados: listaCheia,
      totalRestaurantesContabilizados: 1000,
    });
    db._store.set("restaurantes/rest_novo_1001/_sellout_outbox/evt_cap_1", {
      processado: false,
      itens: [
        {
          patrocinadorId: "spn_cap",
          itemId: "prod_cap",
          itemNome: "Chopp Cap",
          quantidade: 2,
          valorTotalCentavos: 4400,
        },
      ],
    });
    const outboxRes = await executarProcessarSelloutOutbox(db, "rest_novo_1001", "evt_cap_1");
    assert.strictEqual(outboxRes.sucesso, true);
    const metricAtual = db._store.get("patrocinadores/spn_cap/metricas_sellout/prod_cap");
    assert.strictEqual(metricAtual.restaurantesContabilizados.length, 1000);
    assert.strictEqual(metricAtual.totalRestaurantesContabilizados, 1001);
    assert.strictEqual(metricAtual.totalUnidadesVendidas, 1002);
  });

  await runTest("Onda 2 (P1-17): loginComQrSetor preserva contador por IP após sucesso (impede reset de força bruta)", async () => {
    const db = createFakeFirestore();
    const tokenValido = "qr-token-super-seguro-para-teste-p1-17-ok";
    const hashToken = crypto.createHash("sha256").update(tokenValido).digest("hex");
    db._store.set("restaurantes/rest_rl", {
      nome: "Rest RL",
      slug: "rest-rl",
      ownerId: "owner_rl",
      acessosSetores: {
        cozinha: { ativo: true, hash: hashToken, versao: 1 },
      },
    });
    db._store.set("restaurantes/rest_rl/equipe/qr_setor_cozinha_rest_rl", {
      uid: "qr_setor_cozinha_rest_rl",
      role: "cozinha",
      tipo: "qr_setor",
      ativo: true,
    });

    const req = { headers: { "x-forwarded-for": "187.55.44.33" } };
    // 2 falhas consecutivas acumulam tentativas no IP
    for (let i = 0; i < 2; i += 1) {
      await assert.rejects(
        () =>
          executarLoginComQrSetor(
            db,
            { restauranteId: "rest_rl", setor: "cozinha", token: "token-errado-1234567890" },
            req,
            { createCustomToken: async () => "fake-jwt" }
          ),
        /inválido/i
      );
    }
    const ipDocPath = "restaurantes/rest_rl/_pin_rate_limits/ip_qr_187_55_44_33";
    assert.strictEqual(db._store.get(ipDocPath).tentativas, 2);

    // Login válido no setor limpa o contador do setor, mas PRESERVA o contador por IP
    const ok = await executarLoginComQrSetor(
      db,
      { restauranteId: "rest_rl", setor: "cozinha", token: tokenValido },
      req,
      { createCustomToken: async () => "fake-jwt" }
    );
    assert.strictEqual(ok.sucesso, true);
    assert.strictEqual(db._store.get(ipDocPath).tentativas, 2);
  });

  console.log("\n=================================================");
  console.log(`Relatório Final de Regressões: ${passed} Passaram | ${failed} Falharam`);
  console.log("=================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

main();
