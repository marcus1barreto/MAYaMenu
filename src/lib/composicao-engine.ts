// src/lib/composicao-engine.ts
// Lógica pura de composição/montagem no cliente (espelha functions/composicaoEngine.js)
// para estimativa em tempo real, validação visual e preparação de snapshot.

import type {
  GrupoModificador,
  LimiteGrupoPorTamanho,
  ModificadorSelecionadoPedido,
  OpcaoComposicaoGlobal,
  OpcaoModificador,
} from "@/types";

export interface OpcaoEfetiva extends OpcaoModificador {
  ativoEfetivo: boolean;
}

export type SelecoesComposicao = Record<string, Record<string, number>>;

export function construirMapaOpcoesGlobais(
  lista?: OpcaoComposicaoGlobal[] | null
): Map<string, OpcaoComposicaoGlobal> {
  const mapa = new Map<string, OpcaoComposicaoGlobal>();
  if (!Array.isArray(lista)) return mapa;
  for (const op of lista) {
    if (op?.id) mapa.set(op.id, op);
  }
  return mapa;
}

export function resolverOpcaoComBiblioteca(
  opcao: OpcaoModificador,
  mapaGlobais?: Map<string, OpcaoComposicaoGlobal>
): OpcaoEfetiva {
  const globalId = opcao.opcaoGlobalId?.trim() || "";
  const bibliotecaTemItens = Boolean(mapaGlobais && mapaGlobais.size > 0);
  const globalOp = globalId && mapaGlobais ? mapaGlobais.get(globalId) : undefined;

  let ativoEfetivo = opcao.ativo !== false;
  if (globalId && mapaGlobais) {
    if (globalOp) {
      if (globalOp.ativo === false) {
        ativoEfetivo = false;
      }
    } else if (bibliotecaTemItens) {
      ativoEfetivo = false;
    }
  }

  return {
    ...opcao,
    ...(globalId ? { opcaoGlobalId: globalId } : {}),
    nome: String(opcao.nome || globalOp?.nome || "").trim(),
    precoAdicional:
      opcao.precoAdicional !== undefined && opcao.precoAdicional !== null
        ? Number(opcao.precoAdicional) || 0
        : Number(globalOp?.precoAdicionalPadrao ?? 0) || 0,
    descricao: opcao.descricao ?? globalOp?.descricao,
    fotoUrl: opcao.fotoUrl ?? globalOp?.fotoUrl,
    ativoEfetivo,
  };
}

export function resolverTamanhoSelecionado(
  grupos: GrupoModificador[] | undefined,
  selecoes: SelecoesComposicao
): { id: string; nome: string } | null {
  if (!Array.isArray(grupos)) return null;
  const grupoTamanho = grupos.find((g) => g.papel === "tamanho");
  if (!grupoTamanho) return null;

  const mapSel = selecoes[grupoTamanho.nome] || {};
  const primeiroNome = Object.keys(mapSel).find((k) => (mapSel[k] || 0) > 0);
  if (!primeiroNome) return null;

  const opt = grupoTamanho.opcoes.find(
    (o) => o.nome === primeiroNome || o.id === primeiroNome
  );
  return {
    id: String(opt?.id || "").trim(),
    nome: String(opt?.nome || primeiroNome).trim(),
  };
}

export function obterLimitesEfetivosGrupo(
  grupo: GrupoModificador,
  tamanhoSelecionado: { id: string; nome: string } | null
): { minimo: number; maximo: number; inclusosGratis: number } {
  let minimo = Math.max(
    0,
    grupo.minimo ?? (grupo.obrigatorio ? 1 : 0)
  );
  let maximo = Math.max(1, minimo, grupo.maximo ?? 1);
  let inclusosGratis = Math.max(0, grupo.inclusosGratis ?? 0);

  if (tamanhoSelecionado && grupo.limitesPorTamanho) {
    const porId: LimiteGrupoPorTamanho | undefined = tamanhoSelecionado.id
      ? grupo.limitesPorTamanho[tamanhoSelecionado.id]
      : undefined;
    const porNome: LimiteGrupoPorTamanho | undefined = tamanhoSelecionado.nome
      ? grupo.limitesPorTamanho[tamanhoSelecionado.nome]
      : undefined;
    const override = porId || porNome;
    if (override) {
      if (override.minimo !== undefined) minimo = Math.max(0, override.minimo);
      if (override.maximo !== undefined) maximo = Math.max(1, override.maximo);
      if (override.inclusosGratis !== undefined) {
        inclusosGratis = Math.max(0, override.inclusosGratis);
      }
      if (maximo < minimo) maximo = minimo;
    }
  }

  return { minimo, maximo, inclusosGratis };
}

export function contarTotalGrupo(mapGrupo?: Record<string, number>): number {
  if (!mapGrupo) return 0;
  return Object.values(mapGrupo).reduce((acc, q) => acc + (q > 0 ? q : 0), 0);
}

export function coletarChavesSelecionadas(
  grupos: GrupoModificador[] | undefined,
  selecoes: SelecoesComposicao,
  mapaGlobais?: Map<string, OpcaoComposicaoGlobal>
): Set<string> {
  const chaves = new Set<string>();
  if (!Array.isArray(grupos)) return chaves;

  for (const g of grupos) {
    const mapSel = selecoes[g.nome] || {};
    for (const [nomeOp, qtd] of Object.entries(mapSel)) {
      if ((qtd || 0) <= 0) continue;
      const opt = g.opcoes.find((o) => o.nome === nomeOp || o.id === nomeOp);
      if (!opt) continue;
      const efetiva = resolverOpcaoComBiblioteca(opt, mapaGlobais);
      if (efetiva.id) chaves.add(efetiva.id.trim().toLowerCase());
      if (efetiva.opcaoGlobalId) chaves.add(efetiva.opcaoGlobalId.trim().toLowerCase());
      if (efetiva.nome) chaves.add(efetiva.nome.trim().toLowerCase());
    }
  }
  return chaves;
}

export function verificarBloqueioOpcao(
  opcao: OpcaoEfetiva,
  selecionadaNoGrupo: boolean,
  chavesSelecionadasGlobal: Set<string>
): string | null {
  if (opcao.ativoEfetivo === false) {
    return "Indisponível no momento";
  }
  if (selecionadaNoGrupo) return null;

  const proprias = new Set<string>();
  if (opcao.id) proprias.add(opcao.id.trim().toLowerCase());
  if (opcao.opcaoGlobalId) proprias.add(opcao.opcaoGlobalId.trim().toLowerCase());
  if (opcao.nome) proprias.add(opcao.nome.trim().toLowerCase());

  if (Array.isArray(opcao.incompativelCom)) {
    for (const raw of opcao.incompativelCom) {
      const norm = String(raw || "").trim().toLowerCase();
      if (norm && chavesSelecionadasGlobal.has(norm) && !proprias.has(norm)) {
        return `Incompatível com ${raw}`;
      }
    }
  }

  if (Array.isArray(opcao.requerOpcao) && opcao.requerOpcao.length > 0) {
    const ok = opcao.requerOpcao.some((raw) => {
      const norm = String(raw || "").trim().toLowerCase();
      return Boolean(norm && chavesSelecionadasGlobal.has(norm));
    });
    if (!ok) {
      return `Requer ${opcao.requerOpcao[0]}`;
    }
  }

  return null;
}

export function calcularComposicaoCliente(
  precoBase: number,
  grupos: GrupoModificador[] | undefined,
  selecoes: SelecoesComposicao,
  mapaGlobais?: Map<string, OpcaoComposicaoGlobal>
): {
  valorUnitarioFinal: number;
  somaAdicionaisCentavos: number;
  modificadores: ModificadorSelecionadoPedido[];
  valido: boolean;
} {
  const baseCentavos = Math.max(0, Math.round((Number(precoBase) || 0) * 100));
  const listaGrupos = Array.isArray(grupos) ? grupos : [];
  const tamanhoSel = resolverTamanhoSelecionado(listaGrupos, selecoes);
  const chavesSelecionadas = coletarChavesSelecionadas(listaGrupos, selecoes, mapaGlobais);

  let somaAdicionaisCentavos = 0;
  let valido = true;
  const modificadores: ModificadorSelecionadoPedido[] = [];

  for (const grupo of listaGrupos) {
    const { minimo, maximo, inclusosGratis } = obterLimitesEfetivosGrupo(
      grupo,
      tamanhoSel
    );
    const mapGrupo = selecoes[grupo.nome] || {};
    const totalGrupo = contarTotalGrupo(mapGrupo);

    if (totalGrupo < minimo || totalGrupo > maximo) {
      valido = false;
    }

    let gratisRestantes = inclusosGratis;
    const precoExcedenteCentavos = Math.max(
      0,
      Math.round((Number(grupo.precoExcedente) || 0) * 100)
    );

    for (const [nomeOp, qtd] of Object.entries(mapGrupo)) {
      if ((qtd || 0) <= 0) continue;
      const optBruta = grupo.opcoes.find((o) => o.nome === nomeOp || o.id === nomeOp);
      if (!optBruta) continue;
      const opt = resolverOpcaoComBiblioteca(optBruta, mapaGlobais);

      if (opt.ativoEfetivo === false) valido = false;
      const bloqueio = verificarBloqueioOpcao(opt, false, chavesSelecionadas);
      if (bloqueio) valido = false;

      const precoOpCentavos = Math.max(0, Math.round((Number(opt.precoAdicional) || 0) * 100));
      const elegivelCota =
        inclusosGratis > 0 && (grupo.papel === "complemento_incluido" || precoOpCentavos === 0);

      const pushLinha = (qtdLinha: number, unitCentavos: number, incluido: boolean) => {
        somaAdicionaisCentavos += unitCentavos * qtdLinha;
        modificadores.push({
          grupo: grupo.nome,
          opcao: opt.nome,
          precoAdicional: unitCentavos / 100,
          ...(grupo.id ? { grupoId: grupo.id } : {}),
          ...(grupo.papel ? { papel: grupo.papel } : {}),
          ...(opt.id ? { opcaoId: opt.id } : {}),
          ...(opt.opcaoGlobalId ? { opcaoGlobalId: opt.opcaoGlobalId } : {}),
          ...(qtdLinha > 1 ? { quantidade: qtdLinha } : {}),
          ...(inclusosGratis > 0 || grupo.papel ? { incluidoNoPreco: incluido } : {}),
        });
      };

      if (elegivelCota) {
        const qtdGratis = Math.min(qtd, gratisRestantes);
        gratisRestantes -= qtdGratis;
        const qtdPaga = qtd - qtdGratis;
        const unitExc = precoOpCentavos > 0 ? precoOpCentavos : precoExcedenteCentavos;
        if (qtdGratis > 0) pushLinha(qtdGratis, 0, true);
        if (qtdPaga > 0) pushLinha(qtdPaga, unitExc, unitExc === 0);
      } else {
        pushLinha(qtd, precoOpCentavos, precoOpCentavos === 0);
      }
    }
  }

  return {
    valorUnitarioFinal: (baseCentavos + somaAdicionaisCentavos) / 100,
    somaAdicionaisCentavos,
    modificadores,
    valido,
  };
}
