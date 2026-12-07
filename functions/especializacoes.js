// functions/especializacoes.js
// Espelho CommonJS do registro declarativo de especializações (usado nas Cloud Functions e testes Node).

const ESPECIALIZACOES_VALIDAS = ['padrao', 'acaiteria'];

const PERFIS_OPERACIONAIS_VALIDOS = [
  'pronto_entrega',
  'montado_especializacao',
  'preparo_cozinha',
  'complementar_direto',
];

const ESPECIALIZACOES = {
  padrao: {
    id: 'padrao',
    nome: 'Cardápio Geral',
    descricaoCurta: 'Operação padrão de restaurante, bar, lanchonete ou café.',
    permiteCozinhaGenerica: true,
    permiteMontagemEspecializada: true,
    perfisOperacionaisPermitidos: [
      'preparo_cozinha',
      'pronto_entrega',
      'montado_especializacao',
      'complementar_direto',
    ],
    perfilOperacionalPadrao: 'preparo_cozinha',
    categoriasSugeridas: ['Entradas', 'Pratos Principais', 'Bebidas', 'Sobremesas', 'Combos'],
  },
  acaiteria: {
    id: 'acaiteria',
    nome: 'MAYaMenu Açaiteria',
    descricaoCurta:
      'Operação especializada com montagem configurável, itens prontos e complementares, sem produção genérica de cozinha.',
    permiteCozinhaGenerica: false,
    permiteMontagemEspecializada: true,
    perfisOperacionaisPermitidos: [
      'montado_especializacao',
      'pronto_entrega',
      'complementar_direto',
    ],
    perfilOperacionalPadrao: 'montado_especializacao',
    categoriasSugeridas: [
      'Açaís Montados',
      'Açaís Especiais',
      'Cremes e Bases',
      'Sobremesas Prontas',
      'Bebidas',
      'Complementares',
    ],
  },
};

const ROTULOS_PERFIL_OPERACIONAL = {
  montado_especializacao: {
    titulo: 'Montado sob demanda',
    resumo: 'Usa o motor de composição e segue para a estação de montagem.',
  },
  pronto_entrega: {
    titulo: 'Pronto para entrega',
    resumo: 'Entrega direta sem passar por preparo de cozinha ou montagem.',
  },
  complementar_direto: {
    titulo: 'Complementar direto',
    resumo: 'Item adicional pronto para lançamento direto na comanda.',
  },
  preparo_cozinha: {
    titulo: 'Preparo em cozinha',
    resumo: 'Fluxo de produção em cozinha (disponível fora da Açaiteria).',
  },
};

function normalizarEspecializacao(raw) {
  if (raw === 'acaiteria') return 'acaiteria';
  return 'padrao';
}

function obterConfigEspecializacao(raw) {
  return ESPECIALIZACOES[normalizarEspecializacao(raw)];
}

function validarPerfilOperacionalParaEspecializacao(especializacao, perfil) {
  const config = obterConfigEspecializacao(especializacao);
  if (perfil === undefined || perfil === null || perfil === '') {
    return {
      valido: true,
      perfilEfetivo: config.perfilOperacionalPadrao,
    };
  }
  const perfilStr = String(perfil).trim();
  if (!PERFIS_OPERACIONAIS_VALIDOS.includes(perfilStr)) {
    return {
      valido: false,
      perfilEfetivo: config.perfilOperacionalPadrao,
      erro: `Perfil operacional inválido: "${perfilStr}".`,
    };
  }
  if (!config.perfisOperacionaisPermitidos.includes(perfilStr)) {
    return {
      valido: false,
      perfilEfetivo: config.perfilOperacionalPadrao,
      erro: `O perfil operacional "${perfilStr}" não é permitido na especialização "${config.nome}".`,
    };
  }
  return {
    valido: true,
    perfilEfetivo: perfilStr,
  };
}

function resolverPerfilOperacionalItem(especializacao, perfil) {
  const res = validarPerfilOperacionalParaEspecializacao(especializacao, perfil);
  return res.perfilEfetivo;
}

module.exports = {
  ESPECIALIZACOES_VALIDAS,
  PERFIS_OPERACIONAIS_VALIDOS,
  ESPECIALIZACOES,
  ROTULOS_PERFIL_OPERACIONAL,
  normalizarEspecializacao,
  obterConfigEspecializacao,
  validarPerfilOperacionalParaEspecializacao,
  resolverPerfilOperacionalItem,
};
