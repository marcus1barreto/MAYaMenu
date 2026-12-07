const assert = require("assert");
const crypto = require("crypto");
const path = require("path");

process.env.MESA_SESSION_SECRET =
  process.env.MESA_SESSION_SECRET || "segredo-self-service-acaiteria-32-bytes";

const {
  normalizarConfigSelfService,
  calcularLancamentoSelfService,
} = require(path.join(__dirname, "../functions/selfServiceEngine.js"));

const { _internal } = require(path.join(__dirname, "../functions/index.js"));
const {
  executarEmissaoSessaoMesa,
  executarAbrirSessaoSelfService,
  executarLancamentoSelfService,
  executarCriacaoPedidoCliente,
  executarCancelarPedido,
  executarFecharComanda,
  executarLiberarMesa,
  assinarCodigoComandaSelfService,
  decodificarEVerificarCodigoComandaQr,
  montarPerfilPublicoRestaurante,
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

function hashQr(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

function seedSelfServiceAcaiteria() {
  return {
    "restaurantes/acai_ss": {
      nome: "Açaí Self-Service",
      slug: "acai-self",
      ownerId: "owner_ss",
      especializacao: "acaiteria",
      plano: "pro",
      maxMesas: 10,
      suspenso: false,
      configuracoes: {
        taxaServico: 10,
        selfService: {
          ativo: true,
          modalidadesAtivas: ["peso", "preco_fixo", "unidade"],
          precoKg: 60.0,
          precoFixo: 25.0,
          precoUnidade: 12.0,
          descricaoBuffet: "Monte no buffet e pese na balança.",
          tarasRecipientes: [
            { id: "copo_300", nome: "Copo 300ml", taraGramas: 15 },
            { id: "tigela_m", nome: "Tigela Média", taraGramas: 40 },
          ],
          permitirComplementosMenu: true,
        },
      },
    },
    "restaurantes/acai_ss/equipe/garcom_ss": {
      uid: "garcom_ss",
      nome: "Carlos Conferente",
      role: "garcom",
      ativo: true,
    },
    "restaurantes/acai_ss/equipe/cozinha_ss": {
      uid: "cozinha_ss",
      nome: "Operador Montagem",
      role: "cozinha",
      ativo: true,
    },
    "restaurantes/acai_ss/mesas/1": {
      numero: 1,
      ativa: true,
      statusEstrutural: "livre",
      qrVersao: 1,
      qrCredencialHash: hashQr("qr-ss-mesa-1-segredo"),
    },
    "restaurantes/acai_ss/cardapio/agua_500": {
      nome: "Água Mineral 500ml",
      precoBase: 5.0,
      ativo: true,
      perfilOperacional: "pronto_entrega",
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

  console.log("=================================================");
  console.log("Iniciando Testes Unitários — Self-Service Açaiteria (Fase 3)");
  console.log("=================================================\n");

  await runTest("1. Motor puro: cálculo por peso com tara em centavos, preço fixo, unidade e rejeições", async () => {
    const cfg = seedSelfServiceAcaiteria()["restaurantes/acai_ss"].configuracoes.selfService;

    // 440g bruto - 40g tara tigela_m = 400g líquido * R$ 60/kg = R$ 24,00 (2400 centavos)
    const peso = calcularLancamentoSelfService(cfg, {
      modalidade: "peso",
      pesoBrutoG: 440,
      taraRecipienteId: "tigela_m",
      valorEsperadoCentavos: 2400,
    });
    assert.strictEqual(peso.valorCentavos, 2400);
    assert.strictEqual(peso.snapshotBase.pesoLiquidoG, 400);
    assert.strictEqual(peso.snapshotBase.taraG, 40);
    assert.strictEqual(peso.snapshotBase.taraRecipienteNome, "Tigela Média");

    // Preço fixo x2 = R$ 50,00
    const fixo = calcularLancamentoSelfService(cfg, {
      modalidade: "preco_fixo",
      quantidade: 2,
    });
    assert.strictEqual(fixo.valorCentavos, 5000);

    // Unidade x3 = R$ 36,00
    const un = calcularLancamentoSelfService(cfg, {
      modalidade: "unidade",
      quantidade: 3,
    });
    assert.strictEqual(un.valorCentavos, 3600);

    // Tara >= peso bruto rejeitada
    assert.throws(
      () =>
        calcularLancamentoSelfService(cfg, {
          modalidade: "peso",
          pesoBrutoG: 30,
          taraRecipienteId: "tigela_m",
        }),
      /Peso líquido deve ser maior que zero/i
    );

    // Modalidade não habilitada rejeitada
    assert.throws(
      () =>
        calcularLancamentoSelfService(
          { ...cfg, modalidadesAtivas: ["unidade"] },
          { modalidade: "peso", pesoBrutoG: 300 }
        ),
      /não está habilitada/i
    );

    // Valor esperado adulterado rejeitado
    assert.throws(
      () =>
        calcularLancamentoSelfService(cfg, {
          modalidade: "peso",
          pesoBrutoG: 440,
          taraRecipienteId: "tigela_m",
          valorEsperadoCentavos: 100,
        }),
      /divergiu da regra vigente/i
    );
  });

  await runTest("2. Abertura de sessão e QR assinado da comanda (HMAC + anti cross-tenant)", async () => {
    const db = createFakeFirestore(seedSelfServiceAcaiteria());
    const sessao = await executarAbrirSessaoSelfService(db, "cli_ss_1", {
      restauranteId: "acai_ss",
      mesa: 1,
      qrCredencial: "qr-ss-mesa-1-segredo",
      nomeCliente: "Helena",
    });

    assert.strictEqual(sessao.sucesso, true);
    assert.strictEqual(sessao.mesa, 1);
    assert.ok(sessao.comandaQrCodigo.startsWith("MAYACMD1.acai_ss.1.cli_ss_1."));

    const comandaCriada = db._store.get("restaurantes/acai_ss/mesas/1/comandas_abertas/cli_ss_1");
    assert.strictEqual(comandaCriada.status, "pedindo");
    assert.strictEqual(comandaCriada.subtotal, 0);
    assert.strictEqual(comandaCriada.tipoSessao, "self_service");

    const verificado = decodificarEVerificarCodigoComandaQr(sessao.comandaQrCodigo, "acai_ss");
    assert.strictEqual(verificado.clienteId, "cli_ss_1");

    // Bloqueia QR de outro tenant
    assert.throws(
      () => decodificarEVerificarCodigoComandaQr(sessao.comandaQrCodigo, "outro_rest"),
      /outro estabelecimento/i
    );

    // Bloqueia assinatura adulterada
    const partes = sessao.comandaQrCodigo.split(".");
    partes[5] = "0".repeat(64);
    assert.throws(
      () => decodificarEVerificarCodigoComandaQr(partes.join("."), "acai_ss"),
      /Assinatura do QR da comanda inválida/i
    );

    // Bloqueia abertura com QR físico da mesa errado
    await assert.rejects(
      () =>
        executarAbrirSessaoSelfService(db, "cli_ss_inv", {
          restauranteId: "acai_ss",
          mesa: 1,
          qrCredencial: "qr-errado-1234567890",
          nomeCliente: "Invasor",
        }),
      /inválida/i
    );
  });

  await runTest("3. Lançamento conferido (zero KDS, RBAC estrito, idempotência e eventos_auditoria)", async () => {
    const db = createFakeFirestore(seedSelfServiceAcaiteria());
    const sessao = await executarAbrirSessaoSelfService(db, "cli_ss_2", {
      restauranteId: "acai_ss",
      mesa: 1,
      qrCredencial: "qr-ss-mesa-1-segredo",
      nomeCliente: "Lucas",
    });

    // Cliente comum não pode lançar self-service
    await assert.rejects(
      () =>
        executarLancamentoSelfService(db, "cli_ss_2", {}, {
          restauranteId: "acai_ss",
          pedidoId: "ss_ped_hack_1",
          comandaQrCodigo: sessao.comandaQrCodigo,
          modalidade: "peso",
          pesoBrutoG: 500,
        }),
      /sem vínculo operacional autorizado/i
    );

    // Operador de cozinha não pode lançar self-service
    await assert.rejects(
      () =>
        executarLancamentoSelfService(db, "cozinha_ss", {}, {
          restauranteId: "acai_ss",
          pedidoId: "ss_ped_coz_1",
          comandaQrCodigo: sessao.comandaQrCodigo,
          modalidade: "peso",
          pesoBrutoG: 500,
        }),
      /sem permissão/i
    );

    // Garçom autorizado lança 515g bruto - 15g copo_300 = 500g líquido = R$ 30,00
    const res1 = await executarLancamentoSelfService(db, "garcom_ss", {}, {
      restauranteId: "acai_ss",
      pedidoId: "ss_ped_ok_01",
      comandaQrCodigo: sessao.comandaQrCodigo,
      modalidade: "peso",
      pesoBrutoG: 515,
      taraRecipienteId: "copo_300",
      valorEsperadoCentavos: 3000,
    });
    assert.strictEqual(res1.sucesso, true);
    assert.strictEqual(res1.kdsTicketId, null);
    assert.strictEqual(res1.requerProducao, false);
    assert.strictEqual(res1.valorLancado, 30);
    assert.strictEqual(res1.subtotalComanda, 30);

    // Zero kds_tickets criado!
    const kdsTickets = [...db._store.keys()].filter((k) => k.includes("/kds_tickets/"));
    assert.strictEqual(kdsTickets.length, 0);

    // Trilha append-only criada com autor real (Carlos Conferente)
    const auditDoc = db._store.get("restaurantes/acai_ss/eventos_auditoria/ss_ss_ped_ok_01");
    assert.ok(auditDoc);
    assert.strictEqual(auditDoc.tipo, "self_service_lancamento");
    assert.strictEqual(auditDoc.operadorUid, "garcom_ss");
    assert.strictEqual(auditDoc.operadorNome, "Carlos Conferente");
    assert.strictEqual(auditDoc.valorCentavos, 3000);

    // Reenvio idempotente não duplica subtotal
    const resRetry = await executarLancamentoSelfService(db, "garcom_ss", {}, {
      restauranteId: "acai_ss",
      pedidoId: "ss_ped_ok_01",
      comandaQrCodigo: sessao.comandaQrCodigo,
      modalidade: "peso",
      pesoBrutoG: 515,
      taraRecipienteId: "copo_300",
      valorEsperadoCentavos: 3000,
    });
    assert.strictEqual(resRetry.idempotente, true);
    assert.strictEqual(db._store.get("restaurantes/acai_ss/mesas/1/comandas_abertas/cli_ss_2").subtotal, 30);

    // Reuso de pedidoId com payload diferente rejeitado
    await assert.rejects(
      () =>
        executarLancamentoSelfService(db, "garcom_ss", {}, {
          restauranteId: "acai_ss",
          pedidoId: "ss_ped_ok_01",
          comandaQrCodigo: sessao.comandaQrCodigo,
          modalidade: "peso",
          pesoBrutoG: 700,
          taraRecipienteId: "copo_300",
        }),
      /outro conteúdo ou comanda/i
    );
  });

  await runTest("4. Híbrido (Self-Service + água no menu) na mesma comanda e fechamento/liberação no caixa", async () => {
    const db = createFakeFirestore(seedSelfServiceAcaiteria());
    const sessao = await executarAbrirSessaoSelfService(db, "cli_hibrido", {
      restauranteId: "acai_ss",
      mesa: 1,
      qrCredencial: "qr-ss-mesa-1-segredo",
      nomeCliente: "Beatriz",
    });

    // Self-service por peso (250g líquido -> R$ 15,00) + unidade (R$ 12,00)
    await executarLancamentoSelfService(db, "garcom_ss", {}, {
      restauranteId: "acai_ss",
      pedidoId: "ss_hib_peso_1",
      comandaQrCodigo: sessao.comandaQrCodigo,
      modalidade: "peso",
      pesoBrutoG: 250,
      taraG: 0,
    });
    await executarLancamentoSelfService(db, "garcom_ss", {}, {
      restauranteId: "acai_ss",
      pedidoId: "ss_hib_unid_1",
      comandaQrCodigo: sessao.comandaQrCodigo,
      modalidade: "unidade",
      quantidade: 1,
    });

    // Complemento do cardápio pedido pelo cliente (Água Mineral R$ 5,00) na mesma comanda
    await executarCriacaoPedidoCliente(db, "cli_hibrido", {
      restauranteId: "acai_ss",
      pedidoId: "ped_hib_agua_1",
      mesa: 1,
      mesaToken: sessao.mesaToken,
      nomeCliente: "Beatriz",
      subtotalEsperadoCentavos: 500,
      itens: [{ menuItemId: "agua_500", quantidade: 1, precoUnitarioEsperadoCentavos: 500 }],
    });

    const comanda = db._store.get("restaurantes/acai_ss/mesas/1/comandas_abertas/cli_hibrido");
    assert.strictEqual(comanda.subtotal, 32); // 15 + 12 + 5

    // Fechamento no caixa consolida tudo (32 + 10% taxa = 35.20 -> 3520 centavos)
    const fech = await executarFecharComanda(db, "garcom_ss", {}, {
      restauranteId: "acai_ss",
      mesa: 1,
      clienteId: "cli_hibrido",
    });
    assert.strictEqual(fech.sucesso, true);
    assert.strictEqual(fech.valorCentavos, 3520);

    // Liberação preserva selfServiceSnapshot no histórico
    const lib = await executarLiberarMesa(db, "garcom_ss", {}, {
      restauranteId: "acai_ss",
      mesa: 1,
      comandasIds: ["cli_hibrido"],
    });
    const hist = db._store.get(`restaurantes/acai_ss/historico_sessoes_mesas/${lib.historicoId}`);
    assert.strictEqual(hist.subtotalTotal, 32);
    const pedPesoSnap = hist.pedidosSnapshot.find((p) => p.id === "ss_hib_peso_1");
    assert.ok(pedPesoSnap.selfServiceSnapshot);
    assert.strictEqual(pedPesoSnap.selfServiceSnapshot.pesoLiquidoG, 250);
    assert.strictEqual(pedPesoSnap.lancadoPorNome, "Carlos Conferente");
  });

  await runTest("5. Reabertura controlada de conta_pedida, correção atômica e cancelamento auditado", async () => {
    const db = createFakeFirestore(seedSelfServiceAcaiteria());
    const sessao = await executarAbrirSessaoSelfService(db, "cli_audit", {
      restauranteId: "acai_ss",
      mesa: 1,
      qrCredencial: "qr-ss-mesa-1-segredo",
      nomeCliente: "Rafael",
    });

    await executarLancamentoSelfService(db, "garcom_ss", {}, {
      restauranteId: "acai_ss",
      pedidoId: "ss_orig_001",
      comandaQrCodigo: sessao.comandaQrCodigo,
      modalidade: "peso",
      pesoBrutoG: 500,
      taraG: 0,
    }); // R$ 30,00

    // Simula cliente tendo solicitado conta
    const cPath = "restaurantes/acai_ss/mesas/1/comandas_abertas/cli_audit";
    db._store.set(cPath, { ...db._store.get(cPath), status: "conta_pedida" });

    // Sem flag explícita de reabertura -> bloqueia
    await assert.rejects(
      () =>
        executarLancamentoSelfService(db, "garcom_ss", {}, {
          restauranteId: "acai_ss",
          pedidoId: "ss_corr_002",
          comandaQrCodigo: sessao.comandaQrCodigo,
          modalidade: "peso",
          pesoBrutoG: 400,
          taraG: 0,
          corrigindoPedidoId: "ss_orig_001",
          motivoCorrecao: "Descontou tara depois",
        }),
      /solicitou fechamento/i
    );

    // Com reabrirSeContaPedida: true -> corrige atomicamente (marca original cancelado e grava novo = R$ 24,00)
    const corr = await executarLancamentoSelfService(db, "garcom_ss", {}, {
      restauranteId: "acai_ss",
      pedidoId: "ss_corr_002",
      comandaQrCodigo: sessao.comandaQrCodigo,
      modalidade: "peso",
      pesoBrutoG: 400,
      taraG: 0,
      corrigindoPedidoId: "ss_orig_001",
      motivoCorrecao: "Re-pesagem sem tampa",
      reabrirSeContaPedida: true,
    });
    assert.strictEqual(corr.subtotalComanda, 24);
    const origDoc = db._store.get(`${cPath}/pedidos/ss_orig_001`);
    assert.strictEqual(origDoc.status, "cancelado");
    assert.strictEqual(origDoc.substituidoPorPedidoId, "ss_corr_002");
    assert.strictEqual(origDoc.motivoCancelamento, "Re-pesagem sem tampa");
    const auditCorr = db._store.get("restaurantes/acai_ss/eventos_auditoria/ss_ss_corr_002");
    assert.strictEqual(auditCorr.tipo, "self_service_correcao");
    assert.strictEqual(auditCorr.reaberturaContaPedida, true);

    // Cozinha não pode cancelar lançamento self-service
    await assert.rejects(
      () =>
        executarCancelarPedido(db, "cozinha_ss", {}, {
          restauranteId: "acai_ss",
          mesa: 1,
          clienteId: "cli_audit",
          pedidoId: "ss_corr_002",
          motivo: "Tentativa indevida",
        }),
      /cozinha não pode cancelar lançamentos de self-service/i
    );

    // Cancelamento self-service exige motivo >= 3 chars
    await assert.rejects(
      () =>
        executarCancelarPedido(db, "garcom_ss", {}, {
          restauranteId: "acai_ss",
          mesa: 1,
          clienteId: "cli_audit",
          pedidoId: "ss_corr_002",
          motivo: "ok",
        }),
      /motivo do cancelamento/i
    );

    // Cancelamento autorizado de self-service (mesmo já 'entregue') zera subtotal e grava auditoria
    const canc = await executarCancelarPedido(db, "garcom_ss", {}, {
      restauranteId: "acai_ss",
      mesa: 1,
      clienteId: "cli_audit",
      pedidoId: "ss_corr_002",
      motivo: "Cliente desistiu da sobremesa",
    });
    assert.strictEqual(canc.subtotalAtualizado, 0);
    const auditCanc = db._store.get("restaurantes/acai_ss/eventos_auditoria/ss_canc_ss_corr_002");
    assert.strictEqual(auditCanc.tipo, "self_service_cancelamento");
    assert.strictEqual(auditCanc.operadorNome, "Carlos Conferente");
  });

  await runTest("6. Espelho público preserva configuracoes.selfService sem vazar campos privados", async () => {
    const restData = seedSelfServiceAcaiteria()["restaurantes/acai_ss"];
    const pub = montarPerfilPublicoRestaurante("acai_ss", restData);
    assert.ok(pub.configuracoes.selfService);
    assert.strictEqual(pub.configuracoes.selfService.ativo, true);
    assert.strictEqual(pub.configuracoes.selfService.precoKg, 60);
    assert.strictEqual(pub.configuracoes.selfService.tarasRecipientes.length, 2);
    assert.strictEqual(pub.ownerId, undefined);

    const signed = assinarCodigoComandaSelfService("acai_ss", "1", "cli_x", Date.now() + 60000);
    assert.ok(signed.startsWith("MAYACMD1.acai_ss.1.cli_x."));
    const norm = normalizarConfigSelfService(null);
    assert.strictEqual(norm.ativo, false);
  });

  console.log("\n=================================================");
  console.log(`Relatório Final Self-Service Açaiteria: ${passed} Passaram | ${failed} Falharam`);
  console.log("=================================================");

  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Erro fatal:", err);
  process.exit(1);
});
