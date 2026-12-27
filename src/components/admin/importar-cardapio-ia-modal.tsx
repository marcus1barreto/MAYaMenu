"use client";

import React, { useEffect, useState } from "react";
import {
  Sparkles,
  Upload,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  FileText,
} from "lucide-react";
import { auth } from "@/lib/firebase";
import type { MenuItem } from "@/types";
import { importarItensCardapioBatch } from "@/lib/restaurante-service";
import {
  validarArquivoCardapioIA,
  type ImportedMenuItem,
  type ImportedMenuResponse,
} from "@/lib/menu-ai-importer";
import { detectarDuplicados } from "@/lib/menu-duplicados";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ImportarCardapioIAModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restauranteId: string;
  itensAtuais: MenuItem[];
  maxItensMenu?: number;
}

export function ImportarCardapioIAModal({
  open,
  onOpenChange,
  restauranteId,
  itensAtuais,
  maxItensMenu,
}: ImportarCardapioIAModalProps) {
  const [etapa, setEtapa] = useState<"upload" | "revisao">("upload");
  const [processando, setProcessando] = useState(false);
  const [statusTexto, setStatusTexto] = useState(
    "Enviando e lendo layout do cardápio..."
  );
  const [publicando, setPublicando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [itens, setItens] = useState<ImportedMenuItem[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [cotaRestante, setCotaRestante] = useState<number | null>(null);

  useEffect(() => {
    if (!processando) return;
    setStatusTexto("Enviando e lendo layout do cardápio...");
    const timer = setTimeout(() => {
      setStatusTexto("Organizando categorias e preços...");
    }, 2500);
    return () => clearTimeout(timer);
  }, [processando]);

  const resetar = () => {
    setEtapa("upload");
    setProcessando(false);
    setPublicando(false);
    setErro(null);
    setSucesso(null);
    setItens([]);
    setWarnings([]);
    setCotaRestante(null);
  };

  const handleSelecionarArquivo = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErro(null);
    setSucesso(null);

    const validacao = validarArquivoCardapioIA(file.type, file.size);
    if (!validacao.valido) {
      setErro(validacao.erro);
      return;
    }

    if (!restauranteId) {
      setErro("Restaurante não identificado.");
      return;
    }

    setProcessando(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error("Sessão expirada. Faça login novamente no painel.");
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("tenantId", restauranteId);

      const res = await fetch("/api/admin/menu/import-ai", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
      });

      const body = (await res.json()) as ImportedMenuResponse & {
        error?: string;
      };

      if (!res.ok) {
        throw new Error(
          body.error || "Não foi possível ler este cardápio com IA."
        );
      }

      if (!Array.isArray(body.items) || body.items.length === 0) {
        throw new Error(
          "Nenhum produto vendável foi identificado no arquivo enviado."
        );
      }

      const repetidos = detectarDuplicados(body.items, itensAtuais);
      setItens(
        body.items.map((item) =>
          repetidos.get(item.tempId)?.desmarcar ? { ...item, selected: false } : item
        )
      );
      setWarnings(Array.isArray(body.warnings) ? body.warnings : []);
      setCotaRestante(
        typeof body.remainingDailyQuota === "number"
          ? body.remainingDailyQuota
          : null
      );
      setEtapa("revisao");
    } catch (err) {
      setErro(
        err instanceof Error
          ? err.message
          : "Falha ao processar o arquivo enviado."
      );
    } finally {
      setProcessando(false);
    }
  };

  const atualizarItem = (
    tempId: string,
    patch: Partial<ImportedMenuItem>
  ) => {
    setItens((prev) =>
      prev.map((item) =>
        item.tempId === tempId ? { ...item, ...patch } : item
      )
    );
  };

  const removerItem = (tempId: string) => {
    setItens((prev) => prev.filter((item) => item.tempId !== tempId));
  };

  // Recalculado a cada edição de nome, categoria ou preço na revisão
  const duplicidades = detectarDuplicados(itens, itensAtuais);

  const itensSelecionados = itens.filter(
    (item) => item.selected && item.name.trim().length > 0
  );
  const itensSelecionadosSemPreco = itensSelecionados.filter(
    (item) => item.price === 0
  );

  const handlePublicar = async () => {
    setErro(null);
    setSucesso(null);

    if (itensSelecionados.length === 0) {
      setErro("Selecione pelo menos 1 item válido para publicar.");
      return;
    }

    if (
      typeof maxItensMenu === "number" &&
      maxItensMenu > 0 &&
      itensAtuais.length + itensSelecionados.length > maxItensMenu
    ) {
      setErro(
        `Seu plano comporta até ${maxItensMenu} itens (${itensAtuais.length} já cadastrados).`
      );
      return;
    }

    const contagemPorCategoria = new Map<string, number>();
    for (const existente of itensAtuais) {
      const cat = existente.categoria || "Geral";
      contagemPorCategoria.set(cat, (contagemPorCategoria.get(cat) || 0) + 1);
    }

    const baseTs = Date.now().toString(36);
    const itensProntos: MenuItem[] = itensSelecionados.map((item, idx) => {
      const categoria = item.category.trim() || "Geral";
      const ordem = contagemPorCategoria.get(categoria) || 0;
      contagemPorCategoria.set(categoria, ordem + 1);

      const preco =
        Number.isFinite(item.price) && item.price >= 0
          ? Math.round(item.price * 100) / 100
          : 0;

      return {
        id: `item-${baseTs}-${idx}`,
        nome: item.name.trim(),
        categoria,
        categoriaCanonica: item.canonicalCategory,
        descricao: item.description.trim(),
        precoBase: preco,
        tempoPreparoEstimado: 15,
        ativo: true,
        ordem,
        fotoUrl: "",
        grupoModificadores: [],
      };
    });

    setPublicando(true);
    try {
      const total = await importarItensCardapioBatch(restauranteId, itensProntos);
      setSucesso(`${total} item(ns) publicados no cardápio!`);
      setTimeout(() => {
        resetar();
        onOpenChange(false);
      }, 900);
    } catch (err) {
      setErro(
        err instanceof Error
          ? err.message
          : "Falha ao publicar itens no Firestore."
      );
    } finally {
      setPublicando(false);
    }
  };

  const categoriasAgrupadas = Array.from(
    new Set(itens.map((item) => item.category.trim() || "Geral"))
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) resetar();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] flex flex-col bg-card border-border text-foreground rounded-2xl p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="px-5 py-4 border-b border-border shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#1456a0] shrink-0" />
              <span>Importar Cardápio com IA</span>
            </DialogTitle>
            {cotaRestante !== null && (
              <Badge variant="outline" className="text-[11px] font-bold">
                Restam {cotaRestante} importações hoje
              </Badge>
            )}
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            {etapa === "upload"
              ? "Envie uma foto nítida (JPG, PNG, WEBP) ou PDF de até 8 MB. A IA lê pratos, categorias e preços para você revisar antes de publicar."
              : `${itensSelecionados.length} de ${itens.length} itens selecionados para publicar. Revise preços e nomes abaixo.`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {erro && (
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{erro}</span>
            </div>
          )}

          {sucesso && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{sucesso}</span>
            </div>
          )}

          {etapa === "upload" ? (
            <label
              className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
                processando
                  ? "border-blue-300 bg-blue-50/50 cursor-wait"
                  : "border-border hover:border-blue-400 hover:bg-muted/30 cursor-pointer"
              }`}
            >
              {processando ? (
                <>
                  <Loader2 className="w-10 h-10 text-[#1456a0] animate-spin" />
                  <div className="space-y-1">
                    <p className="text-sm font-black text-foreground">
                      {statusTexto}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Isso pode levar alguns segundos dependendo do tamanho do cardápio.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 text-[#1456a0] flex items-center justify-center">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-black text-foreground">
                      Toque para escolher Foto ou PDF do cardápio
                    </p>
                    <p className="text-xs text-muted-foreground">
                      JPG, PNG, WEBP ou PDF • Máximo 8 MB
                    </p>
                  </div>
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={processando}
                onChange={handleSelecionarArquivo}
                className="hidden"
              />
            </label>
          ) : (
            <div className="space-y-5">
              {itensSelecionadosSemPreco.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-100/80 border border-amber-300 text-amber-950 text-xs flex items-start gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>
                      {itensSelecionadosSemPreco.length}{" "}
                      {itensSelecionadosSemPreco.length === 1
                        ? "item selecionado está"
                        : "itens selecionados estão"}{" "}
                      com preço R$ 0,00 (pendente de precificação).
                    </strong>{" "}
                    Informe o valor em reais ou desmarque antes de publicar.
                  </span>
                </div>
              )}

              {warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
                  {warnings.map((w, idx) => (
                    <p key={idx} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}

              {categoriasAgrupadas.map((categoria) => {
                const itensDaCat = itens.filter(
                  (item) => (item.category.trim() || "Geral") === categoria
                );
                return (
                  <div key={categoria} className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-[#1456a0] shrink-0" />
                      <h3 className="text-xs font-black uppercase tracking-wider text-foreground">
                        {categoria} ({itensDaCat.length})
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5">
                      {itensDaCat.map((item) => {
                        const semPreco = item.price === 0;
                        return (
                          <div
                            key={item.tempId}
                            className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                              !item.selected
                                ? "border-border bg-muted/20 opacity-60"
                                : semPreco
                                  ? "border-amber-300 bg-amber-50/50"
                                  : "border-border bg-background"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={item.selected}
                                  onChange={(e) =>
                                    atualizarItem(item.tempId, {
                                      selected: e.target.checked,
                                    })
                                  }
                                  className="h-4 w-4 accent-[#1456a0] rounded"
                                />
                                <span>Incluir</span>
                              </label>

                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {duplicidades.has(item.tempId) && (
                                  <Badge variant="outline" className="border-amber-300 text-amber-900 bg-amber-50 text-xs font-bold">
                                    {duplicidades.get(item.tempId)?.motivo}
                                  </Badge>
                                )}
                                {semPreco && (
                                  <Badge className="bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold">
                                    Revisar preço (R$ 0,00)
                                  </Badge>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => removerItem(item.tempId)}
                                  className="h-7 px-2 text-muted-foreground hover:text-destructive"
                                  title="Remover item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                              <div className="sm:col-span-5">
                                <Input
                                  aria-label={`Nome de ${item.name}`}
                                  value={item.name}
                                  onChange={(e) =>
                                    atualizarItem(item.tempId, {
                                      name: e.target.value,
                                    })
                                  }
                                  placeholder="Nome do prato"
                                  className="h-9 text-sm font-semibold"
                                />
                              </div>
                              <div className="sm:col-span-4">
                                <Input
                                  aria-label={`Categoria de ${item.name}`}
                                  value={item.category}
                                  onChange={(e) =>
                                    atualizarItem(item.tempId, {
                                      category: e.target.value,
                                    })
                                  }
                                  placeholder="Categoria"
                                  className="h-9 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <Input
                                  aria-label={`Preço de ${item.name}`}
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  inputMode="decimal"
                                  value={item.price}
                                  onChange={(e) => {
                                    const num = Number(e.target.value);
                                    atualizarItem(item.tempId, {
                                      price: Number.isFinite(num) && num >= 0 ? num : 0,
                                    });
                                  }}
                                  className={`h-9 text-sm font-bold ${
                                    semPreco ? "border-amber-400 bg-amber-50" : ""
                                  }`}
                                />
                              </div>
                            </div>

                            <Input
                              aria-label={`Descrição de ${item.name}`}
                              value={item.description}
                              onChange={(e) =>
                                atualizarItem(item.tempId, {
                                  description: e.target.value,
                                })
                              }
                              placeholder="Descrição (opcional)"
                              className="h-8 text-xs text-muted-foreground"
                            />

                            {item.confidenceNote && (
                              <p className="text-[11px] font-medium text-amber-800 flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>{item.confidenceNote}</span>
                              </p>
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
        </div>

        <div className="px-5 py-3.5 bg-muted/20 border-t border-border shrink-0 flex flex-wrap items-center justify-between gap-2">
          {etapa === "revisao" ? (
            <Button
              type="button"
              variant="ghost"
              onClick={resetar}
              disabled={publicando}
              className="text-xs rounded-xl"
            >
              Enviar outro arquivo
            </Button>
          ) : (
            <span className="text-[11px] text-muted-foreground">
              Revisão manual obrigatória antes de salvar.
            </span>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {etapa === "revisao" && itensSelecionadosSemPreco.length > 0 && (
              <span className="text-[11px] font-bold text-amber-800 hidden sm:inline">
                {itensSelecionadosSemPreco.length} sem preço
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={processando || publicando}
              className="text-xs rounded-xl"
            >
              Cancelar
            </Button>
            {etapa === "revisao" && (
              <Button
                type="button"
                onClick={handlePublicar}
                disabled={publicando || itensSelecionados.length === 0}
                className="bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs h-10 px-5 rounded-xl flex items-center gap-1.5"
              >
                {publicando ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Publicando...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Publicar Cardápio ({itensSelecionados.length})</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
