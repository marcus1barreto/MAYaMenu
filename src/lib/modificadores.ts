// src/lib/modificadores.ts
// Normaliza grupos de modificadores vindos do Firestore (ou do mock) para o formato estrito
// `GrupoModificador` (minimo/maximo sempre definidos) preservando regras ricas de composição.

import type { GrupoModificador, MenuItem, OpcaoModificador } from "@/types";
import {
  inferirCategoriaCanonica,
  normalizarCategoriaCanonica,
} from "@/lib/taxonomia-canonica";

/** Formato aceito na leitura: campos legados e ausências são tolerados. */
type GrupoModificadorBruto = Partial<Omit<GrupoModificador, "opcoes">> & {
  maxEscolhas?: number; // campo legado, substituído por `maximo`
  permitirDuplicadas?: boolean; // sinônimo legado de permiteRepeticao
  opcoes?: Partial<OpcaoModificador>[];
};

function normalizarOpcaoModificador(o: Partial<OpcaoModificador>): OpcaoModificador {
  const opcao: OpcaoModificador = {
    ...(o.id ? { id: o.id } : {}),
    nome: o.nome ?? "",
    precoAdicional: Number(o.precoAdicional) || 0,
  };
  if (o.ativo !== undefined) opcao.ativo = o.ativo !== false;
  if (typeof o.ordem === "number" && Number.isFinite(o.ordem)) opcao.ordem = o.ordem;
  if (typeof o.descricao === "string" && o.descricao.trim()) opcao.descricao = o.descricao.trim();
  if (typeof o.fotoUrl === "string" && o.fotoUrl.trim()) opcao.fotoUrl = o.fotoUrl.trim();
  if (typeof o.maxQuantidade === "number" && Number.isInteger(o.maxQuantidade) && o.maxQuantidade >= 1) {
    opcao.maxQuantidade = o.maxQuantidade;
  }
  if (typeof o.opcaoGlobalId === "string" && o.opcaoGlobalId.trim()) {
    opcao.opcaoGlobalId = o.opcaoGlobalId.trim();
  }
  if (Array.isArray(o.incompativelCom) && o.incompativelCom.length > 0) {
    opcao.incompativelCom = o.incompativelCom.map((v) => String(v || "").trim()).filter(Boolean);
  }
  if (Array.isArray(o.requerOpcao) && o.requerOpcao.length > 0) {
    opcao.requerOpcao = o.requerOpcao.map((v) => String(v || "").trim()).filter(Boolean);
  }
  return opcao;
}

export function normalizarGrupoModificador(bruto: GrupoModificadorBruto): GrupoModificador {
  const obrigatorio = !!bruto.obrigatorio;
  const minimo = Math.max(0, bruto.minimo ?? (obrigatorio ? 1 : 0));
  const maximo = Math.max(1, minimo, bruto.maximo ?? bruto.maxEscolhas ?? 1);

  const opcoesNormalizadas = (bruto.opcoes ?? []).map(normalizarOpcaoModificador);
  const temOrdemOpcoes = opcoesNormalizadas.some((o) => typeof o.ordem === "number");
  if (temOrdemOpcoes) {
    opcoesNormalizadas.sort((a, b) => (a.ordem ?? 9999) - (b.ordem ?? 9999));
  }

  const grupo: GrupoModificador = {
    nome: bruto.nome ?? "",
    obrigatorio,
    minimo,
    maximo,
    opcoes: opcoesNormalizadas,
  };

  if (bruto.id) grupo.id = bruto.id;
  if (bruto.papel) grupo.papel = bruto.papel;
  if (typeof bruto.ordem === "number" && Number.isFinite(bruto.ordem)) grupo.ordem = bruto.ordem;
  if (bruto.permiteRepeticao || bruto.permitirDuplicadas) grupo.permiteRepeticao = true;
  if (typeof bruto.inclusosGratis === "number" && bruto.inclusosGratis >= 0) {
    grupo.inclusosGratis = Math.floor(bruto.inclusosGratis);
  }
  if (typeof bruto.precoExcedente === "number" && bruto.precoExcedente >= 0) {
    grupo.precoExcedente = bruto.precoExcedente;
  }
  if (bruto.limitesPorTamanho && typeof bruto.limitesPorTamanho === "object") {
    grupo.limitesPorTamanho = bruto.limitesPorTamanho;
  }

  return grupo;
}

/** Normaliza os grupos de modificadores e garante a categoriaCanonica interna de um prato. */
export function normalizarItemCardapio(item: MenuItem): MenuItem {
  const categoriaCanonica =
    normalizarCategoriaCanonica(item.categoriaCanonica) ??
    inferirCategoriaCanonica(item.categoria, item.nome);

  const grupos = item.grupoModificadores
    ? item.grupoModificadores.map(normalizarGrupoModificador)
    : undefined;
  if (grupos && grupos.some((g) => typeof g.ordem === "number")) {
    grupos.sort((a, b) => (a.ordem ?? 9999) - (b.ordem ?? 9999));
  }

  return {
    ...item,
    categoriaCanonica,
    ...(item.perfilOperacional ? { perfilOperacional: item.perfilOperacional } : {}),
    ...(grupos ? { grupoModificadores: grupos } : {}),
  };
}
