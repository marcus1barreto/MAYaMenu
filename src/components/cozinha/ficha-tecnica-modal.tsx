"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  ChefHat,
  Clock,
  Flame,
  ImagePlus,
  Loader2,
  Plus,
  Scale,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  excluirFichaTecnica,
  salvaFichaPreviewUrlCheck,
} from "./ficha-helpers";
import { salvarFichaTecnica } from "@/lib/fichas-tecnicas-service";
import { ehUrlImagemSeguraCardapio, uploadFotoPrato } from "@/lib/storage-service";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import type {
  FichaTecnicaItem,
  IngredienteFichaTecnica,
  MenuItem,
} from "@/types";

interface FichaTecnicaConsultaModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemNome: string;
  menuItem?: MenuItem | null;
  ficha?: FichaTecnicaItem | null;
}

export function FichaTecnicaConsultaModal({
  open,
  onOpenChange,
  itemNome,
  menuItem,
  ficha,
}: FichaTecnicaConsultaModalProps) {
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});
  const [erroImagem, setErroImagem] = useState(false);

  const itemId = ficha?.menuItemId || menuItem?.id || itemNome;

  useEffect(() => {
    setMarcados({});
    setErroImagem(false);
  }, [itemId, open]);

  const imagemReferencia =
    (!erroImagem && (ficha?.fotoReferenciaUrl || menuItem?.fotoUrl)) || null;
  const etapas = (ficha?.modoPreparo || "")
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const tempoExibido =
    ficha?.tempoPreparoMin ?? menuItem?.tempoPreparoEstimado ?? null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[95vw] max-h-[90dvh] overflow-y-auto bg-card border-border text-foreground rounded-3xl p-5 sm:p-6 shadow-2xl">
        <DialogHeader className="text-left space-y-1.5 pb-2 pr-10 border-b border-border">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-amber-50 text-amber-900 border border-amber-300 text-xs font-bold uppercase">
              <ChefHat className="w-3.5 h-3.5 mr-1" />
              Ficha Técnica do Chef
            </Badge>
            {ficha?.estacao && (
              <Badge variant="outline" className="text-xs font-semibold">
                <Flame className="w-3.5 h-3.5 mr-1 text-[#1456a0]" />
                {ficha.estacao}
              </Badge>
            )}
            {tempoExibido && (
              <Badge variant="outline" className="text-xs font-semibold tabular-nums">
                <Clock className="w-3.5 h-3.5 mr-1 text-amber-700" />
                {tempoExibido} min
              </Badge>
            )}
            {ficha?.rendimento && (
              <Badge variant="outline" className="text-xs font-semibold">
                <Scale className="w-3.5 h-3.5 mr-1 text-emerald-700" />
                {ficha.rendimento}
              </Badge>
            )}
          </div>

          <DialogTitle className="text-xl font-bold tracking-tight text-foreground pt-1">
            {ficha?.nomeItem || menuItem?.nome || itemNome}
          </DialogTitle>
          {menuItem?.categoria && (
            <DialogDescription className="text-xs text-muted-foreground">
              Categoria: {menuItem.categoria}
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="space-y-5 pt-2">
          {/* Foto de referência com altura fixa para evitar CLS acima dos alérgenos */}
          {imagemReferencia && (
            <div className="relative h-48 sm:h-56 w-full aspect-video rounded-2xl overflow-hidden border border-border bg-muted/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagemReferencia}
                alt={ficha?.nomeItem || menuItem?.nome || itemNome}
                loading="lazy"
                decoding="async"
                onError={() => setErroImagem(true)}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {/* Alerta de Alérgenos */}
          {ficha?.alergenos && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-300 flex items-start gap-2.5 text-red-900">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <div className="text-xs sm:text-sm min-w-0">
                <strong className="uppercase tracking-wider block text-xs">
                  Alerta de Alérgenos / Restrições
                </strong>
                <span className="font-bold break-words leading-snug">{ficha.alergenos}</span>
              </div>
            </div>
          )}

          {/* Componentes e Ingredientes com checklist tátil de bancada */}
          {ficha && ficha.ingredientes.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 tabular-nums">
                  <Scale className="w-3.5 h-3.5 text-amber-700" />
                  <span>Componentes &amp; Porcionamento ({ficha.ingredientes.length})</span>
                </h3>
                <span className="text-xs text-muted-foreground">
                  Toque para marcar na bancada
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ficha.ingredientes.map((ing) => {
                  const marcado = Boolean(marcados[ing.id]);
                  return (
                    <button
                      key={ing.id}
                      type="button"
                      onClick={() =>
                        setMarcados((prev) => ({ ...prev, [ing.id]: !prev[ing.id] }))
                      }
                      className={`min-h-11 p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                        marcado
                          ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                          : "bg-muted/30 border-border hover:border-foreground/30"
                      }`}
                    >
                      <div className="min-w-0">
                        <span
                          className={`text-sm font-bold block ${
                            marcado ? "line-through opacity-80" : "text-foreground"
                          }`}
                        >
                          {ing.nome}
                        </span>
                        {ing.observacao && (
                          <span className="text-xs text-muted-foreground block">
                            {ing.observacao}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {ing.quantidade && (
                          <span className="px-2.5 py-1 rounded-lg bg-card border border-border text-xs font-bold text-foreground tabular-nums">
                            {ing.quantidade}
                          </span>
                        )}
                        <span
                          className={`w-6 h-6 rounded-md border flex items-center justify-center ${
                            marcado
                              ? "bg-emerald-700 border-emerald-700 text-white"
                              : "border-border bg-card"
                          }`}
                        >
                          {marcado && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-muted/40 border border-dashed border-border text-sm text-muted-foreground">
              {ficha
                ? "Nenhum componente específico listado nesta ficha."
                : "Este prato ainda não possui ficha técnica cadastrada no Gerencial."}
              {menuItem?.descricao && (
                <p className="mt-2 text-foreground font-medium">
                  <strong>Descrição do cardápio:</strong> {menuItem.descricao}
                </p>
              )}
            </div>
          )}

          {/* Modo de Preparo */}
          {etapas.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-primary" />
                <span>Modo de Preparo</span>
              </h3>
              <ol className="space-y-2">
                {etapas.map((passo, index) => (
                  <li
                    key={index}
                    className="p-3 rounded-xl bg-muted/25 border border-border flex items-start gap-3 text-sm leading-relaxed"
                  >
                    <span className="w-6 h-6 rounded-lg bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      {index + 1}
                    </span>
                    <span className="text-foreground font-medium">{passo}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Empratamento / Acabamento */}
          {ficha?.observacoesEmpratamento && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                <Utensils className="w-3.5 h-3.5" />
                Montagem &amp; Empratamento
              </span>
              <p className="text-sm font-medium text-foreground leading-relaxed">
                {ficha.observacoesEmpratamento}
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface FichaTecnicaEditorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restauranteId: string;
  menuItem: MenuItem | null;
  fichaAtual?: FichaTecnicaItem | null;
}

const ESTACOES_SUGERIDAS = ["Chapa", "Fritadeira", "Forno / Fogão", "Montagem / Frios", "Bar / Bebidas"];

export function FichaTecnicaEditorModal({
  open,
  onOpenChange,
  restauranteId,
  menuItem,
  fichaAtual,
}: FichaTecnicaEditorModalProps) {
  const [estacao, setEstacao] = useState("");
  const [rendimento, setRendimento] = useState("");
  const [tempoPreparoMin, setTempoPreparoMin] = useState<string>("");
  const [ingredientes, setIngredientes] = useState<IngredienteFichaTecnica[]>([]);
  const [modoPreparo, setModoPreparo] = useState("");
  const [alergenos, setAlergenos] = useState("");
  const [observacoesEmpratamento, setObservacoesEmpratamento] = useState("");
  const [fotoReferenciaUrl, setFotoReferenciaUrl] = useState("");
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const inputFotoRef = useRef<HTMLInputElement | null>(null);
  const inputCameraFotoRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || !menuItem) return;
    setEstacao(fichaAtual?.estacao || "");
    setRendimento(fichaAtual?.rendimento || "");
    setTempoPreparoMin(
      fichaAtual?.tempoPreparoMin !== undefined
        ? String(fichaAtual.tempoPreparoMin)
        : menuItem.tempoPreparoEstimado !== undefined
          ? String(menuItem.tempoPreparoEstimado)
          : ""
    );
    setIngredientes(
      fichaAtual?.ingredientes && fichaAtual.ingredientes.length > 0
        ? fichaAtual.ingredientes.map((i) => ({ ...i }))
        : [{ id: `ing-${Date.now()}`, nome: "", quantidade: "", observacao: "" }]
    );
    setModoPreparo(fichaAtual?.modoPreparo || "");
    setAlergenos(fichaAtual?.alergenos || "");
    setObservacoesEmpratamento(fichaAtual?.observacoesEmpratamento || "");
    setFotoReferenciaUrl(fichaAtual?.fotoReferenciaUrl || "");
    setErro(null);
  }, [open, menuItem, fichaAtual]);

  const handleUploadFotoMontagem = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    if (!arquivo || !restauranteId) return;
    if (!arquivo.type.startsWith("image/")) {
      setErro("Selecione um arquivo de imagem válido (JPG, PNG ou WebP).");
      return;
    }
    setEnviandoFoto(true);
    setErro(null);
    try {
      const url = await uploadFotoPrato(restauranteId, arquivo);
      setFotoReferenciaUrl(url);
      notificarToast("Foto de montagem otimizada e salva com sucesso.", "sucesso");
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : "Falha ao enviar foto de montagem.");
    } finally {
      setEnviandoFoto(false);
      if (inputFotoRef.current) inputFotoRef.current.value = "";
      if (inputCameraFotoRef.current) inputCameraFotoRef.current.value = "";
    }
  };

  const handleAddIngrediente = () => {
    setIngredientes((prev) => [
      ...prev,
      { id: `ing-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, nome: "", quantidade: "", observacao: "" },
    ]);
  };

  const handleUpdateIngrediente = (
    id: string,
    campo: "nome" | "quantidade" | "observacao",
    valor: string
  ) => {
    setIngredientes((prev) =>
      prev.map((ing) => (ing.id === id ? { ...ing, [campo]: valor } : ing))
    );
  };

  const handleRemoverIngrediente = (id: string) => {
    setIngredientes((prev) => prev.filter((ing) => ing.id !== id));
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!menuItem || !restauranteId) return;

    const urlLimpa = fotoReferenciaUrl.trim();
    if (urlLimpa && !ehUrlImagemSeguraCardapio(urlLimpa)) {
      setErro("Use o upload seguro de foto otimizada (<= 800×800px) ou deixe em branco para reutilizar a foto do cardápio.");
      return;
    }

    setSalvando(true);
    setErro(null);
    try {
      await salvarFichaTecnica(restauranteId, {
        menuItemId: menuItem.id,
        nomeItem: menuItem.nome,
        estacao: estacao.trim(),
        rendimento: rendimento.trim(),
        tempoPreparoMin: Number(tempoPreparoMin) > 0 ? Number(tempoPreparoMin) : undefined,
        ingredientes: ingredientes.filter((i) => i.nome.trim().length > 0),
        modoPreparo: modoPreparo.trim(),
        alergenos: alergenos.trim(),
        observacoesEmpratamento: observacoesEmpratamento.trim(),
        fotoReferenciaUrl: urlLimpa,
      });
      onOpenChange(false);
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : "Falha ao salvar ficha técnica.");
    } finally {
      setSalvando(false);
    }
  };

  const handleExcluir = async () => {
    if (!menuItem || !restauranteId || !fichaAtual) return;
    const confirmou = await confirmarAcao({
      titulo: "Remover ficha técnica",
      descricao: `Deseja remover a ficha técnica de "${menuItem.nome}"?`,
      textoConfirmar: "Remover ficha",
      destrutivo: true,
    });
    if (!confirmou) return;
    setSalvando(true);
    try {
      await excluirFichaTecnica(restauranteId, menuItem.id);
      onOpenChange(false);
    } catch (err: unknown) {
      setErro(err instanceof Error ? err.message : "Falha ao remover ficha técnica.");
    } finally {
      setSalvando(false);
    }
  };

  const fotoPreviewAtual =
    (fotoReferenciaUrl.trim() && ehUrlImagemSeguraCardapio(fotoReferenciaUrl.trim())
      ? fotoReferenciaUrl.trim()
      : null) ||
    menuItem?.fotoUrl ||
    null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[95vw] max-h-[90dvh] overflow-y-auto bg-card border-border text-foreground rounded-3xl p-5 sm:p-6 shadow-2xl">
        <DialogHeader className="pr-10">
          <DialogTitle className="text-lg font-bold flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-amber-700 shrink-0" />
            <span>Ficha Técnica &amp; Receita — {menuItem?.nome}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Dados internos acessíveis apenas no Gerencial e na Cozinha (Módulo Chef). Nunca aparecem no cardápio do cliente.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSalvar} className="space-y-4 pt-2">
          {erro && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 text-xs font-semibold">
              {erro}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ficha-estacao" className="text-xs font-semibold uppercase text-muted-foreground mb-1.5 block">
                Estação / Praça
              </label>
              <Input
                id="ficha-estacao"
                type="text"
                list="estacoes-chef-lista"
                value={estacao}
                onChange={(e) => setEstacao(e.target.value)}
                placeholder="ex: Chapa, Fritadeira"
                className="min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl"
              />
              <datalist id="estacoes-chef-lista">
                {ESTACOES_SUGERIDAS.map((st) => (
                  <option key={st} value={st} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="ficha-rendimento" className="text-xs font-semibold uppercase text-muted-foreground mb-1.5 block">
                Rendimento
              </label>
              <Input
                id="ficha-rendimento"
                type="text"
                value={rendimento}
                onChange={(e) => setRendimento(e.target.value)}
                placeholder="ex: 1 porção (350g)"
                className="min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl"
              />
            </div>

            <div>
              <label htmlFor="ficha-tempo" className="text-xs font-semibold uppercase text-muted-foreground mb-1.5 block">
                Tempo Estimado (min)
              </label>
              <Input
                id="ficha-tempo"
                type="number"
                inputMode="numeric"
                min={1}
                max={240}
                value={tempoPreparoMin}
                onChange={(e) => setTempoPreparoMin(e.target.value)}
                placeholder="ex: 15"
                className="min-h-11 sm:min-h-10 text-base sm:text-sm tabular-nums rounded-xl"
              />
            </div>
          </div>

          {/* Ingredientes / Componentes */}
          <div className="space-y-3 p-3.5 rounded-2xl bg-muted/30 border border-border">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                Ingredientes &amp; Componentes
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddIngrediente}
                className="min-h-11 sm:min-h-9 px-3 text-xs font-bold rounded-xl flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Componente</span>
              </Button>
            </div>

            <div className="space-y-2.5">
              {ingredientes.map((ing, idx) => (
                <div
                  key={ing.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 sm:p-0 rounded-xl sm:rounded-none bg-card sm:bg-transparent border border-border sm:border-0"
                >
                  <Input
                    type="text"
                    aria-label={`Nome do componente ${idx + 1}`}
                    value={ing.nome}
                    onChange={(e) => handleUpdateIngrediente(ing.id, "nome", e.target.value)}
                    placeholder="Componente (ex: Blend bovino)"
                    className="sm:col-span-5 min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl"
                  />
                  <div className="grid grid-cols-12 sm:contents gap-2">
                    <Input
                      type="text"
                      aria-label={`Quantidade do componente ${idx + 1}`}
                      value={ing.quantidade}
                      onChange={(e) => handleUpdateIngrediente(ing.id, "quantidade", e.target.value)}
                      placeholder="Qtd (ex: 180g)"
                      className="col-span-5 sm:col-span-3 min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl font-semibold tabular-nums"
                    />
                    <Input
                      type="text"
                      aria-label={`Observação do componente ${idx + 1}`}
                      value={ing.observacao || ""}
                      onChange={(e) => handleUpdateIngrediente(ing.id, "observacao", e.target.value)}
                      placeholder="Obs (opcional)"
                      className="col-span-5 sm:col-span-3 min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoverIngrediente(ing.id)}
                      className="col-span-2 sm:col-span-1 min-h-11 min-w-11 sm:min-h-10 sm:min-w-10 flex items-center justify-center rounded-xl text-muted-foreground hover:text-destructive hover:bg-red-50 border border-border sm:border-0"
                      aria-label={`Remover componente ${ing.nome || idx + 1}`}
                      title="Remover componente"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Modo de preparo */}
          <div>
            <label htmlFor="ficha-modo-preparo" className="text-xs font-semibold uppercase text-muted-foreground mb-1.5 block">
              Modo de Preparo (1 passo por linha)
            </label>
            <textarea
              id="ficha-modo-preparo"
              rows={4}
              value={modoPreparo}
              onChange={(e) => setModoPreparo(e.target.value)}
              placeholder={"Selar o blend na chapa por 3 minutos de cada lado.\nAdicionar cheddar e abafar por 30 segundos.\nMontar no pão selado com o molho da casa."}
              className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-base sm:text-sm leading-relaxed focus:outline-hidden focus:ring-2 focus:ring-ring"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ficha-alergenos" className="text-xs font-semibold uppercase text-muted-foreground mb-1.5 block">
                Alérgenos / Alertas
              </label>
              <Input
                id="ficha-alergenos"
                type="text"
                value={alergenos}
                onChange={(e) => setAlergenos(e.target.value)}
                placeholder="ex: Glúten, Lactose, Castanhas"
                className="min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl"
              />
            </div>

            <div>
              <label htmlFor="ficha-empratamento" className="text-xs font-semibold uppercase text-muted-foreground mb-1.5 block">
                Empratamento / Acabamento
              </label>
              <Input
                id="ficha-empratamento"
                type="text"
                value={observacoesEmpratamento}
                onChange={(e) => setObservacoesEmpratamento(e.target.value)}
                placeholder="ex: Prato aquecido, finalizar com cebolinha"
                className="min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl"
              />
            </div>
          </div>

          {/* Foto de montagem otimizada (<= 800x800px) — reutiliza a do cardápio por padrão */}
          <div className="p-3.5 rounded-2xl bg-muted/30 border border-border space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-1.5">
                <ImagePlus className="w-4 h-4 text-emerald-700" />
                <span>Foto de Montagem (Opcional)</span>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={inputCameraFotoRef}
                  id="ficha-camera-foto"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleUploadFotoMontagem}
                  className="hidden"
                />
                <input
                  ref={inputFotoRef}
                  id="ficha-upload-foto"
                  type="file"
                  accept="image/*"
                  onChange={handleUploadFotoMontagem}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={enviandoFoto || salvando}
                  onClick={() => inputCameraFotoRef.current?.click()}
                  className="min-h-11 sm:min-h-9 px-3 text-xs font-bold rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white"
                >
                  {enviandoFoto ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Otimizando...
                    </>
                  ) : (
                    <>
                      <Camera className="w-3.5 h-3.5 mr-1.5" />
                      Tirar foto
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={enviandoFoto || salvando}
                  onClick={() => inputFotoRef.current?.click()}
                  className="min-h-11 sm:min-h-9 px-3 text-xs font-bold rounded-xl"
                >
                  <ImagePlus className="w-3.5 h-3.5 mr-1.5" />
                  Da galeria
                </Button>
                {fotoReferenciaUrl.trim() && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={enviandoFoto || salvando}
                    onClick={() => setFotoReferenciaUrl("")}
                    aria-label="Usar foto padrão do cardápio"
                    className="min-h-11 sm:min-h-9 px-2.5 text-xs font-semibold text-muted-foreground hover:text-destructive rounded-xl"
                  >
                    <X className="w-3.5 h-3.5 mr-1" />
                    Limpar
                  </Button>
                )}
              </div>
            </div>

            {fotoPreviewAtual && (
              <div className="relative h-40 sm:h-48 w-full aspect-video rounded-xl overflow-hidden border border-border bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={fotoPreviewAtual}
                  alt={`Prévia de montagem — ${menuItem?.nome || "Prato"}`}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            {salvaFichaPreviewUrlCheck(fotoReferenciaUrl, menuItem?.fotoUrl) ? (
              <p className="text-xs text-emerald-800 font-medium">
                {fotoReferenciaUrl.trim()
                  ? "Usando foto exclusiva de montagem (otimizada até 800×800px)."
                  : "Reaproveitando automaticamente a foto já cadastrada no cardápio (sem custo extra)."}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Envie uma foto de referência para a bancada (redimensionada automaticamente para até 800×800px) ou cadastre a foto no cardápio.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
            <div>
              {fichaAtual && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={salvando || enviandoFoto}
                  onClick={handleExcluir}
                  className="text-destructive hover:bg-red-50 text-xs font-bold min-h-11 sm:min-h-10 px-3 rounded-xl"
                >
                  Remover Ficha
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={salvando || enviandoFoto}
                onClick={() => onOpenChange(false)}
                className="min-h-11 sm:min-h-10 px-4 text-xs font-bold rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={salvando || enviandoFoto}
                className="min-h-11 sm:min-h-10 px-5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold rounded-xl flex items-center gap-1.5"
              >
                {salvando && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Salvar Ficha Técnica</span>
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
