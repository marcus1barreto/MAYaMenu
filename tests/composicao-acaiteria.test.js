const assert = require("assert");
const path = require("path");

process.env.MESA_SESSION_SECRET =
  process.env.MESA_SESSION_SECRET || "segredo-composicao-acaiteria-minimo-32-bytes";

const { _internal } = require(path.join(__dirname, "../functions/index.js"));
const {
  executarEmissaoSessaoMesa,
  executarCriacaoPedidoCliente,
  executarLancamentoPedidoGarcom,
  executarCancelarPedido,
  executarFecharComanda,
  executarLiberarMesa,
  montarPerfilPublicoRestaurante,
  normalizarEspecializacao,
  validarPerfilOperacionalParaEspecializacao,
  validarModificadoresServidor,
  classificarRoteamentoItensPedido,
} = _internal;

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
            if (store.has(ref.path)) throw new Error(`Documento já existe em ${ref.path}`);
            writes.push({ path: ref.path, data, merge: false });
          },
          update(ref, data) {
            writes.push({ path: ref.path, data, merge: true });
          },
        };
        const res = await fn(t);
        for (const w of writes) {
          if (w.delete) store.delete(w.path);
          else if (w.merge && store.has(w.path)) store.set(w.path, { ...store.get(w.path), ...w.data });
          else store.set(w.path, { ...w.data });
        }
        return res;
      });
      txLock = exec.catch(() => {});
      return exec;
    },
  };
}

const crypto = require("crypto");
function hashQr(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

function seedAcaiteria() {
  return {
    "restaurantes/acai_1": {
      nome: "Açaí da Casa",
      slug: "acai-da-casa",
      ownerId: "owner_1",
      whatsapp: "85999998888",
      especializacao: "acaiteria",
      plano: "pro",
      maxMesas: 10,
      suspenso: false,
      configuracoes: { taxaServico: 10 },
    },
    "restaurantes/acai_1/equipe/garcom_1": {
      uid: "garcom_1",
      role: "garcom",
      ativo: true,
    },
    "restaurantes/acai_1/mesas/1": {
      numero: 1,
      ativa: true,
      statusEstrutural: "livre",
      qrVersao: 1,
      qrCredencialHash: hashQr("qr-acai-mesa-1-segredo"),
    },
    "restaurantes/acai_1/opcoes_composicao/opc_morango": {
      id: "opc_morango",
      nome: "Morango",
      tipo: "complemento",
      precoAdicionalPadrao: 0,
      ativo: true,
    },
    "restaurantes/acai_1/opcoes_composicao/opc_kiwi_pausado": {
      id: "opc_kiwi_pausado",
      nome: "Kiwi",
      tipo: "adicional",
      precoAdicionalPadrao: 4.5,
      ativo: false,
    },
    "restaurantes/acai_1/cardapio/acai-monte": {
      nome: "Açaí Monte do Seu Jeito",
      precoBase: 14.0,
      ativo: true,
      perfilOperacional: "montado_especializacao",
      grupoModificadores: [
        {
          id: "g_tam",
          nome: "Tamanho",
          papel: "tamanho",
          obrigatorio: true,
          minimo: 1,
          maximo: 1,
          opcoes: [
            { id: "tam_300", nome: "300 ml", precoAdicional: 0 },
            { id: "tam_500", nome: "500 ml", precoAdicional: 6.0 },
          ],
        },
        {
          id: "g_base",
          nome: "Base",
          papel: "base",
          obrigatorio: true,
          minimo: 1,
          maximo: 1,
          opcoes: [
            { id: "base_trad", nome: "Açaí Tradicional", precoAdicional: 0 },
            { id: "base_zero", nome: "Açaí Zero Açúcar", precoAdicional: 2.0, incompativelCom: ["Leite Condensado"] },
            { id: "base_cupu", nome: "Cupuaçu", precoAdicional: 1.5, ativo: false },
          ],
        },
        {
          id: "g_comp",
          nome: "Complementos",
          papel: "complemento_incluido",
          obrigatorio: false,
          minimo: 0,
          maximo: 3,
          inclusosGratis: 2,
          precoExcedente: 2.5,
          permiteRepeticao: true,
          limitesPorTamanho: {
            tam_300: { minimo: 0, maximo: 3, inclusosGratis: 2 },
            tam_500: { minimo: 0, maximo: 5, inclusosGratis: 3 },
          },
          opcoes: [
            { id: "c_morango", nome: "Morango", precoAdicional: 0, opcaoGlobalId: "opc_morango", maxQuantidade: 2 },
            { id: "c_pacoca", nome: "Paçoca", precoAdicional: 0, maxQuantidade: 2 },
            { id: "c_granola", nome: "Granola", precoAdicional: 0 },
            { id: "c_leite_cond", nome: "Leite Condensado", precoAdicional: 0, incompativelCom: ["Açaí Zero Açúcar"] },
          ],
        },
        {
          id: "g_adic",
          nome: "Adicionais Especiais",
          papel: "adicional_pago",
          obrigatorio: false,
          minimo: 0,
          maximo: 3,
          opcoes: [
            { id: "a_nutella", nome: "Nutella", precoAdicional: 5.0 },
            { id: "a_kiwi", nome: "Kiwi", precoAdicional: 4.5, opcaoGlobalId: "opc_kiwi_pausado" },
            { id: "a_calda", nome: "Calda Extra", precoAdicional: 1.5, requerOpcao: ["Nutella"] },
          ],
        },
      ],
    },
    "restaurantes/acai_1/cardapio/agua-pronta": {
      nome: "Água Mineral 500ml",
      precoBase: 5.0,
      ativo: true,
      perfilOperacional: "pronto_entrega",
      grupoModificadores: [],
    },
    "restaurantes/acai_1/cardapio/prato-cozinha-invalido": {
      nome: "Hambúrguer na Chapa",
      precoBase: 28.0,
      ativo: true,
      perfilOperacional: "preparo_cozinha",
      grupoModificadores: [],
    },
  };
}

async function runTests() {
  let passed = 0;
  let failed = 0;

  async function runTest(name, fn) {
    try {
      await fn();
      console.log(`[PASSOU] ${name}`);
      passed++;
    } catch (err) {
      console.error(`[FALHOU] ${name}:`, err);
      failed++;
    }
  }

  async function emitirToken(db, uid = "cli_1") {
    const res = await executarEmissaoSessaoMesa(db, uid, {
      restauranteId: "acai_1",
      mesa: 1,
      qrCredencial: "qr-acai-mesa-1-segredo",
    });
    return res.mesaToken;
  }

  console.log("=================================================");
  console.log("Iniciando Testes Unitários — Motor de Composição & Açaiteria (Fase 1)");
  console.log("=================================================\n");

  await runTest("1. Limites dinâmicos por tamanho (300 ml máx 3 vs 500 ml máx 5) + cota incluídos e excedente", async () => {
    const db = createFakeFirestore(seedAcaiteria());
    const menu = db._store.get("restaurantes/acai_1/cardapio/acai-monte");
    const globais = new Map([["opc_morango", db._store.get("restaurantes/acai_1/opcoes_composicao/opc_morango")]]);

    // 300 ml tem máximo 3 no grupo Complementos -> 4 itens deve falhar
    assert.throws(
      () =>
        validarModificadoresServidor(
          [
            { grupo: "Tamanho", opcao: "300 ml" },
            { grupo: "Base", opcao: "Açaí Tradicional" },
            { grupo: "Complementos", opcao: "Morango", quantidade: 2 },
            { grupo: "Complementos", opcao: "Paçoca", quantidade: 2 },
          ],
          menu.grupoModificadores,
          globais
        ),
      /Quantidade máxima excedida/i
    );

    // 300 ml com 3 complementos (2 inclusos grátis + 1 excedente de R$ 2,50)
    const r300 = validarModificadoresServidor(
      [
        { grupo: "Tamanho", opcao: "300 ml" },
        { grupo: "Base", opcao: "Açaí Tradicional" },
        { grupo: "Complementos", opcao: "Morango", quantidade: 2 },
        { grupo: "Complementos", opcao: "Granola", quantidade: 1 },
      ],
      menu.grupoModificadores,
      globais
    );
    assert.strictEqual(r300.somaAdicionaisCentavos, 250);
    assert.strictEqual(r300.composicaoSnapshot.tamanho, "300 ml");
    assert.strictEqual(r300.composicaoSnapshot.base, "Açaí Tradicional");
    assert.deepStrictEqual(r300.composicaoSnapshot.incluidos, ["2x Morango"]);
    assert.deepStrictEqual(r300.composicaoSnapshot.adicionaisPagos, [
      { nome: "Granola", quantidade: 1, precoUnitario: 2.5 },
    ]);

    // 500 ml permite 4 complementos (3 grátis + 1 excedente = R$ 2,50) + R$ 6,00 tamanho = R$ 8,50
    const r500 = validarModificadoresServidor(
      [
        { grupo: "Tamanho", opcao: "500 ml" },
        { grupo: "Base", opcao: "Açaí Tradicional" },
        { grupo: "Complementos", opcao: "Morango", quantidade: 2 },
        { grupo: "Complementos", opcao: "Paçoca", quantidade: 2 },
      ],
      menu.grupoModificadores,
      globais
    );
    assert.strictEqual(r500.somaAdicionaisCentavos, 850);
  });

  await runTest("2. Opção pausada localmente e pausada na biblioteca global opcoes_composicao são rejeitadas", async () => {
    const db = createFakeFirestore(seedAcaiteria());
    const menu = db._store.get("restaurantes/acai_1/cardapio/acai-monte");
    const globais = new Map([
      ["opc_morango", db._store.get("restaurantes/acai_1/opcoes_composicao/opc_morango")],
      ["opc_kiwi_pausado", db._store.get("restaurantes/acai_1/opcoes_composicao/opc_kiwi_pausado")],
    ]);

    assert.throws(
      () =>
        validarModificadoresServidor(
          [
            { grupo: "Tamanho", opcao: "300 ml" },
            { grupo: "Base", opcao: "Cupuaçu" },
          ],
          menu.grupoModificadores,
          globais
        ),
      /indisponível/i
    );

    assert.throws(
      () =>
        validarModificadoresServidor(
          [
            { grupo: "Tamanho", opcao: "300 ml" },
            { grupo: "Base", opcao: "Açaí Tradicional" },
            { grupo: "Adicionais Especiais", opcao: "Kiwi" },
          ],
          menu.grupoModificadores,
          globais
        ),
      /indisponível/i
    );
  });

  await runTest("3. Incompatibilidades (incompativelCom), pré-requisitos (requerOpcao) e maxQuantidade individual", async () => {
    const db = createFakeFirestore(seedAcaiteria());
    const menu = db._store.get("restaurantes/acai_1/cardapio/acai-monte");
    const globais = new Map([["opc_morango", db._store.get("restaurantes/acai_1/opcoes_composicao/opc_morango")]]);

    // Açaí Zero Açúcar é incompatível com Leite Condensado
    assert.throws(
      () =>
        validarModificadoresServidor(
          [
            { grupo: "Tamanho", opcao: "300 ml" },
            { grupo: "Base", opcao: "Açaí Zero Açúcar" },
            { grupo: "Complementos", opcao: "Leite Condensado" },
          ],
          menu.grupoModificadores,
          globais
        ),
      /incompatível/i
    );

    // Calda Extra requer Nutella
    assert.throws(
      () =>
        validarModificadoresServidor(
          [
            { grupo: "Tamanho", opcao: "300 ml" },
            { grupo: "Base", opcao: "Açaí Tradicional" },
            { grupo: "Adicionais Especiais", opcao: "Calda Extra" },
          ],
          menu.grupoModificadores,
          globais
        ),
      /exige selecionar/i
    );

    // Morango tem maxQuantidade = 2; pedir 3 na versão 500ml deve falhar
    assert.throws(
      () =>
        validarModificadoresServidor(
          [
            { grupo: "Tamanho", opcao: "500 ml" },
            { grupo: "Base", opcao: "Açaí Tradicional" },
            { grupo: "Complementos", opcao: "Morango", quantidade: 3 },
          ],
          menu.grupoModificadores,
          globais
        ),
      /no máximo 2/i
    );
  });

  await runTest("4. Rejeição explícita de preço adulterado (subtotalEsperadoCentavos e acaiteria strict)", async () => {
    const db = createFakeFirestore(seedAcaiteria());
    const mesaToken = await emitirToken(db, "cli_hack");

    // Preço oficial: base 14.00 + tam 500ml 6.00 + Nutella 5.00 = 25.00 (2500 centavos)
    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "cli_hack", {
          restauranteId: "acai_1",
          pedidoId: "ped-hack-001",
          mesa: 1,
          mesaToken,
          nomeCliente: "Lucas",
          subtotalEsperadoCentavos: 100,
          itens: [
            {
              menuItemId: "acai-monte",
              quantidade: 1,
              modificadores: [
                { grupo: "Tamanho", opcao: "500 ml" },
                { grupo: "Base", opcao: "Açaí Tradicional" },
                { grupo: "Adicionais Especiais", opcao: "Nutella" },
              ],
            },
          ],
        }),
      /divergiu do cardápio oficial/i
    );

    // Sem subtotalEsperadoCentavos, mas enviando subtotal antigo/adulterado em Açaiteria
    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "cli_hack", {
          restauranteId: "acai_1",
          pedidoId: "ped-hack-002",
          mesa: 1,
          mesaToken,
          nomeCliente: "Lucas",
          subtotal: 19.0,
          itens: [
            {
              menuItemId: "acai-monte",
              quantidade: 1,
              modificadores: [
                { grupo: "Tamanho", opcao: "500 ml" },
                { grupo: "Base", opcao: "Açaí Tradicional" },
                { grupo: "Adicionais Especiais", opcao: "Nutella" },
              ],
            },
          ],
        }),
      /divergiu do cardápio oficial/i
    );
  });

  await runTest("5. Snapshot completo preservado pós-alteração de catálogo e pós-liberação sem sobrescrever visitas", async () => {
    const db = createFakeFirestore(seedAcaiteria());
    const token1 = await emitirToken(db, "cli_snap");

    // Preço oficial: base 14 + tam 500 (6) + Nutella (5) = 25.00
    const res1 = await executarCriacaoPedidoCliente(db, "cli_snap", {
      restauranteId: "acai_1",
      pedidoId: "ped-snap-001",
      mesa: 1,
      mesaToken: token1,
      nomeCliente: "Ana",
      subtotalEsperadoCentavos: 2500,
      itens: [
        {
          menuItemId: "acai-monte",
          quantidade: 1,
          precoUnitarioEsperadoCentavos: 2500,
          modificadores: [
            { grupo: "Tamanho", opcao: "500 ml" },
            { grupo: "Base", opcao: "Açaí Tradicional" },
            { grupo: "Complementos", opcao: "Morango" },
            { grupo: "Adicionais Especiais", opcao: "Nutella" },
          ],
        },
      ],
    });
    assert.strictEqual(res1.subtotal, 25);

    const pedidoSalvo = db._store.get("restaurantes/acai_1/mesas/1/comandas_abertas/cli_snap/pedidos/ped-snap-001");
    assert.strictEqual(pedidoSalvo.origem, "cliente_menu");
    assert.strictEqual(pedidoSalvo.itens[0].precoBaseSnapshot, 14);
    assert.strictEqual(pedidoSalvo.itens[0].perfilOperacional, "montado_especializacao");
    assert.strictEqual(pedidoSalvo.itens[0].composicaoSnapshot.tamanho, "500 ml");

    // Altera o catálogo depois do pedido
    const cardRef = db._store.get("restaurantes/acai_1/cardapio/acai-monte");
    cardRef.precoBase = 99.0;

    // Fecha e libera 1ª visita
    await executarFecharComanda(db, "garcom_1", {}, { restauranteId: "acai_1", mesa: 1, clienteId: "cli_snap" });
    const lib1 = await executarLiberarMesa(db, "garcom_1", {}, { restauranteId: "acai_1", mesa: 1, comandasIds: ["cli_snap"] });
    const hist1 = db._store.get(`restaurantes/acai_1/historico_sessoes_mesas/${lib1.historicoId}`);
    assert.strictEqual(hist1.pedidosSnapshot.length, 1);
    assert.strictEqual(hist1.pedidosSnapshot[0].itens[0].precoFinal, 25);
    assert.strictEqual(hist1.pedidosSnapshot[0].itens[0].composicaoSnapshot.tamanho, "500 ml");

    // 2ª visita do MESMO authUid na mesma mesa não sobrescreve histórico anterior
    await executarCriacaoPedidoCliente(db, "cli_snap", {
      restauranteId: "acai_1",
      pedidoId: "ped-snap-002",
      mesa: 1,
      mesaToken: token1,
      nomeCliente: "Ana",
      subtotalEsperadoCentavos: 500,
      itens: [{ menuItemId: "agua-pronta", quantidade: 1, precoUnitarioEsperadoCentavos: 500 }],
    });
    await executarFecharComanda(db, "garcom_1", {}, { restauranteId: "acai_1", mesa: 1, clienteId: "cli_snap" });
    const lib2 = await executarLiberarMesa(db, "garcom_1", {}, { restauranteId: "acai_1", mesa: 1, comandasIds: ["cli_snap"] });
    assert.notStrictEqual(lib2.historicoId, lib1.historicoId);
    const historicos = [...db._store.keys()].filter((k) => k.includes("/historico_sessoes_mesas/"));
    assert.strictEqual(historicos.length, 2);
  });

  await runTest("6. Bloqueio de perfil preparo_cozinha na Açaiteria e espelho público", async () => {
    assert.strictEqual(normalizarEspecializacao(undefined), "padrao");
    assert.strictEqual(normalizarEspecializacao("acaiteria"), "acaiteria");
    assert.strictEqual(validarPerfilOperacionalParaEspecializacao("acaiteria", "preparo_cozinha").valido, false);
    assert.strictEqual(validarPerfilOperacionalParaEspecializacao("acaiteria", "montado_especializacao").valido, true);
    assert.strictEqual(validarPerfilOperacionalParaEspecializacao("acaiteria", "pronto_entrega").valido, true);

    const db = createFakeFirestore(seedAcaiteria());
    const token = await emitirToken(db, "cli_perf");
    await assert.rejects(
      () =>
        executarCriacaoPedidoCliente(db, "cli_perf", {
          restauranteId: "acai_1",
          pedidoId: "ped-perf-001",
          mesa: 1,
          mesaToken: token,
          nomeCliente: "Pedro",
          itens: [{ menuItemId: "prato-cozinha-invalido", quantidade: 1 }],
        }),
      /não é permitido na especialização/i
    );

    const perfilPublico = montarPerfilPublicoRestaurante("acai_1", db._store.get("restaurantes/acai_1"));
    assert.strictEqual(perfilPublico.especializacao, "acaiteria");
    assert.strictEqual(perfilPublico.whatsapp, "85999998888");
  });

  await runTest("7. Fase 2: Pedido somente pronto_entrega não cria kds_tickets e nasce pronto", async () => {
    const db = createFakeFirestore(seedAcaiteria());
    const token = await emitirToken(db, "cli_pronto");

    const res = await executarCriacaoPedidoCliente(db, "cli_pronto", {
      restauranteId: "acai_1",
      pedidoId: "ped-agua-001",
      mesa: 1,
      mesaToken: token,
      nomeCliente: "Julia",
      subtotalEsperadoCentavos: 1000,
      itens: [
        { menuItemId: "agua-pronta", quantidade: 2, precoUnitarioEsperadoCentavos: 500 },
      ],
    });

    assert.strictEqual(res.sucesso, true);
    assert.strictEqual(res.idempotente, false);
    assert.strictEqual(res.kdsTicketId, null);
    assert.strictEqual(res.requerProducao, false);
    assert.strictEqual(res.fluxoOperacional, "entrega_direta");

    const pedidoDoc = db._store.get("restaurantes/acai_1/mesas/1/comandas_abertas/cli_pronto/pedidos/ped-agua-001");
    assert.strictEqual(pedidoDoc.status, "pronto");
    assert.strictEqual(pedidoDoc.requerProducao, false);
    assert.strictEqual(pedidoDoc.fluxoOperacional, "entrega_direta");
    assert.strictEqual(db._store.get("restaurantes/acai_1/kds_tickets/ped-agua-001"), undefined);

    // Reenvio idempotente sem kds_ticket não deve falhar
    const retry = await executarCriacaoPedidoCliente(db, "cli_pronto", {
      restauranteId: "acai_1",
      pedidoId: "ped-agua-001",
      mesa: 1,
      mesaToken: token,
      nomeCliente: "Julia",
      subtotalEsperadoCentavos: 1000,
      itens: [
        { menuItemId: "agua-pronta", quantidade: 2, precoUnitarioEsperadoCentavos: 500 },
      ],
    });
    assert.strictEqual(retry.idempotente, true);
    assert.strictEqual(retry.kdsTicketId, null);
    assert.strictEqual(retry.requerProducao, false);

    // Cancelamento sem kds_ticket zera subtotal normalmente
    const canc = await executarCancelarPedido(db, "garcom_1", {}, {
      restauranteId: "acai_1",
      mesa: 1,
      clienteId: "cli_pronto",
      pedidoId: "ped-agua-001",
      motivo: "Troca de pedido",
    });
    assert.strictEqual(canc.sucesso, true);
    assert.strictEqual(canc.subtotalAtualizado, 0);

    // Novo pedido pronto_entrega -> fechar comanda -> liberar mesa sem kds_ticket
    await executarCriacaoPedidoCliente(db, "cli_pronto", {
      restauranteId: "acai_1",
      pedidoId: "ped-agua-002",
      mesa: 1,
      mesaToken: token,
      nomeCliente: "Julia",
      subtotalEsperadoCentavos: 500,
      itens: [
        { menuItemId: "agua-pronta", quantidade: 1, precoUnitarioEsperadoCentavos: 500 },
      ],
    });
    await executarFecharComanda(db, "garcom_1", {}, { restauranteId: "acai_1", mesa: 1, clienteId: "cli_pronto" });
    const lib = await executarLiberarMesa(db, "garcom_1", {}, { restauranteId: "acai_1", mesa: 1, comandasIds: ["cli_pronto"] });
    assert.strictEqual(lib.sucesso, true);
    assert.strictEqual(lib.subtotalTotal, 5);
  });

  await runTest("8. Fase 2: Pedido misto roteia apenas item montável para kds_tickets com tipoEstacao montagem_acai", async () => {
    const db = createFakeFirestore(seedAcaiteria());
    const token = await emitirToken(db, "cli_misto");

    const res = await executarCriacaoPedidoCliente(db, "cli_misto", {
      restauranteId: "acai_1",
      pedidoId: "ped-misto-001",
      mesa: 1,
      mesaToken: token,
      nomeCliente: "Marcos",
      subtotalEsperadoCentavos: 3000,
      itens: [
        {
          menuItemId: "acai-monte",
          quantidade: 1,
          precoUnitarioEsperadoCentavos: 2500,
          modificadores: [
            { grupo: "Tamanho", opcao: "500 ml" },
            { grupo: "Base", opcao: "Açaí Tradicional" },
            { grupo: "Complementos", opcao: "Morango" },
            { grupo: "Adicionais Especiais", opcao: "Nutella" },
          ],
        },
        {
          menuItemId: "agua-pronta",
          quantidade: 1,
          precoUnitarioEsperadoCentavos: 500,
        },
      ],
    });

    assert.strictEqual(res.sucesso, true);
    assert.strictEqual(res.requerProducao, true);
    assert.strictEqual(res.fluxoOperacional, "misto");
    assert.strictEqual(res.kdsTicketId, "ped-misto-001");

    const pedidoDoc = db._store.get("restaurantes/acai_1/mesas/1/comandas_abertas/cli_misto/pedidos/ped-misto-001");
    assert.strictEqual(pedidoDoc.status, "a_fazer");
    assert.strictEqual(pedidoDoc.itens.length, 2);
    assert.strictEqual(pedidoDoc.temItensEntregaDireta, true);
    assert.strictEqual(pedidoDoc.tipoEstacao, "montagem_acai");

    const kdsTicket = db._store.get("restaurantes/acai_1/kds_tickets/ped-misto-001");
    assert.ok(kdsTicket, "Ticket de montagem deve existir para o item montável");
    assert.strictEqual(kdsTicket.tipoEstacao, "montagem_acai");
    assert.strictEqual(kdsTicket.itens.length, 1);
    assert.strictEqual(kdsTicket.itens[0].menuItemId, "acai-monte");
    assert.strictEqual(kdsTicket.itens[0].composicaoSnapshot.tamanho, "500 ml");
    assert.strictEqual(kdsTicket.itens[0].composicaoSnapshot.base, "Açaí Tradicional");
    assert.strictEqual(kdsTicket.itensEntregaDireta.length, 1);
    assert.strictEqual(kdsTicket.itensEntregaDireta[0].menuItemId, "agua-pronta");
  });

  await runTest("9. Fase 2: Lançamento pelo garçom com composição e proteção de preço no servidor", async () => {
    const db = createFakeFirestore(seedAcaiteria());

    const resMontado = await executarLancamentoPedidoGarcom(db, "garcom_1", {}, {
      restauranteId: "acai_1",
      slug: "acai-da-casa",
      pedidoId: "ped-garcom-acai-1",
      mesa: 1,
      clienteId: "cli_garcom_1",
      nomeCliente: "Fernanda",
      subtotalEsperadoCentavos: 2500,
      itens: [
        {
          menuItemId: "acai-monte",
          quantidade: 1,
          precoUnitarioEsperadoCentavos: 2500,
          modificadores: [
            { grupo: "Tamanho", opcao: "500 ml" },
            { grupo: "Base", opcao: "Açaí Tradicional" },
            { grupo: "Complementos", opcao: "Morango" },
            { grupo: "Adicionais Especiais", opcao: "Nutella" },
          ],
        },
      ],
    });
    assert.strictEqual(resMontado.sucesso, true);
    assert.strictEqual(resMontado.kdsTicketId, "ped-garcom-acai-1");
    assert.strictEqual(resMontado.fluxoOperacional, "montagem");
    const kdsGarcom = db._store.get("restaurantes/acai_1/kds_tickets/ped-garcom-acai-1");
    assert.strictEqual(kdsGarcom.tipoEstacao, "montagem_acai");
    assert.strictEqual(kdsGarcom.itens[0].composicaoSnapshot.tamanho, "500 ml");

    // Garçom lançando apenas pronta entrega -> sem kds_ticket + idempotência limpa
    const resAgua = await executarLancamentoPedidoGarcom(db, "garcom_1", {}, {
      restauranteId: "acai_1",
      slug: "acai-da-casa",
      pedidoId: "ped-garcom-agua-1",
      mesa: 1,
      clienteId: "cli_garcom_1",
      nomeCliente: "Fernanda",
      subtotalEsperadoCentavos: 500,
      itens: [{ menuItemId: "agua-pronta", quantidade: 1, precoUnitarioEsperadoCentavos: 500 }],
    });
    assert.strictEqual(resAgua.kdsTicketId, null);
    assert.strictEqual(resAgua.requerProducao, false);
    assert.strictEqual(db._store.get("restaurantes/acai_1/kds_tickets/ped-garcom-agua-1"), undefined);

    const retryAgua = await executarLancamentoPedidoGarcom(db, "garcom_1", {}, {
      restauranteId: "acai_1",
      slug: "acai-da-casa",
      pedidoId: "ped-garcom-agua-1",
      mesa: 1,
      clienteId: "cli_garcom_1",
      nomeCliente: "Fernanda",
      subtotalEsperadoCentavos: 500,
      itens: [{ menuItemId: "agua-pronta", quantidade: 1, precoUnitarioEsperadoCentavos: 500 }],
    });
    assert.strictEqual(retryAgua.idempotente, true);
    assert.strictEqual(retryAgua.kdsTicketId, null);

    // Preço adulterado no lançamento do garçom é rejeitado
    await assert.rejects(
      () =>
        executarLancamentoPedidoGarcom(db, "garcom_1", {}, {
          restauranteId: "acai_1",
          slug: "acai-da-casa",
          pedidoId: "ped-garcom-fraude",
          mesa: 1,
          clienteId: "cli_garcom_1",
          nomeCliente: "Fernanda",
          subtotalEsperadoCentavos: 100,
          itens: [{ menuItemId: "agua-pronta", quantidade: 1, precoUnitarioEsperadoCentavos: 100 }],
        }),
      /divergiu do cardápio oficial/i
    );
  });

  await runTest("10. Fase 2: Regressão de classificação padrão (à la carte -> cozinha)", async () => {
    const r = classificarRoteamentoItensPedido(
      [{ menuItemId: "p1", nome: "Prato", quantidade: 1, perfilOperacional: "preparo_cozinha" }],
      "padrao"
    );
    assert.strictEqual(r.requerProducao, true);
    assert.strictEqual(r.tipoEstacao, "cozinha");
    assert.strictEqual(r.fluxoOperacional, "cozinha");
    assert.strictEqual(r.statusInicialPedido, "a_fazer");
  });

  console.log("\n=================================================");
  console.log(`Relatório Final Composicão & Açaiteria: ${passed} Passaram | ${failed} Falharam`);
  console.log("=================================================");

  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Erro fatal:", err);
  process.exit(1);
});
