// functions/composicaoEngine.js
// Motor puro de composição/montagem de produtos e precificação em centavos inteiros.
// Compartilhável entre especializações (ex.: Açaiteria, futuro Sorveteria).

function defaultToCentavos(valor, rotulo = 'Valor') {
  const num = Number(valor);
  if (typeof valor !== 'number' || !Number.isFinite(num) || num < 0) {
    const err = new Error(`${rotulo} inválido.`);
    err.code = 'failed-precondition';
    throw err;
  }
  return Math.round(num * 100);
}

function defaultCreateError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function lerOpcaoGlobal(opcoesGlobaisMap, opcaoGlobalId) {
  if (!opcoesGlobaisMap || !opcaoGlobalId) return null;
  if (typeof opcoesGlobaisMap.get === 'function') {
    return opcoesGlobaisMap.get(opcaoGlobalId) || null;
  }
  return opcoesGlobaisMap[opcaoGlobalId] || null;
}

/**
 * Resolve as opções de um grupo aplicando disponibilidade e defaults da biblioteca global.
 * Mantém compatibilidade total quando opcoesGlobaisMap não é informado.
 */
function resolverOpcoesEfetivasGrupo(grupo, opcoesGlobaisMap = null) {
  const opcoes = Array.isArray(grupo?.opcoes) ? grupo.opcoes : [];
  const temMapaGlobal = opcoesGlobaisMap !== null && opcoesGlobaisMap !== undefined;

  return opcoes.map((op) => {
    const opcaoGlobalId = op?.opcaoGlobalId ? String(op.opcaoGlobalId).trim() : '';
    const globalOp = opcaoGlobalId && temMapaGlobal ? lerOpcaoGlobal(opcoesGlobaisMap, opcaoGlobalId) : null;

    let ativoEfetivo = op?.ativo !== false;
    if (opcaoGlobalId && temMapaGlobal) {
      if (!globalOp) {
        ativoEfetivo = false;
      } else if (globalOp.ativo === false) {
        ativoEfetivo = false;
      }
    }

    const nome = String(op?.nome || globalOp?.nome || '').trim();
    const precoRaw =
      op?.precoAdicional !== undefined && op?.precoAdicional !== null
        ? op.precoAdicional
        : globalOp?.precoAdicionalPadrao !== undefined && globalOp?.precoAdicionalPadrao !== null
        ? globalOp.precoAdicionalPadrao
        : 0;

    return {
      ...op,
      ...(opcaoGlobalId ? { opcaoGlobalId } : {}),
      nome,
      precoAdicional: precoRaw,
      descricao: op?.descricao ?? globalOp?.descricao,
      fotoUrl: op?.fotoUrl ?? globalOp?.fotoUrl,
      ativoEfetivo,
    };
  });
}

function normalizarChavesOpcao(op) {
  const chaves = new Set();
  if (op?.id) chaves.add(String(op.id).trim().toLowerCase());
  if (op?.opcaoGlobalId) chaves.add(String(op.opcaoGlobalId).trim().toLowerCase());
  if (op?.nome) chaves.add(String(op.nome).trim().toLowerCase());
  return chaves;
}

function obterLimitesEfetivosGrupo(grupo, regraBase, tamanhoSelecionado) {
  let minEff = regraBase.minReq;
  let maxEff = regraBase.maxReq;
  let inclusosEff = regraBase.inclusosGratis;

  if (tamanhoSelecionado && grupo?.limitesPorTamanho && typeof grupo.limitesPorTamanho === 'object') {
    const porId = tamanhoSelecionado.id ? grupo.limitesPorTamanho[String(tamanhoSelecionado.id).trim()] : undefined;
    const porNome = tamanhoSelecionado.nome ? grupo.limitesPorTamanho[String(tamanhoSelecionado.nome).trim()] : undefined;
    const override = porId || porNome;
    if (override && typeof override === 'object') {
      if (override.minimo !== undefined && override.minimo !== null) {
        minEff = Math.max(0, Number(override.minimo) || 0);
      }
      if (override.maximo !== undefined && override.maximo !== null) {
        maxEff = Math.max(1, Number(override.maximo) || 1);
      }
      if (override.inclusosGratis !== undefined && override.inclusosGratis !== null) {
        inclusosEff = Math.max(0, Number(override.inclusosGratis) || 0);
      }
    }
  }

  return { minEff, maxEff, inclusosEff };
}

/**
 * Valida modificadores enviados contra a definição oficial de grupoModificadores no servidor
 * (incluindo biblioteca global, limites por tamanho, disponibilidade por opção, repetição,
 * cota de incluídos/excedentes, incompatibilidades e pré-requisitos).
 */
function validarECalcularComposicaoServidor(
  modificadoresCliente,
  grupoModificadoresServidor,
  opcoesGlobaisMap = null,
  helpers = {}
) {
  const createError = typeof helpers.createError === 'function' ? helpers.createError : defaultCreateError;
  const toCentavosSeguro =
    typeof helpers.toCentavosSeguro === 'function' ? helpers.toCentavosSeguro : defaultToCentavos;

  const grupos = Array.isArray(grupoModificadoresServidor) ? grupoModificadoresServidor : [];
  const listaCliente = Array.isArray(modificadoresCliente) ? modificadoresCliente : [];

  // 1. Valida integridade estrutural do catálogo de grupos e opções no servidor
  const nomesGruposVistos = new Set();
  const idsGruposVistos = new Set();
  const regrasPorGrupo = new Map();
  const opcoesEfetivasPorGrupo = new Map();

  for (const g of grupos) {
    const nomeGrupo = String(g?.nome || '').trim();
    const idGrupo = g?.id ? String(g.id).trim() : '';
    const chaveGrupo = nomeGrupo || idGrupo;

    if (!chaveGrupo) {
      throw createError(
        'failed-precondition',
        'Configuração de grupo de modificadores sem identificador no cardápio.'
      );
    }
    if (nomeGrupo && nomesGruposVistos.has(nomeGrupo)) {
      throw createError(
        'failed-precondition',
        `Grupo de modificadores duplicado no cardápio: "${nomeGrupo}".`
      );
    }
    if (idGrupo && idsGruposVistos.has(idGrupo)) {
      throw createError(
        'failed-precondition',
        `Identificador de grupo duplicado no cardápio: "${idGrupo}".`
      );
    }
    if (nomeGrupo) nomesGruposVistos.add(nomeGrupo);
    if (idGrupo) idsGruposVistos.add(idGrupo);

    let minReq = 0;
    if (g?.minimo !== undefined && g?.minimo !== null) {
      if (typeof g.minimo !== 'number' || !Number.isInteger(g.minimo) || g.minimo < 0) {
        throw createError(
          'failed-precondition',
          `Configuração de mínimo inválida no grupo "${chaveGrupo}".`
        );
      }
      minReq = g.minimo;
    }
    if (g?.obrigatorio) {
      minReq = Math.max(1, minReq);
    }

    let maxReq = null;
    if (g?.maximo !== undefined && g?.maximo !== null) {
      if (typeof g.maximo !== 'number' || !Number.isInteger(g.maximo) || g.maximo < 1) {
        throw createError(
          'failed-precondition',
          `Configuração de máximo inválida no grupo "${chaveGrupo}".`
        );
      }
      maxReq = g.maximo;
    }

    if (maxReq !== null && minReq > maxReq) {
      throw createError(
        'failed-precondition',
        `Configuração inconsistente (mínimo maior que máximo) no grupo "${chaveGrupo}".`
      );
    }

    let inclusosGratis = 0;
    if (g?.inclusosGratis !== undefined && g?.inclusosGratis !== null) {
      if (typeof g.inclusosGratis !== 'number' || !Number.isInteger(g.inclusosGratis) || g.inclusosGratis < 0) {
        throw createError(
          'failed-precondition',
          `Configuração de incluídos inválida no grupo "${chaveGrupo}".`
        );
      }
      inclusosGratis = g.inclusosGratis;
    }

    const opcoesEfetivas = resolverOpcoesEfetivasGrupo(g, opcoesGlobaisMap);
    const nomesOpcoesVistos = new Set();
    const idsOpcoesVistos = new Set();
    for (const op of opcoesEfetivas) {
      const nomeOp = String(op?.nome || '').trim();
      const idOp = op?.id ? String(op.id).trim() : '';
      if (!nomeOp && !idOp) {
        throw createError(
          'failed-precondition',
          `Opção sem identificador no grupo "${chaveGrupo}".`
        );
      }
      if (nomeOp && nomesOpcoesVistos.has(nomeOp)) {
        throw createError(
          'failed-precondition',
          `Opção duplicada "${nomeOp}" no grupo "${chaveGrupo}".`
        );
      }
      if (idOp && idsOpcoesVistos.has(idOp)) {
        throw createError(
          'failed-precondition',
          `Identificador de opção duplicado "${idOp}" no grupo "${chaveGrupo}".`
        );
      }
      if (op?.maxQuantidade !== undefined && op?.maxQuantidade !== null) {
        if (typeof op.maxQuantidade !== 'number' || !Number.isInteger(op.maxQuantidade) || op.maxQuantidade < 1) {
          throw createError(
            'failed-precondition',
            `Configuração de quantidade máxima inválida na opção "${nomeOp || idOp}" do grupo "${chaveGrupo}".`
          );
        }
      }
      if (nomeOp) nomesOpcoesVistos.add(nomeOp);
      if (idOp) idsOpcoesVistos.add(idOp);
    }

    regrasPorGrupo.set(chaveGrupo, {
      grupo: g,
      chaveGrupo,
      idGrupo: idGrupo || undefined,
      papel: g?.papel || undefined,
      minReq,
      maxReq,
      inclusosGratis,
      permiteRepeticao: Boolean(g?.permiteRepeticao || g?.permitirDuplicadas),
    });
    opcoesEfetivasPorGrupo.set(chaveGrupo, opcoesEfetivas);
  }

  // 2. Normaliza e valida seleções individuais enviadas pelo cliente
  const selecoesPorGrupo = new Map(); // chaveGrupo -> Map(chaveOpcao -> { opcaoServer, quantidade })
  const contagemPorGrupo = new Map();
  let tamanhoSelecionado = null;

  for (const mod of listaCliente) {
    const grupoNome = String(mod?.grupo || '').trim();
    const opcaoNome = String(mod?.opcao || '').trim();
    if (!grupoNome || !opcaoNome) {
      throw createError('invalid-argument', 'Modificador inválido no pedido.');
    }

    let qtdMod = 1;
    if (mod?.quantidade !== undefined && mod?.quantidade !== null) {
      if (
        typeof mod.quantidade !== 'number' ||
        !Number.isInteger(mod.quantidade) ||
        mod.quantidade < 1 ||
        mod.quantidade > 99
      ) {
        throw createError('invalid-argument', 'Quantidade inválida para opção de modificador.');
      }
      qtdMod = mod.quantidade;
    }

    const grupoServer = grupos.find(
      (g) => String(g?.nome || '').trim() === grupoNome || (g?.id && String(g.id).trim() === grupoNome)
    );
    if (!grupoServer) {
      throw createError('invalid-argument', `Grupo de modificadores inválido: ${grupoNome}.`);
    }

    const chaveGrupo = String(grupoServer.nome || grupoServer.id).trim();
    const opcoesEfetivas = opcoesEfetivasPorGrupo.get(chaveGrupo) || [];
    const opcaoServer = opcoesEfetivas.find(
      (o) => String(o?.nome || '').trim() === opcaoNome || (o?.id && String(o.id).trim() === opcaoNome)
    );
    if (!opcaoServer) {
      throw createError(
        'invalid-argument',
        `Opção de modificador inválida (${opcaoNome}) no grupo ${grupoNome}.`
      );
    }

    if (opcaoServer.ativoEfetivo === false) {
      throw createError(
        'failed-precondition',
        `A opção "${opcaoServer.nome || opcaoNome}" está indisponível no momento.`
      );
    }

    const chaveOpcao = String(opcaoServer.nome || opcaoServer.id).trim();
    const regraGrupo = regrasPorGrupo.get(chaveGrupo);

    if (!selecoesPorGrupo.has(chaveGrupo)) {
      selecoesPorGrupo.set(chaveGrupo, new Map());
    }
    const mapaOpcoes = selecoesPorGrupo.get(chaveGrupo);
    const existente = mapaOpcoes.get(chaveOpcao);
    const novaQtdOpcao = (existente ? existente.quantidade : 0) + qtdMod;

    if (novaQtdOpcao > 1 && !regraGrupo?.permiteRepeticao) {
      throw createError(
        'invalid-argument',
        `Opção "${chaveOpcao}" não pode ser selecionada mais de uma vez no grupo "${chaveGrupo}".`
      );
    }

    if (
      opcaoServer.maxQuantidade !== undefined &&
      opcaoServer.maxQuantidade !== null &&
      novaQtdOpcao > opcaoServer.maxQuantidade
    ) {
      throw createError(
        'invalid-argument',
        `A opção "${opcaoServer.nome || chaveOpcao}" permite no máximo ${opcaoServer.maxQuantidade} unidade(s).`
      );
    }

    mapaOpcoes.set(chaveOpcao, {
      opcaoServer,
      quantidade: novaQtdOpcao,
      grupoNomeOriginal: String(grupoServer.nome || grupoNome),
    });
    contagemPorGrupo.set(chaveGrupo, (contagemPorGrupo.get(chaveGrupo) || 0) + qtdMod);

    if (grupoServer.papel === 'tamanho' && !tamanhoSelecionado) {
      tamanhoSelecionado = {
        id: opcaoServer.id ? String(opcaoServer.id).trim() : '',
        nome: String(opcaoServer.nome || chaveOpcao).trim(),
      };
    }
  }

  // 3. Valida incompatibilidades e pré-requisitos entre todas as opções selecionadas
  const todasChavesSelecionadas = new Set();
  const todasSelecoes = [];
  for (const mapaOpcoes of selecoesPorGrupo.values()) {
    for (const entry of mapaOpcoes.values()) {
      const chaves = normalizarChavesOpcao(entry.opcaoServer);
      chaves.forEach((c) => todasChavesSelecionadas.add(c));
      todasSelecoes.push({ ...entry, chaves });
    }
  }

  for (const sel of todasSelecoes) {
    const op = sel.opcaoServer;
    if (Array.isArray(op.incompativelCom) && op.incompativelCom.length > 0) {
      for (const conflitoRaw of op.incompativelCom) {
        const conflitoNorm = String(conflitoRaw || '').trim().toLowerCase();
        if (!conflitoNorm) continue;
        if (todasChavesSelecionadas.has(conflitoNorm) && !sel.chaves.has(conflitoNorm)) {
          throw createError(
            'invalid-argument',
            `Combinação incompatível: "${op.nome}" não pode ser combinado com "${conflitoRaw}".`
          );
        }
      }
    }

    if (Array.isArray(op.requerOpcao) && op.requerOpcao.length > 0) {
      const temRequisito = op.requerOpcao.some((reqRaw) => {
        const reqNorm = String(reqRaw || '').trim().toLowerCase();
        return reqNorm && todasChavesSelecionadas.has(reqNorm);
      });
      if (!temRequisito) {
        throw createError(
          'invalid-argument',
          `A opção "${op.nome}" exige selecionar uma opção compatível antes.`
        );
      }
    }
  }

  // 4. Valida limites efetivos (incluindo limitesPorTamanho) e calcula preços em centavos inteiros
  const modificadoresValidados = [];
  let somaAdicionaisCentavos = 0;
  const composicaoSnapshot = {
    incluidos: [],
    adicionaisPagos: [],
    outros: [],
  };

  for (const [chaveGrupo, regra] of regrasPorGrupo.entries()) {
    const { minEff, maxEff, inclusosEff } = obterLimitesEfetivosGrupo(
      regra.grupo,
      regra,
      tamanhoSelecionado
    );

    if (maxEff !== null && minEff > maxEff) {
      throw createError(
        'failed-precondition',
        `Configuração inconsistente (mínimo maior que máximo) no grupo "${chaveGrupo}".`
      );
    }

    const qtdGrupo = contagemPorGrupo.get(chaveGrupo) || 0;
    if (qtdGrupo < minEff) {
      throw createError(
        'invalid-argument',
        `Seleção obrigatória incompleta no grupo "${chaveGrupo}".`
      );
    }
    if (maxEff !== null && qtdGrupo > maxEff) {
      throw createError(
        'invalid-argument',
        `Quantidade máxima excedida no grupo "${chaveGrupo}".`
      );
    }

    const mapaOpcoes = selecoesPorGrupo.get(chaveGrupo);
    if (!mapaOpcoes) continue;

    let gratisRestantes = inclusosEff || 0;
    const precoExcedenteCentavos =
      regra.grupo.precoExcedente !== undefined && regra.grupo.precoExcedente !== null
        ? toCentavosSeguro(regra.grupo.precoExcedente, 'Preço excedente')
        : 0;

    for (const entry of mapaOpcoes.values()) {
      const op = entry.opcaoServer;
      const qtd = entry.quantidade;
      const precoRaw = op.precoAdicional === undefined ? 0 : op.precoAdicional;
      const precoOpCentavos = toCentavosSeguro(precoRaw, 'Preço de adicional');
      const nomeOpcao = String(op.nome || op.id || '');
      const rotuloGrupo = String(regra.grupo.nome || entry.grupoNomeOriginal);

      const registrarLinha = (qtdLinha, precoUnitCentavos, incluidoNoPreco) => {
        somaAdicionaisCentavos += precoUnitCentavos * qtdLinha;
        const itemMod = {
          grupo: rotuloGrupo,
          opcao: nomeOpcao,
          precoAdicional: precoUnitCentavos / 100,
          ...(regra.idGrupo ? { grupoId: regra.idGrupo } : {}),
          ...(regra.papel ? { papel: regra.papel } : {}),
          ...(op.id ? { opcaoId: String(op.id) } : {}),
          ...(op.opcaoGlobalId ? { opcaoGlobalId: String(op.opcaoGlobalId) } : {}),
          ...(qtdLinha > 1 ? { quantidade: qtdLinha } : {}),
          ...(inclusosEff > 0 || regra.papel ? { incluidoNoPreco } : {}),
        };
        modificadoresValidados.push(itemMod);

        if (regra.papel === 'tamanho' && !composicaoSnapshot.tamanho) {
          composicaoSnapshot.tamanho = nomeOpcao;
        } else if (regra.papel === 'base' && !composicaoSnapshot.base) {
          composicaoSnapshot.base = nomeOpcao;
        } else if (regra.papel === 'complemento_incluido') {
          if (incluidoNoPreco && precoUnitCentavos === 0) {
            composicaoSnapshot.incluidos.push(qtdLinha > 1 ? `${qtdLinha}x ${nomeOpcao}` : nomeOpcao);
          } else {
            composicaoSnapshot.adicionaisPagos.push({
              nome: nomeOpcao,
              quantidade: qtdLinha,
              precoUnitario: precoUnitCentavos / 100,
            });
          }
        } else if (regra.papel === 'adicional_pago') {
          composicaoSnapshot.adicionaisPagos.push({
            nome: nomeOpcao,
            quantidade: qtdLinha,
            precoUnitario: precoUnitCentavos / 100,
          });
        } else if (regra.papel !== 'tamanho' && regra.papel !== 'base') {
          composicaoSnapshot.outros.push({
            grupo: rotuloGrupo,
            opcao: nomeOpcao,
            quantidade: qtdLinha,
            precoUnitario: precoUnitCentavos / 100,
          });
        }
      };

      const elegivelCotaGratis =
        inclusosEff > 0 && (regra.papel === 'complemento_incluido' || precoOpCentavos === 0);

      if (elegivelCotaGratis) {
        const qtdGratis = Math.min(qtd, gratisRestantes);
        gratisRestantes -= qtdGratis;
        const qtdPaga = qtd - qtdGratis;
        const unitExcedenteCentavos = precoOpCentavos > 0 ? precoOpCentavos : precoExcedenteCentavos;

        if (qtdGratis > 0) {
          registrarLinha(qtdGratis, 0, true);
        }
        if (qtdPaga > 0) {
          registrarLinha(qtdPaga, unitExcedenteCentavos, unitExcedenteCentavos === 0);
        }
      } else {
        registrarLinha(qtd, precoOpCentavos, precoOpCentavos === 0);
      }
    }
  }

  return {
    modificadoresValidados,
    somaAdicionaisCentavos,
    composicaoSnapshot,
  };
}

module.exports = {
  resolverOpcoesEfetivasGrupo,
  obterLimitesEfetivosGrupo,
  validarECalcularComposicaoServidor,
};
