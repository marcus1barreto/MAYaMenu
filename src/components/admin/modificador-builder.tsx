"use client";

import { useState } from "react";
import { Plus, Trash2, Settings2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { GrupoModificador } from "@/types";
import { normalizarGrupoModificador } from "@/lib/modificadores";
import { notificarToast } from "@/lib/feedback-ui";

type OpcaoModificador = GrupoModificador["opcoes"][number];

interface ModificadorBuilderProps {
  grupos: GrupoModificador[];
  onChange: (grupos: GrupoModificador[]) => void;
}

export function ModificadorBuilder({ grupos, onChange }: ModificadorBuilderProps) {
  const [editandoIndex, setEditandoIndex] = useState<number | null>(null);

  // Estado para um novo grupo (ou grupo sendo editado)
  const [grupoAtual, setGrupoAtual] = useState<GrupoModificador>({
    id: `grp-${Date.now()}`,
    nome: "",
    obrigatorio: false,
    minimo: 0,
    maximo: 1,
    opcoes: [],
  });

  const handleAdicionarGrupo = () => {
    setEditandoIndex(grupos.length);
    setGrupoAtual({
      id: `grp-${Date.now()}`,
      nome: "",
      obrigatorio: false,
      minimo: 0,
      maximo: 1,
      opcoes: [{ id: `opt-${Date.now()}`, nome: "", precoAdicional: 0 }],
    });
  };

  const handleSalvarGrupo = () => {
    if (!grupoAtual.nome.trim() || grupoAtual.opcoes.length === 0) {
      notificarToast("O grupo precisa ter um nome e pelo menos uma opção.", "aviso");
      return;
    }

    const grupoValidado: GrupoModificador = normalizarGrupoModificador(grupoAtual);

    const novaLista = [...grupos];
    if (editandoIndex !== null && editandoIndex < novaLista.length) {
      novaLista[editandoIndex] = grupoValidado;
    } else {
      novaLista.push(grupoValidado);
    }

    onChange(novaLista);
    setEditandoIndex(null);
  };

  const removerGrupo = (index: number) => {
    const novaLista = [...grupos];
    novaLista.splice(index, 1);
    onChange(novaLista);
  };

  const adicionarOpcao = () => {
    setGrupoAtual((prev) => ({
      ...prev,
      opcoes: [...prev.opcoes, { id: `opt-${Date.now()}`, nome: "", precoAdicional: 0 }],
    }));
  };

  const atualizarOpcao = (optIndex: number, campo: keyof OpcaoModificador, valor: any) => {
    setGrupoAtual((prev) => {
      const novasOpcoes = [...prev.opcoes];
      novasOpcoes[optIndex] = { ...novasOpcoes[optIndex], [campo]: valor };
      return { ...prev, opcoes: novasOpcoes };
    });
  };

  const removerOpcao = (optIndex: number) => {
    setGrupoAtual((prev) => {
      const novasOpcoes = [...prev.opcoes];
      novasOpcoes.splice(optIndex, 1);
      return { ...prev, opcoes: novasOpcoes };
    });
  };

  // MODO VISUALIZAÇÃO: Lista os grupos já criados
  if (editandoIndex === null) {
    return (
      <div className="space-y-3">
        <label className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Settings2 className="w-3.5 h-3.5 text-primary" />
            Complementos e Variações
          </span>
          <span className="text-xs text-muted-foreground font-normal">
            (Ponto, Adicionais, Retiradas)
          </span>
        </label>

        {grupos.length > 0 && (
          <div className="space-y-2">
            {grupos.map((grp, idx) => (
              <div
                key={grp.id || idx}
                className="p-3 bg-card border border-border rounded-xl flex items-center justify-between shadow-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-foreground">{grp.nome}</h4>
                    {grp.obrigatorio && (
                      <span className="text-xs uppercase font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 border border-amber-500/20">
                        Obrigatório
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {grp.opcoes.length} opções • Mín: {grp.minimo} / Máx: {grp.maximo}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setGrupoAtual(grp);
                      setEditandoIndex(idx);
                    }}
                    className="min-h-11 sm:min-h-9 px-3 rounded-xl text-xs text-primary hover:bg-primary/10 font-bold transition-colors"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover grupo ${grp.nome}`}
                    onClick={() => removerGrupo(idx)}
                    className="size-11 sm:size-9 flex items-center justify-center rounded-xl text-muted-foreground hover:text-destructive hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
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
          onClick={() => setEditandoIndex(null)}
          className="min-h-11 sm:min-h-9 px-3 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted"
        >
          Cancelar
        </button>
      </div>

      <div className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor="mod-grupo-nome" className="text-xs font-bold uppercase text-muted-foreground">
            Nome do Grupo
          </label>
          <Input
            id="mod-grupo-nome"
            placeholder="Ex: Qual o ponto da carne?"
            value={grupoAtual.nome}
            onChange={(e) => setGrupoAtual({ ...grupoAtual, nome: e.target.value })}
            className="min-h-11 sm:min-h-10 bg-background border-input text-foreground text-base sm:text-sm rounded-xl"
          />
        </div>

        <div className="flex items-center gap-4">
          <div className="flex-1 space-y-1.5">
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
                setGrupoAtual({ ...grupoAtual, minimo: Math.max(0, parseInt(e.target.value) || 0) })
              }
              className="min-h-11 sm:min-h-10 bg-background border-input text-foreground text-base sm:text-sm tabular-nums rounded-xl"
            />
          </div>
          <div className="flex-1 space-y-1.5">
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
                const val = Math.max(1, parseInt(e.target.value) || 1);
                setGrupoAtual({ ...grupoAtual, maximo: val });
              }}
              className="min-h-11 sm:min-h-10 bg-background border-input text-foreground text-base sm:text-sm tabular-nums rounded-xl"
            />
          </div>
        </div>

        <div className="flex items-center justify-between p-2.5 bg-muted/30 border border-border rounded-xl">
          <div>
            <span className="text-xs font-bold text-foreground block">Obrigatório?</span>
            <span className="text-xs text-muted-foreground">O cliente não avança sem escolher.</span>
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
      </div>

      <div className="space-y-2 pt-2 border-t border-border">
        <span className="text-xs font-bold uppercase text-muted-foreground block">Opções do Grupo</span>

        {grupoAtual.opcoes.map((opt, oIdx) => (
          <div key={opt.id || oIdx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <Input
              aria-label={`Nome da opção ${oIdx + 1}`}
              placeholder="Ex: Ao Ponto"
              value={opt.nome}
              onChange={(e) => atualizarOpcao(oIdx, "nome", e.target.value)}
              className="flex-1 min-w-[140px] min-h-11 sm:min-h-10 bg-background border-input text-foreground text-base sm:text-sm rounded-xl"
            />
            <div className="relative w-28">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
              <Input
                aria-label={`Preço adicional da opção ${oIdx + 1}`}
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={opt.precoAdicional}
                onChange={(e) => atualizarOpcao(oIdx, "precoAdicional", parseFloat(e.target.value) || 0)}
                className="w-full min-h-11 sm:min-h-10 pl-8 pr-2 bg-background border-input text-foreground text-base sm:text-sm font-sans tabular-nums rounded-xl"
              />
            </div>
            <button
              type="button"
              aria-label={`Remover opção ${opt.nome || oIdx + 1}`}
              onClick={() => removerOpcao(oIdx)}
              className="size-11 sm:size-10 flex items-center justify-center rounded-xl text-muted-foreground hover:text-destructive hover:bg-red-50 transition-colors shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}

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
