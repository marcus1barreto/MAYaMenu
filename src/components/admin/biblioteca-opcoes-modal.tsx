"use client";

import { useState } from "react";
import { Layers, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type {
  EspecializacaoId,
  OpcaoComposicaoGlobal,
  TipoOpcaoComposicaoGlobal,
} from "@/types";
import {
  alternarDisponibilidadeOpcaoComposicao,
  excluirOpcaoComposicao,
  salvarOpcaoComposicao,
} from "@/lib/restaurante-service";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";

interface BibliotecaOpcoesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restauranteId: string;
  opcoes: OpcaoComposicaoGlobal[];
  especializacao?: EspecializacaoId;
}

const TIPOS_OPCAO: Array<{ id: TipoOpcaoComposicaoGlobal; rotulo: string }> = [
  { id: "tamanho", rotulo: "Tamanhos / Recipientes" },
  { id: "base", rotulo: "Bases e Cremes" },
  { id: "complemento", rotulo: "Complementos" },
  { id: "adicional", rotulo: "Adicionais Pagos" },
  { id: "outro", rotulo: "Outros" },
];

const SUGESTOES_ACAITERIA: Array<Omit<OpcaoComposicaoGlobal, "id" | "atualizadoEm">> = [
  { nome: "Açaí Tradicional", tipo: "base", precoAdicionalPadrao: 0, ativo: true, ordem: 1 },
  { nome: "Açaí Zero Açúcar", tipo: "base", precoAdicionalPadrao: 2, ativo: true, ordem: 2 },
  { nome: "Creme de Cupuaçu", tipo: "base", precoAdicionalPadrao: 2, ativo: true, ordem: 3 },
  { nome: "Banana", tipo: "complemento", precoAdicionalPadrao: 0, ativo: true, ordem: 1 },
  { nome: "Morango", tipo: "complemento", precoAdicionalPadrao: 0, ativo: true, ordem: 2 },
  { nome: "Granola Tradicional", tipo: "complemento", precoAdicionalPadrao: 0, ativo: true, ordem: 3 },
  { nome: "Leite em Pó", tipo: "complemento", precoAdicionalPadrao: 0, ativo: true, ordem: 4 },
  { nome: "Paçoca", tipo: "complemento", precoAdicionalPadrao: 0, ativo: true, ordem: 5 },
  { nome: "Leite Condensado", tipo: "complemento", precoAdicionalPadrao: 0, ativo: true, ordem: 6 },
  { nome: "Creme de Avelã (Nutella)", tipo: "adicional", precoAdicionalPadrao: 5, ativo: true, ordem: 1 },
  { nome: "Creme de Pistache", tipo: "adicional", precoAdicionalPadrao: 6.5, ativo: true, ordem: 2 },
  { nome: "Kiwi", tipo: "adicional", precoAdicionalPadrao: 3.5, ativo: true, ordem: 3 },
];

export function BibliotecaOpcoesModal({
  open,
  onOpenChange,
  restauranteId,
  opcoes,
  especializacao,
}: BibliotecaOpcoesModalProps) {
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoOpcaoComposicaoGlobal>("complemento");
  const [precoAdicional, setPrecoAdicional] = useState("0");
  const [descricao, setDescricao] = useState("");
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [carregandoSugestoes, setCarregandoSugestoes] = useState(false);

  const limparForm = () => {
    setNome("");
    setTipo("complemento");
    setPrecoAdicional("0");
    setDescricao("");
    setEditandoId(null);
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restauranteId || !nome.trim()) return;
    setSalvando(true);
    try {
      const id = editandoId || `opc-${Date.now().toString(36)}`;
      await salvarOpcaoComposicao(restauranteId, {
        id,
        nome: nome.trim(),
        tipo,
        precoAdicionalPadrao: Math.max(0, parseFloat(precoAdicional) || 0),
        descricao: descricao.trim() || undefined,
        ativo: true,
        ordem: opcoes.filter((o) => o.tipo === tipo).length + 1,
      });
      notificarToast(editandoId ? "Opção atualizada." : "Opção adicionada à biblioteca.", "sucesso");
      limparForm();
    } catch (err) {
      console.warn("Erro ao salvar opção global:", err);
      notificarToast("Não foi possível salvar a opção.", "erro");
    } finally {
      setSalvando(false);
    }
  };

  const handleCarregarSugestoesAcaiteria = async () => {
    if (!restauranteId) return;
    setCarregandoSugestoes(true);
    try {
      const existentes = new Set(opcoes.map((o) => o.nome.trim().toLowerCase()));
      let adicionadas = 0;
      for (let i = 0; i < SUGESTOES_ACAITERIA.length; i += 1) {
        const sug = SUGESTOES_ACAITERIA[i];
        if (existentes.has(sug.nome.toLowerCase())) continue;
        await salvarOpcaoComposicao(restauranteId, {
          ...sug,
          id: `opc-acai-${i + 1}-${Date.now().toString(36)}`,
        });
        adicionadas += 1;
      }
      notificarToast(
        adicionadas > 0
          ? `${adicionadas} sugestões de Açaiteria carregadas.`
          : "As sugestões iniciais já estão cadastradas.",
        "sucesso"
      );
    } catch (err) {
      console.warn("Erro ao carregar sugestões:", err);
      notificarToast("Falha ao carregar sugestões.", "erro");
    } finally {
      setCarregandoSugestoes(false);
    }
  };

  const handleToggleAtivo = async (op: OpcaoComposicaoGlobal, ativo: boolean) => {
    try {
      await alternarDisponibilidadeOpcaoComposicao(restauranteId, op.id, ativo);
    } catch (err) {
      console.warn("Erro ao alternar disponibilidade:", err);
      notificarToast("Não foi possível atualizar a disponibilidade.", "erro");
    }
  };

  const handleExcluir = async (op: OpcaoComposicaoGlobal) => {
    const ok = await confirmarAcao({
      titulo: `Excluir "${op.nome}" da biblioteca?`,
      descricao:
        "Produtos que ainda referenciarem esta opção mostrarão a opção como indisponível até você desvincular.",
      textoConfirmar: "Excluir opção",
      destrutivo: true,
    });
    if (!ok) return;
    try {
      await excluirOpcaoComposicao(restauranteId, op.id);
      if (editandoId === op.id) limparForm();
      notificarToast("Opção removida da biblioteca.", "sucesso");
    } catch (err) {
      console.warn("Erro ao excluir opção:", err);
      notificarToast("Não foi possível excluir a opção.", "erro");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-white rounded-3xl">
        <DialogHeader className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg font-black text-[#0f2942]">
            <Layers className="w-5 h-5 text-[#1456a0]" />
            <span>Biblioteca de Bases, Complementos e Adicionais</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-600">
            Pause ou reative um ingrediente em 1 toque — todos os tamanhos e produtos vinculados atualizam na hora.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {especializacao === "acaiteria" && opcoes.length === 0 && (
            <div className="rounded-2xl border border-[#1456a0]/25 bg-blue-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black text-[#123b68]">
                  Quer começar rápido com itens típicos de Açaiteria?
                </p>
                <p className="text-xs text-slate-600">
                  Carrega bases, frutas, acompanhamentos e adicionais editáveis em 1 clique.
                </p>
              </div>
              <Button
                type="button"
                disabled={carregandoSugestoes}
                onClick={() => void handleCarregarSugestoesAcaiteria()}
                className="min-h-10 px-4 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white text-xs font-bold flex items-center gap-1.5"
              >
                {carregandoSugestoes ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>Carregar sugestões iniciais</span>
              </Button>
            </div>
          )}

          {/* Formulário rápido */}
          <form onSubmit={handleSalvar} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-[#0f2942]">
                {editandoId ? "Editar opção da biblioteca" : "Nova opção reutilizável"}
              </span>
              {editandoId && (
                <button
                  type="button"
                  onClick={limparForm}
                  className="text-xs font-bold text-slate-500 hover:text-slate-900"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Input
                required
                placeholder="Ex: Morango, Granola, Nutella"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="min-h-10 bg-white rounded-xl text-sm"
              />
              <select
                aria-label="Tipo da opção"
                value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoOpcaoComposicaoGlobal)}
                className="min-h-10 rounded-xl border border-input bg-white px-3 text-sm font-medium text-slate-900"
              >
                {TIPOS_OPCAO.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.rotulo}
                  </option>
                ))}
              </select>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">
                  R$
                </span>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={precoAdicional}
                  onChange={(e) => setPrecoAdicional(e.target.value)}
                  className="min-h-10 pl-8 bg-white rounded-xl text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <Input
                placeholder="Descrição curta opcional (ex: Fruta fresca fatiada)"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                className="min-h-10 bg-white rounded-xl text-sm flex-1"
              />
              <Button
                type="submit"
                disabled={salvando || !nome.trim()}
                className="min-h-10 px-5 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs flex items-center gap-1.5 shrink-0"
              >
                {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>{editandoId ? "Salvar alterações" : "Adicionar"}</span>
              </Button>
            </div>
          </form>

          {/* Listagem por categoria */}
          {opcoes.length === 0 ? (
            <p className="text-center text-xs text-slate-500 py-6">
              Nenhuma opção cadastrada ainda na biblioteca compartilhada.
            </p>
          ) : (
            <div className="space-y-4">
              {TIPOS_OPCAO.map((grupo) => {
                const itensGrupo = opcoes.filter((o) => o.tipo === grupo.id);
                if (itensGrupo.length === 0) return null;
                return (
                  <div key={grupo.id} className="space-y-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
                      {grupo.rotulo} ({itensGrupo.length})
                    </h3>
                    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                      {itensGrupo.map((op) => (
                        <div
                          key={op.id}
                          className={`flex items-center justify-between gap-3 px-4 py-3 ${
                            op.ativo ? "" : "bg-slate-50/80 opacity-75"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-900">
                                {op.nome}
                              </span>
                              <span className="text-xs font-semibold text-slate-600 tabular-nums">
                                {op.precoAdicionalPadrao > 0
                                  ? `+ R$ ${op.precoAdicionalPadrao.toFixed(2)}`
                                  : "Sem adicional padrão"}
                              </span>
                              {!op.ativo && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-100 text-amber-800">
                                  Esgotado / Pausado
                                </span>
                              )}
                            </div>
                            {op.descricao && (
                              <p className="text-xs text-slate-500 truncate">{op.descricao}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <Switch
                              aria-label={`Disponibilidade de ${op.nome}`}
                              checked={op.ativo}
                              onCheckedChange={(val) => void handleToggleAtivo(op, val)}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setEditandoId(op.id);
                                setNome(op.nome);
                                setTipo(op.tipo);
                                setPrecoAdicional(String(op.precoAdicionalPadrao || 0));
                                setDescricao(op.descricao || "");
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#1456a0] hover:bg-blue-50"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              aria-label={`Excluir ${op.nome}`}
                              onClick={() => void handleExcluir(op)}
                              className="size-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
