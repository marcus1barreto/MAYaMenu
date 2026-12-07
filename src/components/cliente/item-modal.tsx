"use client";

import { useState, useMemo } from "react";
import Image from "next/image";
import { X, Check, Minus, Plus, AlertCircle } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { GrupoModificador, MenuItem, OpcaoComposicaoGlobal } from "@/types";
import { useCart } from "@/context/cart-context";
import { resolverContrasteCorPrimaria } from "@/lib/cor-contraste";
import {
  calcularComposicaoCliente,
  coletarChavesSelecionadas,
  construirMapaOpcoesGlobais,
  contarTotalGrupo,
  obterLimitesEfetivosGrupo,
  resolverOpcaoComBiblioteca,
  resolverTamanhoSelecionado,
  type SelecoesComposicao,
  verificarBloqueioOpcao,
} from "@/lib/composicao-engine";

interface ItemModalProps {
  item: MenuItem | null;
  isOpen: boolean;
  onClose: () => void;
  corPrimaria?: string;
  opcoesGlobais?: OpcaoComposicaoGlobal[];
}

function criarSelecoesIniciais(
  item: MenuItem,
  mapaGlobais?: Map<string, OpcaoComposicaoGlobal>
): SelecoesComposicao {
  const selecoesIniciais: SelecoesComposicao = {};
  if (item.grupoModificadores) {
    item.grupoModificadores.forEach((grupo) => {
      const opcoesAtivas = grupo.opcoes.filter(
        (o) => resolverOpcaoComBiblioteca(o, mapaGlobais).ativoEfetivo
      );
      if (grupo.obrigatorio && grupo.maximo === 1 && opcoesAtivas.length === 1) {
        selecoesIniciais[grupo.nome] = { [opcoesAtivas[0].nome]: 1 };
      } else {
        selecoesIniciais[grupo.nome] = {};
      }
    });
  }
  return selecoesIniciais;
}

function ajustarSelecoesAoNovoTamanho(
  grupos: GrupoModificador[] | undefined,
  selecoes: SelecoesComposicao
): SelecoesComposicao {
  if (!Array.isArray(grupos)) return selecoes;
  const tamanhoSel = resolverTamanhoSelecionado(grupos, selecoes);
  const ajustado: SelecoesComposicao = { ...selecoes };

  for (const g of grupos) {
    if (g.papel === "tamanho") continue;
    const { maximo } = obterLimitesEfetivosGrupo(g, tamanhoSel);
    const mapAtual = { ...(ajustado[g.nome] || {}) };
    let total = contarTotalGrupo(mapAtual);
    if (total <= maximo) continue;

    // Remove excedentes do fim para o início mantendo o carrinho válido
    const chaves = Object.keys(mapAtual).reverse();
    for (const chave of chaves) {
      if (total <= maximo) break;
      const q = mapAtual[chave] || 0;
      const remover = Math.min(q, total - maximo);
      const restante = q - remover;
      if (restante <= 0) delete mapAtual[chave];
      else mapAtual[chave] = restante;
      total -= remover;
    }
    ajustado[g.nome] = mapAtual;
  }

  return ajustado;
}

export function ItemModal({
  item,
  isOpen,
  onClose,
  corPrimaria = "#087A35",
  opcoesGlobais,
}: ItemModalProps) {
  if (!item || !isOpen) return null;
  return (
    <ItemModalInterno
      key={`${item.id}-${isOpen ? "open" : "closed"}`}
      item={item}
      isOpen={isOpen}
      onClose={onClose}
      corPrimaria={corPrimaria}
      opcoesGlobais={opcoesGlobais}
    />
  );
}

function ItemModalInterno({
  item,
  isOpen,
  onClose,
  corPrimaria = "#087A35",
  opcoesGlobais,
}: {
  item: MenuItem;
  isOpen: boolean;
  onClose: () => void;
  corPrimaria?: string;
  opcoesGlobais?: OpcaoComposicaoGlobal[];
}) {
  const { adicionarItem } = useCart();

  const mapaGlobais = useMemo(
    () => (opcoesGlobais ? construirMapaOpcoesGlobais(opcoesGlobais) : undefined),
    [opcoesGlobais]
  );

  const [quantidade, setQuantidade] = useState(1);
  const [observacoes, setObservacoes] = useState("");
  const [selecoes, setSelecoes] = useState<SelecoesComposicao>(() =>
    criarSelecoesIniciais(item, mapaGlobais)
  );

  const tamanhoSelecionado = useMemo(
    () => resolverTamanhoSelecionado(item?.grupoModificadores, selecoes),
    [item?.grupoModificadores, selecoes]
  );

  const chavesSelecionadasGlobal = useMemo(
    () => coletarChavesSelecionadas(item?.grupoModificadores, selecoes, mapaGlobais),
    [item?.grupoModificadores, selecoes, mapaGlobais]
  );

  const resultadoComposicao = useMemo(() => {
    if (!item) {
      return {
        valorUnitarioFinal: 0,
        somaAdicionaisCentavos: 0,
        modificadores: [],
        valido: false,
      };
    }
    return calcularComposicaoCliente(
      item.precoBase,
      item.grupoModificadores,
      selecoes,
      mapaGlobais
    );
  }, [item, selecoes, mapaGlobais]);

  const precoCalculado = resultadoComposicao.valorUnitarioFinal * quantidade;
  const podeAdicionar = resultadoComposicao.valido;

  const handleToggleOpcao = (grupo: GrupoModificador, opcaoNome: string, maximo: number) => {
    setSelecoes((prev) => {
      const atuais = { ...(prev[grupo.nome] || {}) };
      const qtdAtual = atuais[opcaoNome] || 0;
      const totalGrupo = contarTotalGrupo(atuais);

      if (qtdAtual > 0) {
        delete atuais[opcaoNome];
      } else if (maximo === 1) {
        const novo = { ...prev, [grupo.nome]: { [opcaoNome]: 1 } };
        return grupo.papel === "tamanho"
          ? ajustarSelecoesAoNovoTamanho(item?.grupoModificadores, novo)
          : novo;
      } else if (totalGrupo < maximo) {
        atuais[opcaoNome] = 1;
      } else {
        return prev;
      }

      const proximo = { ...prev, [grupo.nome]: atuais };
      return grupo.papel === "tamanho"
        ? ajustarSelecoesAoNovoTamanho(item?.grupoModificadores, proximo)
        : proximo;
    });
  };

  const handleAjustarQtdOpcao = (
    grupo: GrupoModificador,
    opcaoNome: string,
    delta: number,
    maxGrupo: number,
    maxOpcao?: number
  ) => {
    setSelecoes((prev) => {
      const atuais = { ...(prev[grupo.nome] || {}) };
      const qtdAtual = atuais[opcaoNome] || 0;
      const totalGrupo = contarTotalGrupo(atuais);
      const novaQtd = qtdAtual + delta;

      if (novaQtd <= 0) {
        delete atuais[opcaoNome];
        return { ...prev, [grupo.nome]: atuais };
      }
      if (delta > 0) {
        if (totalGrupo >= maxGrupo) return prev;
        if (maxOpcao !== undefined && novaQtd > maxOpcao) return prev;
      }

      atuais[opcaoNome] = novaQtd;
      return { ...prev, [grupo.nome]: atuais };
    });
  };

  const handleAdicionarAoCarrinho = () => {
    if (!item || !podeAdicionar) return;

    adicionarItem({
      menuItemId: item.id,
      nome: item.nome,
      precoFinal: resultadoComposicao.valorUnitarioFinal,
      quantidade,
      observacoes: observacoes.trim(),
      modificadores: resultadoComposicao.modificadores,
      fotoUrl: item.fotoUrl,
      tempoPreparoEstimado: item.tempoPreparoEstimado,
    });

    onClose();
  };

  if (!item) return null;

  const ctaTema = resolverContrasteCorPrimaria(corPrimaria);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-w-md w-full max-w-full sm:max-w-md top-auto bottom-0 translate-y-0 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2 bg-white border-none p-0 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl h-[92dvh] sm:h-auto sm:max-h-[90vh] flex flex-col gap-0"
      >
        {/* BOTÃO DE FECHAR FLUTUANTE ÚNICO (>= 44x44px) */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes do item"
          className="absolute top-3.5 right-3.5 z-50 size-11 bg-neutral-900/75 backdrop-blur-md hover:bg-neutral-900 text-white rounded-full flex items-center justify-center transition-all shadow-lg cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* ÁREA COM SCROLL (Foto + Detalhes + Modificadores) */}
        <div className="flex-1 overflow-y-auto no-scrollbar">
          {item.fotoUrl && (
            <div className="relative w-full h-64 sm:h-72 bg-neutral-100 shrink-0">
              <Image
                src={item.fotoUrl}
                alt={item.nome}
                fill
                loading="lazy"
                sizes="(max-width: 640px) 448px, 448px"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
            </div>
          )}

          {/* Cabeçalho do Prato */}
          <div
            className={`p-5 sm:p-6 bg-white relative z-10 ${
              item.fotoUrl ? "-mt-6 rounded-t-3xl" : "pt-16"
            }`}
          >
            <DialogTitle className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight leading-tight pr-10">
              {item.nome}
            </DialogTitle>
            <p className="text-sm text-neutral-600 mt-2 leading-relaxed">
              {item.descricao}
            </p>
            <div className="mt-4 font-bold text-xl text-neutral-900 tabular-nums">
              {item.precoBase.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
            </div>
          </div>

          {/* SEÇÃO DE MODIFICADORES E MONTAGEM */}
          {item.grupoModificadores && item.grupoModificadores.length > 0 && (
            <div className="bg-neutral-50 pb-6">
              {item.grupoModificadores.map((grupo, gIdx) => {
                const { minimo: minVal, maximo: maxVal, inclusosGratis } =
                  obterLimitesEfetivosGrupo(grupo, tamanhoSelecionado);
                const mapGrupo = selecoes[grupo.nome] || {};
                const qtdSelecionada = contarTotalGrupo(mapGrupo);
                const faltaMinimo = qtdSelecionada < minVal;
                const atingiuMaximo = qtdSelecionada >= maxVal;

                return (
                  <div key={grupo.id || gIdx} className="border-t border-neutral-200 bg-white">
                    {/* Cabeçalho do Grupo */}
                    <div className="p-5 bg-neutral-100/50 flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-neutral-900">{grupo.nome}</h3>
                        <p className="text-xs text-neutral-600 mt-0.5">
                          {minVal === 1 && maxVal === 1
                            ? "Escolha 1 opção"
                            : minVal > 0
                            ? `Escolha de ${minVal} até ${maxVal}`
                            : `Escolha até ${maxVal}`}
                          {inclusosGratis > 0 && (
                            <span className="font-semibold text-emerald-700">
                              {" "}
                              • {Math.min(qtdSelecionada, inclusosGratis)} de {inclusosGratis} incluídos
                              {grupo.precoExcedente && grupo.precoExcedente > 0
                                ? ` (extra +${grupo.precoExcedente.toLocaleString("pt-BR", {
                                    style: "currency",
                                    currency: "BRL",
                                  })})`
                                : ""}
                            </span>
                          )}
                        </p>
                      </div>

                      {(grupo.obrigatorio || minVal > 0) && (
                        <div
                          className={`px-2.5 py-1 text-xs font-bold uppercase rounded-md shrink-0 ${
                            faltaMinimo ? "bg-neutral-800 text-white" : "bg-emerald-700 text-white"
                          }`}
                        >
                          {faltaMinimo ? "Obrigatório" : "OK"}
                        </div>
                      )}
                    </div>

                    {/* Lista de Opções */}
                    <div className="divide-y divide-neutral-100">
                      {grupo.opcoes.map((optBruta, oIdx) => {
                        const opt = resolverOpcaoComBiblioteca(optBruta, mapaGlobais);
                        const qtdOpcao = mapGrupo[opt.nome] || 0;
                        const selecionado = qtdOpcao > 0;
                        const motivoBloqueio = verificarBloqueioOpcao(
                          opt,
                          selecionado,
                          chavesSelecionadasGlobal
                        );
                        const disabledPorLimite =
                          !selecionado && atingiuMaximo && maxVal > 1;
                        const disabled = Boolean(motivoBloqueio) || disabledPorLimite;

                        return (
                          <div
                            key={opt.id || oIdx}
                            className={`flex items-center justify-between gap-3 p-4 sm:p-5 transition-colors ${
                              disabled ? "opacity-50 bg-neutral-50/70" : "hover:bg-neutral-50"
                            }`}
                          >
                            {opt.fotoUrl && (
                              <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-neutral-100 shrink-0">
                                <Image
                                  src={opt.fotoUrl}
                                  alt={opt.nome}
                                  fill
                                  loading="lazy"
                                  sizes="48px"
                                  className="object-cover"
                                />
                              </div>
                            )}

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm text-neutral-900">
                                  {opt.nome}
                                </span>
                                {motivoBloqueio && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                    <AlertCircle className="w-3 h-3" />
                                    {motivoBloqueio}
                                  </span>
                                )}
                              </div>
                              {opt.descricao && (
                                <span className="text-xs text-neutral-500 block mt-0.5">
                                  {opt.descricao}
                                </span>
                              )}
                              {opt.precoAdicional > 0 && (
                                <span className="text-xs font-bold text-neutral-600 mt-0.5 block tabular-nums">
                                  + {opt.precoAdicional.toLocaleString("pt-BR", {
                                    style: "currency",
                                    currency: "BRL",
                                  })}
                                </span>
                              )}
                            </div>

                            {grupo.permiteRepeticao && maxVal > 1 ? (
                              <div className="flex items-center gap-1.5 bg-neutral-100 rounded-xl p-1 border border-neutral-200 shrink-0">
                                <button
                                  type="button"
                                  disabled={qtdOpcao <= 0}
                                  aria-label={`Remover ${opt.nome}`}
                                  onClick={() =>
                                    handleAjustarQtdOpcao(
                                      grupo,
                                      opt.nome,
                                      -1,
                                      maxVal,
                                      opt.maxQuantidade
                                    )
                                  }
                                  className="size-9 flex items-center justify-center rounded-lg bg-white text-neutral-700 disabled:opacity-35"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="w-6 text-center text-sm font-bold text-neutral-900 tabular-nums">
                                  {qtdOpcao}
                                </span>
                                <button
                                  type="button"
                                  disabled={
                                    Boolean(motivoBloqueio) ||
                                    atingiuMaximo ||
                                    (opt.maxQuantidade !== undefined &&
                                      qtdOpcao >= opt.maxQuantidade)
                                  }
                                  aria-label={`Adicionar ${opt.nome}`}
                                  onClick={() =>
                                    handleAjustarQtdOpcao(
                                      grupo,
                                      opt.nome,
                                      1,
                                      maxVal,
                                      opt.maxQuantidade
                                    )
                                  }
                                  className="size-9 flex items-center justify-center rounded-lg bg-white text-neutral-900 disabled:opacity-35"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <label className="shrink-0 ml-2 cursor-pointer">
                                <input
                                  type={maxVal === 1 ? "radio" : "checkbox"}
                                  name={maxVal === 1 ? `grupo-${grupo.id || gIdx}` : undefined}
                                  className="sr-only"
                                  checked={selecionado}
                                  disabled={disabled}
                                  onChange={() =>
                                    handleToggleOpcao(grupo, opt.nome, maxVal)
                                  }
                                />
                                <div
                                  className={`flex items-center justify-center border-2 transition-all w-6 h-6 ${
                                    maxVal === 1 ? "rounded-full" : "rounded-md"
                                  } ${
                                    selecionado
                                      ? "border-emerald-700 bg-emerald-700"
                                      : "border-neutral-400 bg-white"
                                  }`}
                                >
                                  {selecionado && (
                                    <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                                  )}
                                </div>
                              </label>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Observações da Cozinha */}
          <div className="p-5 border-t border-neutral-200 bg-white">
            <label htmlFor="item-modal-observacoes" className="font-bold text-sm text-neutral-900 block mb-2">
              Alguma observação?
            </label>
            <textarea
              id="item-modal-observacoes"
              rows={2}
              placeholder="Ex: Tirar cebola, maionese à parte..."
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="w-full bg-neutral-100 border border-neutral-200 rounded-xl p-3 text-base sm:text-sm text-neutral-900 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-900 resize-none"
            />
          </div>
        </div>

        {/* RODAPÉ FIXO (Controles de Quantidade e Adicionar ao Carrinho) */}
        <div className="p-4 sm:p-5 pb-safe-bottom bg-white border-t border-neutral-200 shrink-0 flex items-center gap-2.5 sm:gap-3">
          <div className="flex items-center justify-between bg-neutral-100 rounded-xl p-1 h-12 sm:h-14 w-32 border border-neutral-200 shrink-0">
            <button
              type="button"
              disabled={quantidade <= 1}
              aria-label="Diminuir quantidade"
              onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
              className="size-11 flex items-center justify-center text-neutral-700 hover:text-neutral-950 hover:bg-white rounded-lg transition-colors cursor-pointer disabled:opacity-40"
            >
              <Minus className="w-5 h-5" />
            </button>
            <span className="font-bold text-lg text-neutral-900 w-7 text-center tabular-nums">
              {quantidade}
            </span>
            <button
              type="button"
              aria-label="Aumentar quantidade"
              onClick={() => setQuantidade((q) => q + 1)}
              className="size-11 flex items-center justify-center text-neutral-700 hover:text-neutral-950 hover:bg-white rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          <Button
            type="button"
            disabled={!podeAdicionar}
            onClick={handleAdicionarAoCarrinho}
            style={
              podeAdicionar
                ? { backgroundColor: ctaTema.bg, color: ctaTema.text }
                : undefined
            }
            className={`flex-1 h-14 rounded-xl flex items-center justify-between px-4 transition-all shadow-lg active:scale-[0.98] ${
              !podeAdicionar ? "bg-neutral-200 text-neutral-700 disabled:opacity-100" : ""
            }`}
          >
            <span className="font-bold text-sm truncate">
              {podeAdicionar ? "Adicionar" : "Faltam opções"}
            </span>
            <span className="font-bold text-base sm:text-lg tabular-nums shrink-0 pl-2">
              {precoCalculado.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
            </span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
