// src/lib/especializacoes.ts
// Registro declarativo das especializações do MAYaMenu.
// Regra de ouro: zero dependências de Mesa, Garçom ou Comanda.

import type {
  EspecializacaoId,
  PerfilOperacionalProduto,
} from "@/types";

export const ESPECIALIZACOES_VALIDAS: readonly EspecializacaoId[] = [
  "padrao",
  "acaiteria",
] as const;

export const PERFIS_OPERACIONAIS_VALIDOS: readonly PerfilOperacionalProduto[] = [
  "pronto_entrega",
  "montado_especializacao",
  "preparo_cozinha",
  "complementar_direto",
] as const;

export interface ConfigEspecializacao {
  id: EspecializacaoId;
  nome: string;
  descricaoCurta: string;
  permiteCozinhaGenerica: boolean;
  permiteMontagemEspecializada: boolean;
  perfisOperacionaisPermitidos: readonly PerfilOperacionalProduto[];
  perfilOperacionalPadrao: PerfilOperacionalProduto;
  categoriasSugeridas: readonly string[];
}

export const ESPECIALIZACOES: Record<EspecializacaoId, ConfigEspecializacao> = {
  padrao: {
    id: "padrao",
    nome: "Cardápio Geral",
    descricaoCurta: "Operação padrão de restaurante, bar, lanchonete ou café.",
    permiteCozinhaGenerica: true,
    permiteMontagemEspecializada: true,
    perfisOperacionaisPermitidos: [
      "preparo_cozinha",
      "pronto_entrega",
      "montado_especializacao",
      "complementar_direto",
    ],
    perfilOperacionalPadrao: "preparo_cozinha",
    categoriasSugeridas: [
      "Entradas",
      "Pratos Principais",
      "Bebidas",
      "Sobremesas",
      "Combos",
    ],
  },
  acaiteria: {
    id: "acaiteria",
    nome: "MAYaMenu Açaiteria",
    descricaoCurta:
      "Operação especializada com montagem configurável, itens prontos e complementares, sem produção genérica de cozinha.",
    permiteCozinhaGenerica: false,
    permiteMontagemEspecializada: true,
    perfisOperacionaisPermitidos: [
      "montado_especializacao",
      "pronto_entrega",
      "complementar_direto",
    ],
    perfilOperacionalPadrao: "montado_especializacao",
    categoriasSugeridas: [
      "Açaís Montados",
      "Açaís Especiais",
      "Cremes e Bases",
      "Sobremesas Prontas",
      "Bebidas",
      "Complementares",
    ],
  },
};

export const ROTULOS_PERFIL_OPERACIONAL: Record<
  PerfilOperacionalProduto,
  { titulo: string; resumo: string }
> = {
  montado_especializacao: {
    titulo: "Montado sob demanda",
    resumo: "Usa o motor de composição e segue para a estação de montagem.",
  },
  pronto_entrega: {
    titulo: "Pronto para entrega",
    resumo: "Entrega direta sem passar por preparo de cozinha ou montagem.",
  },
  complementar_direto: {
    titulo: "Complementar direto",
    resumo: "Item adicional pronto para lançamento direto na comanda.",
  },
  preparo_cozinha: {
    titulo: "Preparo em cozinha",
    resumo: "Fluxo de produção em cozinha (disponível fora da Açaiteria).",
  },
};

export function normalizarEspecializacao(raw: unknown): EspecializacaoId {
  if (raw === "acaiteria") return "acaiteria";
  return "padrao";
}

export function obterConfigEspecializacao(raw: unknown): ConfigEspecializacao {
  return ESPECIALIZACOES[normalizarEspecializacao(raw)];
}

export function validarPerfilOperacionalParaEspecializacao(
  especializacao: unknown,
  perfil: unknown
): { valido: boolean; perfilEfetivo: PerfilOperacionalProduto; erro?: string } {
  const config = obterConfigEspecializacao(especializacao);
  if (perfil === undefined || perfil === null || perfil === "") {
    return {
      valido: true,
      perfilEfetivo: config.perfilOperacionalPadrao,
    };
  }
  const perfilStr = String(perfil).trim() as PerfilOperacionalProduto;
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

export function resolverPerfilOperacionalItem(
  especializacao: unknown,
  perfil: unknown
): PerfilOperacionalProduto {
  const res = validarPerfilOperacionalParaEspecializacao(especializacao, perfil);
  return res.perfilEfetivo;
}
