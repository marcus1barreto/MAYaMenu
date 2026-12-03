"use client";

import React, { useState } from "react";
import { FileUp, Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { MenuItem } from "@/types";
import { importarItensCardapioBatch } from "@/lib/restaurante-service";
import { ehUrlImagemSeguraCardapio } from "@/lib/storage-service";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ImportarCardapioModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restauranteId: string;
  itensAtuais: MenuItem[];
  maxItensMenu?: number;
}

interface ItemJsonEntrada {
  nome?: unknown;
  categoria?: unknown;
  descricao?: unknown;
  precoBase?: unknown;
  preco?: unknown;
  tempoPreparoEstimado?: unknown;
  ativo?: unknown;
  fotoUrl?: unknown;
}

export function ImportarCardapioModal({
  open,
  onOpenChange,
  restauranteId,
  itensAtuais,
  maxItensMenu,
}: ImportarCardapioModalProps) {
  const [jsonTexto, setJsonTexto] = useState("");
  const [importando, setImportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  const handleArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErro(null);
    setSucesso(null);
    try {
      const conteudo = await file.text();
      setJsonTexto(conteudo);
    } catch {
      setErro("Não foi possível ler o arquivo selecionado.");
    } finally {
      e.target.value = "";
    }
  };

  const handleImportar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setSucesso(null);

    if (!restauranteId) {
      setErro("Restaurante não identificado.");
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonTexto.trim());
    } catch {
      setErro("JSON inválido. Verifique as aspas, colchetes e vírgulas.");
      return;
    }

    const listaBruta: unknown = Array.isArray(parsed)
      ? parsed
      : (parsed as { itens?: unknown; cardapio?: unknown })?.itens ??
        (parsed as { itens?: unknown; cardapio?: unknown })?.cardapio;

    if (!Array.isArray(listaBruta) || listaBruta.length === 0) {
      setErro("Informe um array JSON com pelo menos 1 item (ex.: [{\"nome\": \"...\", \"precoBase\": 39.9}]).");
      return;
    }

    if (listaBruta.length > 400) {
      setErro("Limite máximo de 400 itens por importação.");
      return;
    }

    if (
      typeof maxItensMenu === "number" &&
      maxItensMenu > 0 &&
      itensAtuais.length + listaBruta.length > maxItensMenu
    ) {
      setErro(
        `Seu plano atual comporta até ${maxItensMenu} itens (${itensAtuais.length} já cadastrados).`
      );
      return;
    }

    const contagemPorCategoria = new Map<string, number>();
    for (const item of itensAtuais) {
      const cat = item.categoria || "Geral";
      contagemPorCategoria.set(cat, (contagemPorCategoria.get(cat) || 0) + 1);
    }

    const baseTs = Date.now().toString(36);
    const itensProntos: MenuItem[] = [];

    for (let idx = 0; idx < listaBruta.length; idx++) {
      const bruto = (listaBruta[idx] || {}) as ItemJsonEntrada;
      const nome = typeof bruto.nome === "string" ? bruto.nome.trim() : "";
      if (!nome) {
        setErro(`O item #${idx + 1} está sem o campo obrigatório "nome".`);
        return;
      }

      const precoNumero = Number(bruto.precoBase ?? bruto.preco ?? 0);
      if (!Number.isFinite(precoNumero) || precoNumero < 0) {
        setErro(`O item "${nome}" possui preço inválido.`);
        return;
      }

      const categoria =
        typeof bruto.categoria === "string" && bruto.categoria.trim()
          ? bruto.categoria.trim()
          : "Geral";

      const ordemAtual = contagemPorCategoria.get(categoria) || 0;
      contagemPorCategoria.set(categoria, ordemAtual + 1);

      const tempoRaw = Number(bruto.tempoPreparoEstimado);
      const tempoPreparoEstimado =
        Number.isFinite(tempoRaw) && tempoRaw >= 1 ? Math.round(tempoRaw) : 15;

      const fotoBruta =
        typeof bruto.fotoUrl === "string" ? bruto.fotoUrl.trim() : "";
      const fotoSegura = ehUrlImagemSeguraCardapio(fotoBruta) ? fotoBruta : "";

      itensProntos.push({
        id: `item-${baseTs}-${idx}`,
        nome,
        categoria,
        descricao:
          typeof bruto.descricao === "string" ? bruto.descricao.trim() : "",
        precoBase: Math.round(precoNumero * 100) / 100,
        tempoPreparoEstimado,
        ativo: bruto.ativo !== false,
        ordem: ordemAtual,
        fotoUrl: fotoSegura,
        grupoModificadores: [],
      });
    }

    setImportando(true);
    try {
      const total = await importarItensCardapioBatch(restauranteId, itensProntos);
      setSucesso(`${total} item(ns) importado(s) com sucesso!`);
      setJsonTexto("");
      setTimeout(() => {
        setSucesso(null);
        onOpenChange(false);
      }, 900);
    } catch (err) {
      setErro(
        err instanceof Error
          ? err.message
          : "Falha ao gravar itens importados no Firestore."
      );
    } finally {
      setImportando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-xl bg-card border-border text-foreground rounded-3xl p-5 sm:p-6 shadow-2xl">
        <DialogHeader className="space-y-1.5">
          <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2">
            <FileUp className="w-5 h-5 text-[#1456a0] shrink-0" />
            <span>Importar Cardápio em JSON</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            Cole um array JSON com os itens do cardápio (ou envie um arquivo <code>.json</code>). Campos aceitos: <code>nome</code>, <code>categoria</code>, <code>descricao</code>, <code>precoBase</code>, <code>tempoPreparoEstimado</code> e <code>fotoUrl</code> (opcional).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleImportar} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Conteúdo JSON *
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-muted/40 hover:bg-muted text-xs font-bold cursor-pointer transition-colors">
              <FileUp className="w-3.5 h-3.5 text-[#1456a0]" />
              <span>Carregar arquivo .json</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleArquivo}
                className="hidden"
              />
            </label>
          </div>

          <textarea
            rows={9}
            value={jsonTexto}
            onChange={(e) => setJsonTexto(e.target.value)}
            placeholder={`[\n  {\n    "nome": "Fettuccine Alfredo",\n    "categoria": "Massas",\n    "descricao": "Massa fresca ao molho cremoso de parmesão",\n    "precoBase": 42.90,\n    "tempoPreparoEstimado": 18\n  }\n]`}
            required
            className="w-full rounded-2xl border border-border bg-background px-3.5 py-2.5 text-xs font-mono leading-relaxed focus:outline-hidden focus:ring-2 focus:ring-ring"
          />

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

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={importando}
              className="rounded-xl text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={importando || !jsonTexto.trim()}
              className="bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold rounded-xl text-xs h-10 px-5 flex items-center gap-1.5"
            >
              {importando ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Importando...</span>
                </>
              ) : (
                <>
                  <FileUp className="w-4 h-4" />
                  <span>Importar Itens</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
