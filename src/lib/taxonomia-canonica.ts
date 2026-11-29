// src/lib/taxonomia-canonica.ts
// Semente silenciosa de taxonomia gastronômica canônica, localização (UF/município)
// e resolução de feature flags de módulos do tenant.
// Regra de ouro: zero dependências de Mesa, Garçom ou Comanda.

import type { TenantModulos } from "@/types";

export const CATEGORIAS_CANONICAS = [
  "entradas",
  "pratos_principais",
  "massas",
  "pizzas",
  "lanches",
  "carnes_grelhados",
  "peixes_frutos_mar",
  "saladas_saudaveis",
  "porcoes_petiscos",
  "acompanhamentos",
  "bebidas_nao_alcoolicas",
  "bebidas_alcoolicas",
  "cafeteria_padaria",
  "sobremesas",
  "combos_promocoes",
  "adicionais",
  "outros",
] as const;

export type CategoriaCanonica = (typeof CATEGORIAS_CANONICAS)[number];

const CATEGORIAS_CANONICAS_SET = new Set<string>(CATEGORIAS_CANONICAS);

export const UFS_BRASIL = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export type UfBrasil = (typeof UFS_BRASIL)[number];

const UFS_SET = new Set<string>(UFS_BRASIL);

export const DEFAULT_TENANT_MODULOS: TenantModulos = {
  // Núcleo Operacional (Core)
  cardapioDigital: true,
  pedidosMesaKds: true,

  // Camada de Inteligência (Azure)
  importadorIa: true,
  helpContextualIa: true,
  traducaoContextual: false,
  copilotoFechamento: false,

  // Camada de Engenharia Gastronômica (Modular — desligada por padrão)
  laboratorioChef: false,
  nutricaoAlergenicos: false,
  controleEstoque: false,

  // Governança de Dados
  compartilharTelemetriaAnonima: false,
};

export function resolverTenantModulos(
  parcial?: Partial<TenantModulos> | null
): TenantModulos {
  if (!parcial || typeof parcial !== "object") {
    return { ...DEFAULT_TENANT_MODULOS };
  }
  return {
    cardapioDigital: parcial.cardapioDigital ?? DEFAULT_TENANT_MODULOS.cardapioDigital,
    pedidosMesaKds: parcial.pedidosMesaKds ?? DEFAULT_TENANT_MODULOS.pedidosMesaKds,
    importadorIa: parcial.importadorIa ?? DEFAULT_TENANT_MODULOS.importadorIa,
    helpContextualIa: parcial.helpContextualIa ?? DEFAULT_TENANT_MODULOS.helpContextualIa,
    traducaoContextual:
      parcial.traducaoContextual ?? DEFAULT_TENANT_MODULOS.traducaoContextual,
    copilotoFechamento:
      parcial.copilotoFechamento ?? DEFAULT_TENANT_MODULOS.copilotoFechamento,
    laboratorioChef: parcial.laboratorioChef ?? DEFAULT_TENANT_MODULOS.laboratorioChef,
    nutricaoAlergenicos:
      parcial.nutricaoAlergenicos ?? DEFAULT_TENANT_MODULOS.nutricaoAlergenicos,
    controleEstoque: parcial.controleEstoque ?? DEFAULT_TENANT_MODULOS.controleEstoque,
    compartilharTelemetriaAnonima:
      parcial.compartilharTelemetriaAnonima ??
      DEFAULT_TENANT_MODULOS.compartilharTelemetriaAnonima,
  };
}

export function normalizarUf(valor?: string | null): UfBrasil | undefined {
  if (typeof valor !== "string") return undefined;
  const limpo = valor.trim().toUpperCase();
  return UFS_SET.has(limpo) ? (limpo as UfBrasil) : undefined;
}

export function normalizarMunicipio(valor?: string | null): string | undefined {
  if (typeof valor !== "string") return undefined;
  const limpo = valor.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!limpo) return undefined;

  const conectivos = new Set(["de", "da", "do", "das", "dos", "e"]);
  return limpo
    .split(" ")
    .map((parte, idx) => {
      const lower = parte.toLowerCase();
      if (idx > 0 && conectivos.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function normalizarParaBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function normalizarCategoriaCanonica(
  valor?: string | null
): CategoriaCanonica | undefined {
  if (typeof valor !== "string") return undefined;
  const limpo = normalizarParaBusca(valor).replace(/[\s-]+/g, "_");
  return CATEGORIAS_CANONICAS_SET.has(limpo)
    ? (limpo as CategoriaCanonica)
    : undefined;
}

/**
 * Infere uma categoria canônica determinística a partir do nome da categoria
 * e/ou nome do item quando a IA ou um cadastro manual não informar explicitamente.
 */
export function inferirCategoriaCanonica(
  categoriaRaw?: string | null,
  nomeItemRaw?: string | null
): CategoriaCanonica {
  const direta = normalizarCategoriaCanonica(categoriaRaw);
  if (direta) return direta;

  const base = normalizarParaBusca(`${categoriaRaw || ""} ${nomeItemRaw || ""}`);
  if (!base) return "outros";

  if (/\b(pizza|pizzas|calzone|esfiha|esfirra)\b/.test(base)) return "pizzas";
  if (
    /\b(massa|massas|macarrao|espaguete|spaghetti|lasanha|nhoque|gnocchi|ravioli|fettuccine|talharim|penne|rondelli|canelone|risoto|risotto|pasta)\b/.test(
      base
    )
  ) {
    return "massas";
  }
  if (
    /\b(hamburguer|hamburger|burger|burgers|lanche|lanches|sanduiche|sanduiches|x-?burguer|x-?salada|x-?bacon|hot\s*dog|cachorro\s*quente|wrap|beirute|bauru)\b/.test(
      base
    )
  ) {
    return "lanches";
  }
  if (
    /\b(cerveja|cervejas|chopp|chope|vinho|vinhos|drink|drinks|coquetel|coqueteis|caipirinha|gin|whisky|vodka|cachaca|espumante|destilado|alcoolic)\b/.test(
      base
    )
  ) {
    return "bebidas_alcoolicas";
  }
  if (
    /\b(bebida|bebidas|refrigerante|refrigerantes|suco|sucos|agua|aguas|cha|chas|limonada|soda|energetico|h2oh|coca|guarana|fanta|sprite|pepsi|tonic|tonica)\b/.test(
      base
    )
  ) {
    return "bebidas_nao_alcoolicas";
  }
  if (
    /\b(sobremesa|sobremesas|doce|doces|sorvete|sorvetes|gelato|pudim|torta|bolo|brownie|petit\s*gateau|mousse|acai|milk\s*shake|milkshake|churros|pav[e]|tiramisu)\b/.test(
      base
    )
  ) {
    return "sobremesas";
  }
  if (
    /\b(cafe|cafes|cafeteria|cappuccino|espresso|expresso|padaria|pao\s*de\s*queijo|croissant|torrada|tapioca|cuscuz|omelete|cafe\s*da\s*manha)\b/.test(
      base
    )
  ) {
    return "cafeteria_padaria";
  }
  if (
    /\b(peixe|peixes|frutos\s*do\s*mar|camarao|salmao|tilapia|bacalhau|polvo|lula|marisco|sushi|sashimi|temaki|poke|ceviche)\b/.test(
      base
    )
  ) {
    return "peixes_frutos_mar";
  }
  if (
    /\b(carne|carnes|churrasco|grelhado|grelhados|picanha|alcatra|file\s*mignon|contrafile|costela|bife|parmegiana|frango|espetinho|espeto)\b/.test(
      base
    )
  ) {
    return "carnes_grelhados";
  }
  if (
    /\b(salada|saladas|fit|fitness|saudavel|saudaveis|bowl|bowls|vegano|vegetariano|low\s*carb|detox)\b/.test(
      base
    )
  ) {
    return "saladas_saudaveis";
  }
  if (
    /\b(porcao|porcoes|petisco|petiscos|tira\s*gosto|batata\s*frita|fritas|mandioca|polenta|pastel|pasteis|bolinho|coxinha|iscas|torresmo|aperitivo|aperitivos)\b/.test(
      base
    )
  ) {
    return "porcoes_petiscos";
  }
  if (
    /\b(entrada|entradas|couvert|antepasto|bruschetta|carpaccio|caldo|caldos|sopa|sopas)\b/.test(
      base
    )
  ) {
    return "entradas";
  }
  if (
    /\b(combo|combos|promocao|promocoes|kit|kits|oferta|ofertas|executivo|prato\s*do\s*dia)\b/.test(
      base
    )
  ) {
    return "combos_promocoes";
  }
  if (
    /\b(adicional|adicionais|acrescimo|acrescimos|extra|extras|molho|molhos|borda)\b/.test(
      base
    )
  ) {
    return "adicionais";
  }
  if (
    /\b(acompanhamento|acompanhamentos|guarnicao|guarnicoes|arroz|feijao|farofa|pure|vinagrete)\b/.test(
      base
    )
  ) {
    return "acompanhamentos";
  }
  if (
    /\b(prato|pratos|principal|principais|refeicao|refeicoes|almoco|jantar|pf|comercial)\b/.test(
      base
    )
  ) {
    return "pratos_principais";
  }

  return "outros";
}
