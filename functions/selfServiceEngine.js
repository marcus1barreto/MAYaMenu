// functions/selfServiceEngine.js
// Motor puro de normalização e cálculo server-side de lançamentos Self-Service.

const MODALIDADES_SELF_SERVICE = ['peso', 'preco_fixo', 'unidade'];

function padraoCreateError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function sanitizarPreco(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(9999.99, Math.round(num * 100) / 100);
}

function normalizarTaras(rawList) {
  if (!Array.isArray(rawList)) return [];
  const vistas = new Set();
  const res = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const nome = String(item.nome || '').trim().slice(0, 60);
    if (!nome) continue;
    const idRaw = String(item.id || nome)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .slice(0, 40);
    const id = idRaw || `tara_${res.length + 1}`;
    if (vistas.has(id)) continue;
    const taraNum = Number(item.taraGramas);
    const taraGramas =
      Number.isFinite(taraNum) && taraNum >= 0
        ? Math.min(2000, Math.round(taraNum))
        : 0;
    vistas.add(id);
    res.push({ id, nome, taraGramas });
    if (res.length >= 20) break;
  }
  return res;
}

function normalizarConfigSelfService(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const modalidadesRaw = Array.isArray(obj.modalidadesAtivas) ? obj.modalidadesAtivas : [];
  const modalidadesSet = new Set();
  for (const m of modalidadesRaw) {
    const limpa = String(m || '').trim();
    if (MODALIDADES_SELF_SERVICE.includes(limpa)) {
      modalidadesSet.add(limpa);
    }
  }
  const modalidadesAtivas = MODALIDADES_SELF_SERVICE.filter((m) => modalidadesSet.has(m));
  const desc = typeof obj.descricaoBuffet === 'string' ? obj.descricaoBuffet.trim().slice(0, 300) : '';

  return {
    ativo: obj.ativo === true,
    modalidadesAtivas,
    precoKg: sanitizarPreco(obj.precoKg),
    precoFixo: sanitizarPreco(obj.precoFixo),
    precoUnidade: sanitizarPreco(obj.precoUnidade),
    ...(desc ? { descricaoBuffet: desc } : {}),
    tarasRecipientes: normalizarTaras(obj.tarasRecipientes),
    permitirComplementosMenu: obj.permitirComplementosMenu !== false,
  };
}

function calcularLancamentoSelfService(configBruta, input, createError = padraoCreateError) {
  const config = normalizarConfigSelfService(configBruta);
  if (!config.ativo) {
    throw createError('failed-precondition', 'O módulo de Self-Service não está ativo neste estabelecimento.');
  }

  const modalidade = String(input?.modalidade || '').trim();
  if (!MODALIDADES_SELF_SERVICE.includes(modalidade)) {
    throw createError('invalid-argument', 'Modalidade de self-service inválida.');
  }
  if (!config.modalidadesAtivas.includes(modalidade)) {
    throw createError(
      'failed-precondition',
      `A modalidade "${modalidade}" não está habilitada na configuração atual do self-service.`
    );
  }

  let nomeItem = '';
  let quantidade = 1;
  let precoUnitarioCentavos = 0;
  let valorCentavos = 0;
  const snapshotBase = { modalidade };

  if (modalidade === 'peso') {
    const precoKgCentavos = Math.round(config.precoKg * 100);
    if (!Number.isInteger(precoKgCentavos) || precoKgCentavos <= 0) {
      throw createError('failed-precondition', 'Preço por kg não configurado para cobrança por peso.');
    }

    const pesoBrutoG = input?.pesoBrutoG;
    if (typeof pesoBrutoG !== 'number' || !Number.isInteger(pesoBrutoG) || pesoBrutoG < 1 || pesoBrutoG > 50000) {
      throw createError('invalid-argument', 'Peso bruto inválido (informe inteiro entre 1g e 50.000g).');
    }

    let taraG = 0;
    let taraRecipienteNome;
    const taraRecipienteId =
      typeof input?.taraRecipienteId === 'string' ? input.taraRecipienteId.trim() : '';

    if (taraRecipienteId) {
      const recipiente = config.tarasRecipientes.find((t) => t.id === taraRecipienteId);
      if (!recipiente) {
        throw createError('invalid-argument', 'Recipiente de tara selecionado não existe na configuração.');
      }
      taraG = recipiente.taraGramas;
      taraRecipienteNome = recipiente.nome;
    } else if (input?.taraG !== undefined && input?.taraG !== null) {
      if (typeof input.taraG !== 'number' || !Number.isInteger(input.taraG) || input.taraG < 0 || input.taraG > 2000) {
        throw createError('invalid-argument', 'Tara inválida (informe inteiro entre 0g e 2.000g).');
      }
      taraG = input.taraG;
    }

    const pesoLiquidoG = pesoBrutoG - taraG;
    if (!Number.isInteger(pesoLiquidoG) || pesoLiquidoG <= 0) {
      throw createError('invalid-argument', 'Peso líquido deve ser maior que zero após descontar a tara.');
    }

    valorCentavos = Math.round((pesoLiquidoG * precoKgCentavos) / 1000);
    if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0) {
      throw createError('failed-precondition', 'Valor calculado para o peso informado é inválido.');
    }

    nomeItem = `Self-Service por Peso (${pesoLiquidoG}g)`;
    quantidade = 1;
    precoUnitarioCentavos = valorCentavos;
    snapshotBase.pesoBrutoG = pesoBrutoG;
    snapshotBase.taraG = taraG;
    snapshotBase.pesoLiquidoG = pesoLiquidoG;
    if (taraRecipienteNome) snapshotBase.taraRecipienteNome = taraRecipienteNome;
    snapshotBase.precoKgAplicado = precoKgCentavos / 100;
  } else if (modalidade === 'preco_fixo') {
    const precoFixoCentavos = Math.round(config.precoFixo * 100);
    if (!Number.isInteger(precoFixoCentavos) || precoFixoCentavos <= 0) {
      throw createError('failed-precondition', 'Valor do preço fixo não configurado no self-service.');
    }
    const qtd = input?.quantidade === undefined || input?.quantidade === null ? 1 : input.quantidade;
    if (typeof qtd !== 'number' || !Number.isInteger(qtd) || qtd < 1 || qtd > 50) {
      throw createError('invalid-argument', 'Quantidade inválida para preço fixo (1 a 50).');
    }
    quantidade = qtd;
    precoUnitarioCentavos = precoFixoCentavos;
    valorCentavos = precoFixoCentavos * quantidade;
    nomeItem = 'Self-Service Preço Fixo';
    snapshotBase.quantidade = quantidade;
    snapshotBase.precoUnitarioAplicado = precoFixoCentavos / 100;
  } else {
    const precoUnidadeCentavos = Math.round(config.precoUnidade * 100);
    if (!Number.isInteger(precoUnidadeCentavos) || precoUnidadeCentavos <= 0) {
      throw createError('failed-precondition', 'Valor unitário não configurado no self-service.');
    }
    const qtd = input?.quantidade === undefined || input?.quantidade === null ? 1 : input.quantidade;
    if (typeof qtd !== 'number' || !Number.isInteger(qtd) || qtd < 1 || qtd > 99) {
      throw createError('invalid-argument', 'Quantidade inválida para cobrança por unidade (1 a 99).');
    }
    quantidade = qtd;
    precoUnitarioCentavos = precoUnidadeCentavos;
    valorCentavos = precoUnidadeCentavos * quantidade;
    nomeItem = 'Self-Service por Unidade';
    snapshotBase.quantidade = quantidade;
    snapshotBase.precoUnitarioAplicado = precoUnidadeCentavos / 100;
  }

  if (input?.valorEsperadoCentavos !== undefined && input?.valorEsperadoCentavos !== null) {
    if (!Number.isInteger(input.valorEsperadoCentavos) || input.valorEsperadoCentavos < 0) {
      throw createError('invalid-argument', 'Valor esperado informado é inválido.');
    }
    if (input.valorEsperadoCentavos !== valorCentavos) {
      throw createError(
        'failed-precondition',
        'O valor calculado divergiu da regra vigente do self-service. Recalcule e tente novamente.'
      );
    }
  }

  snapshotBase.valorCalculado = valorCentavos / 100;

  return {
    modalidade,
    nomeItem,
    quantidade,
    precoUnitarioCentavos,
    valorCentavos,
    valorReais: Number((valorCentavos / 100).toFixed(2)),
    snapshotBase,
  };
}

module.exports = {
  MODALIDADES_SELF_SERVICE,
  normalizarConfigSelfService,
  calcularLancamentoSelfService,
};
