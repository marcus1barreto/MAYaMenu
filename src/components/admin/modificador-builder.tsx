"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type {
  EspecializacaoId,
  GrupoModificador,
  OpcaoComposicaoGlobal,
  PapelGrupoComposicao,
} from "@/types";
import { normalizarGrupoModificador } from "@/lib/modificadores";
import { notificarToast } from "@/lib/feedback-ui";

type OpcaoModificador = GrupoModificador["opcoes"][number];

interface ModificadorBuilderProps {
  grupos: GrupoModificador[];
  onChange: (grupos: GrupoModificador[]) => void;
  opcoesGlobais?: OpcaoComposicaoGlobal[];
  especializacao?: EspecializacaoId;
}

const PAPEIS_GRUPO: Array<{ id: PapelGrupoComposicao; rotulo: string }> = [
  { id: "generico", rotulo: "Padrão / Geral" },
  { id: "tamanho", rotulo: "Tamanho / Recipiente" },
  { id: "base", rotulo: "Base / Creme" },
  { id: "complemento_incluido", rotulo: "Complementos Incluídos" },
  { id: "adicional_pago", rotulo: "Adicionais Pagos" },
];

function rotuloPapel(papel?: PapelGrupoComposicao): string | null {
  if (!papel || papel === "generico") return null;
  return PAPEIS_GRUPO.find((p) => p.id === papel)?.rotulo || null;
}

export function ModificadorBuilder({
  grupos,
  onChange,
  opcoesGlobais = [],
  especializacao,
}: ModificadorBuilderProps) {
  const [editandoIndex, setEditandoIndex] = useState<number | null>(null);
  const [opcaoAvancadaIdx, setOpcaoAvancadaIdx] = useState<number | null>(null);

  const [grupoAtual, setGrupoAtual] = useState<GrupoModificador>({
    id: "grp-novo",
    nome: "",
    obrigatorio: false,
    minimo: 0,
    maximo: 1,
    papel: "generico",
    opcoes: [],
  });

  const grupoTamanhoProduto = grupos.find(
    (g, idx) => g.papel === "tamanho" && idx !== editandoIndex
  );

  const handleAdicionarGrupo = () => {
    setEditandoIndex(grupos.length);
    setOpcaoAvancadaIdx(null);
    setGrupoAtual({
      id: `grp-${Date.now()}`,
      nome: "",
      obrigatorio: false,
      minimo: 0,
      maximo: 1,
      papel: especializacao === "acaiteria" ? "complemento_incluido" : "generico",
      opcoes: [{ id: `opt-${Date.now()}`, nome: "", precoAdicional: 0, ativo: true }],
    });
  };

  const handleSalvarGrupo = () => {
    if (!grupoAtual.nome.trim() || grupoAtual.opcoes.length === 0) {
      notificarToast("O grupo precisa ter um nome e pelo menos uma opção.", "aviso");
      return;
    }

    const opcoesComOrdem = grupoAtual.opcoes.map((o, idx) => ({
      ...o,
      ordem: idx,
    }));
    const grupoValidado: GrupoModificador = normalizarGrupoModificador({
      ...grupoAtual,
      ordem: editandoIndex !== null ? editandoIndex : grupos.length,
      opcoes: opcoesComOrdem,
    });

    const novaLista = [...grupos];
    if (editandoIndex !== null && editandoIndex < novaLista.length) {
      novaLista[editandoIndex] = grupoValidado;
    } else {
      novaLista.push(grupoValidado);
    }

    onChange(novaLista.map((g, idx) => ({ ...g, ordem: idx })));
    setEditandoIndex(null);
    setOpcaoAvancadaIdx(null);
  };

  const removerGrupo = (index: number) => {
    const novaLista = [...grupos];
    novaLista.splice(index, 1);
    onChange(novaLista.map((g, idx) => ({ ...g, ordem: idx })));
  };

  const moverGrupo = (index: number, direcao: "cima" | "baixo") => {
    const destino = direcao === "cima" ? index - 1 : index + 1;
    if (destino < 0 || destino >= grupos.length) return;
    const novaLista = [...grupos];
    const [item] = novaLista.splice(index, 1);
    novaLista.splice(destino, 0, item);
    onChange(novaLista.map((g, idx) => ({ ...g, ordem: idx })));
  };

  const adicionarOpcao = () => {
    setGrupoAtual((prev) => ({
      ...prev,
      opcoes: [
        ...prev.opcoes,
        { id: `opt-${Date.now()}`, nome: "", precoAdicional: 0, ativo: true },
      ],
    }));
  };

  const vincularOpcaoGlobal = (optIndex: number, globalId: string) => {
    if (!globalId) {
      atualizarOpcao(optIndex, "opcaoGlobalId", undefined);
      return;
    }
    const g = opcoesGlobais.find((o) => o.id === globalId);
    if (!g) return;
    setGrupoAtual((prev) => {
      const novas = [...prev.opcoes];
      novas[optIndex] = {
        ...novas[optIndex],
        opcaoGlobalId: g.id,
        nome: novas[optIndex].nome?.trim() ? novas[optIndex].nome : g.nome,
        precoAdicional:
          novas[optIndex].precoAdicional > 0
            ? novas[optIndex].precoAdicional
            : g.precoAdicionalPadrao,
        descricao: novas[optIndex].descricao || g.descricao,
        fotoUrl: novas[optIndex].fotoUrl || g.fotoUrl,
      };
      return { ...prev, opcoes: novas };
    });
  };

  const atualizarOpcao = (optIndex: number, campo: keyof OpcaoModificador, valor: unknown) => {
    setGrupoAtual((prev) => {
      const novasOpcoes = [...prev.opcoes];
      novasOpcoes[optIndex] = { ...novasOpcoes[optIndex], [campo]: valor };
      return { ...prev, opcoes: novasOpcoes };
    });
  };

  const moverOpcao = (optIndex: number, direcao: "cima" | "baixo") => {
    const destino = direcao === "cima" ? optIndex - 1 : optIndex + 1;
    setGrupoAtual((prev) => {
      if (destino < 0 || destino >= prev.opcoes.length) return prev;
      const novas = [...prev.opcoes];
      const [item] = novas.splice(optIndex, 1);
      novas.splice(destino, 0, item);
      return { ...prev, opcoes: novas };
    });
  };

  const removerOpcao = (optIndex: number) => {
    setGrupoAtual((prev) => {
      const novasOpcoes = [...prev.opcoes];
      novasOpcoes.splice(optIndex, 1);
      return { ...prev, opcoes: novasOpcoes };
    });
  };

  const atualizarLimitePorTamanho = (
    tamanhoChave: string,
    campo: "minimo" | "maximo" | "inclusosGratis",
    valor: number | undefined
  ) => {
    setGrupoAtual((prev) => {
      const atuais = { ...(prev.limitesPorTamanho || {}) };
      const regraTam = { ...(atuais[tamanhoChave] || {}) };
      if (valor === undefined || Number.isNaN(valor)) {
        delete regraTam[campo];
      } else {
        regraTam[campo] = valor;
      }
      if (
        regraTam.minimo === undefined &&
        regraTam.maximo === undefined &&
        regraTam.inclusosGratis === undefined
      ) {
        delete atuais[tamanhoChave];
      } else {
        atuais[tamanhoChave] = regraTam;
      }
      return {
        ...prev,
        limitesPorTamanho: Object.keys(atuais).length > 0 ? atuais : undefined,
      };
    });
  };

  const todasOutrasOpcoesDoProduto = grupos
    .flatMap((g, gIdx) => (gIdx === editandoIndex ? [] : g.opcoes))
    .concat(grupoAtual.opcoes)
    .map((o) => o.nome?.trim())
    .filter((n): n is string => Boolean(n));

  // MODO VISUALIZAÇÃO: Lista os grupos já criados
  if (editandoIndex === null) {
    return (
      <div className="space-y-3">
        <label className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Settings2 className="w-3.5 h-3.5 text-primary" />
            {especializacao === "acaiteria"
              ? "Montagem, Tamanhos e Complementos"
              : "Complementos e Variações"}
          </span>
          <span className="text-xs text-muted-foreground font-normal">
            {especializacao === "acaiteria"
              ? "(Tamanho, Base, Incluídos, Adicionais)"
              : "(Ponto, Adicionais, Retiradas)"}
          </span>
        </label>

        {grupos.length > 0 && (
          <div className="space-y-2">
            {grupos.map((grp, idx) => {
              const badgePapel = rotuloPapel(grp.papel);
              const pausadas = grp.opcoes.filter((o) => o.ativo === false).length;
              return (
                <div
                  key={grp.id || idx}
                  className="p-3 bg-card border border-border rounded-xl flex items-center justify-between gap-2 shadow-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="text-sm font-bold text-foreground">{grp.nome}</h4>
                      {badgePapel && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#1456a0] border border-blue-200">
                          {badgePapel}
                        </span>
                      )}
                      {grp.obrigatorio && (
                        <span className="text-[11px] uppercase font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 border border-amber-500/20">
                          Obrigatório
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {grp.opcoes.length} opções • Mín: {grp.minimo} / Máx: {grp.maximo}
                      {grp.inclusosGratis ? ` • ${grp.inclusosGratis} grátis` : ""}
                      {grp.permiteRepeticao ? " • Repetível" : ""}
                      {pausadas > 0 ? ` • ${pausadas} pausada(s)` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Subir grupo ${grp.nome}`}
                      disabled={idx === 0}
                      onClick={() => moverGrupo(idx, "cima")}
                      className="size-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Descer grupo ${grp.nome}`}
                      disabled={idx === grupos.length - 1}
                      onClick={() => moverGrupo(idx, "baixo")}
                      className="size-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGrupoAtual(grp);
                        setEditandoIndex(idx);
                        setOpcaoAvancadaIdx(null);
                      }}
                      className="min-h-10 sm:min-h-9 px-3 rounded-xl text-xs text-primary hover:bg-primary/10 font-bold transition-colors"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover grupo ${grp.nome}`}
                      onClick={() => removerGrupo(idx)}
                      className="size-10 sm:size-9 flex items-center justify-center rounded-xl text-muted-foreground hover:text-destructive hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Button
          type="button"
          variant="outline"
          onClick={handleAdicionarGrupo}
          className="w-full min-h-11 sm:min-h-10 border-dashed border-border hover:border-primary text-muted-foreground hover:text-primary hover:bg-muted/40 rounded-xl text-xs font-bold"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Adicionar Grupo de Opções
        </Button>
      </div>
    );
  }

  // MODO EDIÇÃO: Construtor do Grupo
  return (
    <div className="p-4 bg-card border border-border rounded-2xl space-y-4 shadow-xs">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h4 className="text-sm font-bold text-foreground flex items-center gap-1.5">
          <Settings2 className="w-4 h-4 text-primary" />
          {editandoIndex < grupos.length ? "Editar Grupo" : "Novo Grupo de Opções"}
        </h4>
        <button
          type="button"
          onClick={() => {
            setEditandoIndex(null);
            setOpcaoAvancadaIdx(null);
          }}
          className="min-h-11 sm:min-h-9 px-3 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted"
        >
          Cancelar
        </button>
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="mod-grupo-nome" className="text-xs font-bold uppercase text-muted-foreground">
              Nome do Grupo
            </label>
            <Input
              id="mod-grupo-nome"
              placeholder={
                especializacao === "acaiteria"
                  ? "Ex: Escolha seus complementos"
                  : "Ex: Qual o ponto da carne?"
              }
              value={grupoAtual.nome}
              onChange={(e) => setGrupoAtual({ ...grupoAtual, nome: e.target.value })}
              className="min-h-11 sm:min-h-10 bg-background border-input text-foreground text-base sm:text-sm rounded-xl"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="mod-grupo-papel" className="text-xs font-bold uppercase text-muted-foreground">
              Papel na Montagem
            </label>
            <select
              id="mod-grupo-papel"
              value={grupoAtual.papel || "generico"}
              onChange={(e) =>
                setGrupoAtual({
                  ...grupoAtual,
                  papel: e.target.value as PapelGrupoComposicao,
                })
              }
              className="w-full min-h-11 sm:min-h-10 rounded-xl border border-input bg-background px-3 text-sm text-foreground font-medium"
            >
              {PAPEIS_GRUPO.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.rotulo}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="mod-grupo-min" className="text-xs font-bold uppercase text-muted-foreground">
              Mín. Escolhas
            </label>
            <Input
              id="mod-grupo-min"
              type="number"
              inputMode="numeric"
              min="0"
              value={grupoAtual.minimo}
              onChange={(e) =>
                setGrupoAtual({ ...grupoAtual, minimo: Math.max(0, parseInt(e.target.value, 10) || 0) })
              }
              className="min-h-10 bg-background border-input text-foreground text-sm tabular-nums rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="mod-grupo-max" className="text-xs font-bold uppercase text-muted-foreground">
              Máx. Escolhas
            </label>
            <Input
              id="mod-grupo-max"
              type="number"
              inputMode="numeric"
              min="1"
              value={grupoAtual.maximo}
              onChange={(e) => {
                const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                setGrupoAtual({ ...grupoAtual, maximo: val });
              }}
              className="min-h-10 bg-background border-input text-foreground text-sm tabular-nums rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="mod-grupo-inclusos" className="text-xs font-bold uppercase text-muted-foreground">
              Incluídos grátis
            </label>
            <Input
              id="mod-grupo-inclusos"
              type="number"
              inputMode="numeric"
              min="0"
              placeholder="0"
              value={grupoAtual.inclusosGratis ?? ""}
              onChange={(e) =>
                setGrupoAtual({
                  ...grupoAtual,
                  inclusosGratis: e.target.value === "" ? undefined : Math.max(0, parseInt(e.target.value, 10) || 0),
                })
              }
              className="min-h-10 bg-background border-input text-foreground text-sm tabular-nums rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="mod-grupo-excedente" className="text-xs font-bold uppercase text-muted-foreground">
              Excedente (R$)
            </label>
            <Input
              id="mod-grupo-excedente"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={grupoAtual.precoExcedente ?? ""}
              onChange={(e) =>
                setGrupoAtual({
                  ...grupoAtual,
                  precoExcedente:
                    e.target.value === "" ? undefined : Math.max(0, parseFloat(e.target.value) || 0),
                })
              }
              className="min-h-10 bg-background border-input text-foreground text-sm tabular-nums rounded-xl"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="flex items-center justify-between p-2.5 bg-muted/30 border border-border rounded-xl">
            <div>
              <span className="text-xs font-bold text-foreground block">Obrigatório?</span>
              <span className="text-[11px] text-muted-foreground">Cliente precisa escolher.</span>
            </div>
            <Switch
              checked={grupoAtual.obrigatorio}
              onCheckedChange={(val) => {
                setGrupoAtual((prev) => ({
                  ...prev,
                  obrigatorio: val,
                  minimo: val && prev.minimo === 0 ? 1 : prev.minimo,
                }));
              }}
            />
          </div>

          <div className="flex items-center justify-between p-2.5 bg-muted/30 border border-border rounded-xl">
            <div>
              <span className="text-xs font-bold text-foreground block">Permitir repetir?</span>
              <span className="text-[11px] text-muted-foreground">Ex.: 2x Paçoca no copo.</span>
            </div>
            <Switch
              checked={Boolean(grupoAtual.permiteRepeticao)}
              onCheckedChange={(val) =>
                setGrupoAtual((prev) => ({ ...prev, permiteRepeticao: val }))
              }
            />
          </div>
        </div>

        {/* Limites dinâmicos por tamanho quando já existe grupo de tamanho no item */}
        {grupoTamanhoProduto &&
          grupoAtual.papel !== "tamanho" &&
          grupoTamanhoProduto.opcoes.length > 0 && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-2">
              <p className="text-xs font-bold text-[#123b68]">
                Regras por tamanho ({grupoTamanhoProduto.nome}) — opcional
              </p>
              <div className="space-y-1.5">
                {grupoTamanhoProduto.opcoes.map((tam) => {
                  const chave = tam.id || tam.nome;
                  const reg = grupoAtual.limitesPorTamanho?.[chave];
                  return (
                    <div
                      key={chave}
                      className="grid grid-cols-4 items-center gap-2 text-xs"
                    >
                      <span className="font-semibold text-slate-800 truncate">{tam.nome}</span>
                      <Input
                        type="number"
                        min="0"
                        placeholder="Mín"
                        value={reg?.minimo ?? ""}
                        onChange={(e) =>
                          atualizarLimitePorTamanho(
                            chave,
                            "minimo",
                            e.target.value === "" ? undefined : Math.max(0, parseInt(e.target.value, 10) || 0)
                          )
                        }
                        className="h-8 bg-white text-xs tabular-nums rounded-lg"
                      />
                      <Input
                        type="number"
                        min="1"
                        placeholder="Máx"
                        value={reg?.maximo ?? ""}
                        onChange={(e) =>
                          atualizarLimitePorTamanho(
                            chave,
                            "maximo",
                            e.target.value === "" ? undefined : Math.max(1, parseInt(e.target.value, 10) || 1)
                          )
                        }
                        className="h-8 bg-white text-xs tabular-nums rounded-lg"
                      />
                      <Input
                        type="number"
                        min="0"
                        placeholder="Grátis"
                        value={reg?.inclusosGratis ?? ""}
                        onChange={(e) =>
                          atualizarLimitePorTamanho(
                            chave,
                            "inclusosGratis",
                            e.target.value === "" ? undefined : Math.max(0, parseInt(e.target.value, 10) || 0)
                          )
                        }
                        className="h-8 bg-white text-xs tabular-nums rounded-lg"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
      </div>

      <div className="space-y-2.5 pt-2 border-t border-border">
        <span className="text-xs font-bold uppercase text-muted-foreground block">
          Opções do Grupo
        </span>

        {grupoAtual.opcoes.map((opt, oIdx) => {
          const globalVinc = opt.opcaoGlobalId
            ? opcoesGlobais.find((g) => g.id === opt.opcaoGlobalId)
            : undefined;
          const expandida = opcaoAvancadaIdx === oIdx;
          return (
            <div
              key={opt.id || oIdx}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 space-y-2"
            >
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <Input
                  aria-label={`Nome da opção ${oIdx + 1}`}
                  placeholder="Ex: Morango / Ao Ponto"
                  value={opt.nome}
                  onChange={(e) => atualizarOpcao(oIdx, "nome", e.target.value)}
                  className="flex-1 min-w-[130px] min-h-10 bg-white border-input text-foreground text-sm rounded-xl"
                />
                <div className="relative w-26">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                    R$
                  </span>
                  <Input
                    aria-label={`Preço adicional da opção ${oIdx + 1}`}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={opt.precoAdicional}
                    onChange={(e) =>
                      atualizarOpcao(oIdx, "precoAdicional", parseFloat(e.target.value) || 0)
                    }
                    className="w-full min-h-10 pl-8 pr-2 bg-white border-input text-foreground text-sm font-sans tabular-nums rounded-xl"
                  />
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Switch
                    aria-label={`Disponibilidade da opção ${opt.nome || oIdx + 1}`}
                    checked={opt.ativo !== false}
                    onCheckedChange={(val) => atualizarOpcao(oIdx, "ativo", val)}
                  />
                  <button
                    type="button"
                    aria-label={`Subir opção ${oIdx + 1}`}
                    disabled={oIdx === 0}
                    onClick={() => moverOpcao(oIdx, "cima")}
                    className="size-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Descer opção ${oIdx + 1}`}
                    disabled={oIdx === grupoAtual.opcoes.length - 1}
                    onClick={() => moverOpcao(oIdx, "baixo")}
                    className="size-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Detalhes avançados da opção ${oIdx + 1}`}
                    onClick={() => setOpcaoAvancadaIdx(expandida ? null : oIdx)}
                    className="size-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70"
                    title="Biblioteca, limite, descrição e incompatibilidades"
                  >
                    {expandida ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover opção ${opt.nome || oIdx + 1}`}
                    onClick={() => removerOpcao(oIdx)}
                    className="size-9 flex items-center justify-center rounded-xl text-muted-foreground hover:text-destructive hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {globalVinc && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#1456a0]">
                  <Layers className="w-3 h-3" />
                  <span>Vinculado à biblioteca: {globalVinc.nome}</span>
                  {!globalVinc.ativo && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                      Pausado globalmente
                    </span>
                  )}
                </div>
              )}

              {expandida && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  {opcoesGlobais.length > 0 && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600">
                        Vincular à biblioteca compartilhada (pausa global em 1 toque)
                      </label>
                      <select
                        value={opt.opcaoGlobalId || ""}
                        onChange={(e) => vincularOpcaoGlobal(oIdx, e.target.value)}
                        className="w-full h-9 rounded-lg border border-input bg-white px-2.5 text-xs text-slate-900"
                      >
                        <option value="">Sem vínculo global (controle apenas neste produto)</option>
                        {opcoesGlobais.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.nome} ({g.tipo}){!g.ativo ? " — [Pausado]" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input
                      placeholder="Descrição curta da opção (opcional)"
                      value={opt.descricao || ""}
                      onChange={(e) => atualizarOpcao(oIdx, "descricao", e.target.value)}
                      className="h-9 bg-white text-xs rounded-lg"
                    />
                    <Input
                      type="number"
                      min="1"
                      placeholder="Máx. por unidade (ex: 2)"
                      value={opt.maxQuantidade ?? ""}
                      onChange={(e) =>
                        atualizarOpcao(
                          oIdx,
                          "maxQuantidade",
                          e.target.value === ""
                            ? undefined
                            : Math.max(1, parseInt(e.target.value, 10) || 1)
                        )
                      }
                      className="h-9 bg-white text-xs tabular-nums rounded-lg"
                    />
                  </div>

                  {todasOutrasOpcoesDoProduto.length > 1 && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-600 block">
                        Incompatível com (não pode combinar no mesmo pedido):
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from(new Set(todasOutrasOpcoesDoProduto))
                          .filter((nomeOutro) => nomeOutro !== opt.nome?.trim())
                          .map((nomeOutro) => {
                            const listaAtual = opt.incompativelCom || [];
                            const marcado = listaAtual.includes(nomeOutro);
                            return (
                              <button
                                key={nomeOutro}
                                type="button"
                                onClick={() => {
                                  const proxima = marcado
                                    ? listaAtual.filter((x) => x !== nomeOutro)
                                    : [...listaAtual, nomeOutro];
                                  atualizarOpcao(
                                    oIdx,
                                    "incompativelCom",
                                    proxima.length > 0 ? proxima : undefined
                                  );
                                }}
                                className={`px-2 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                                  marcado
                                    ? "bg-red-50 border-red-300 text-red-700"
                                    : "bg-white border-slate-200 text-slate-600 hover:border-slate-400"
                                }`}
                              >
                                {nomeOutro}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <Button
          type="button"
          variant="ghost"
          onClick={adicionarOpcao}
          className="min-h-11 sm:min-h-9 text-xs font-bold text-primary hover:bg-primary/10 w-full rounded-xl"
        >
          <Plus className="w-4 h-4 mr-1" />
          Nova Opção
        </Button>
      </div>

      <Button
        type="button"
        onClick={handleSalvarGrupo}
        className="w-full min-h-11 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-xs mt-4"
      >
        <CheckCircle2 className="w-4 h-4" />
        Pronto, Salvar Grupo
      </Button>
    </div>
  );
}
