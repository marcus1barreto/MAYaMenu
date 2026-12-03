"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  UtensilsCrossed,
  Plus,
  Trash2,
  Lock,
  Upload,
  Loader2,
} from "lucide-react";
import { salvarItemCatalogoMaster, removerItemCatalogoMaster } from "@/lib/b2b-service";
import { ehUrlImagemSeguraCardapio, uploadFotoCatalogoB2B } from "@/lib/storage-service";
import { MAYA_MEDIA_LIBRARY } from "@/lib/maya-media-library";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import { formatarMoedaBRL } from "@/lib/formatadores";
import type { ItemCatalogoPatrocinador } from "@/types/b2b";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface B2BCatalogoViewProps {
  patrocinadorId: string;
  itens: ItemCatalogoPatrocinador[];
}

export function B2BCatalogoView({ patrocinadorId, itens }: B2BCatalogoViewProps) {
  const [modalAberto, setModalAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState("Chopps & Cervejas");
  const [descricao, setDescricao] = useState("");
  const [precoSugerido, setPrecoSugerido] = useState("20.00");
  const [fotoUrl, setFotoUrl] = useState("/images/demo/coquetel.webp");
  const [arquivoFoto, setArquivoFoto] = useState<File | null>(null);
  const [previewFoto, setPreviewFoto] = useState<string | null>(null);
  const [selo, setSelo] = useState("Parceiro Oficial");
  const [obrigatorio, setObrigatorio] = useState(true);
  const [posicaoTopo, setPosicaoTopo] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    return () => {
      if (previewFoto && previewFoto.startsWith("blob:")) {
        URL.revokeObjectURL(previewFoto);
      }
    };
  }, [previewFoto]);

  const handleSelecionarArquivo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      notificarToast("A imagem selecionada ultrapassa o limite de 5 MB.", "aviso");
      return;
    }
    if (previewFoto && previewFoto.startsWith("blob:")) {
      URL.revokeObjectURL(previewFoto);
    }
    setArquivoFoto(file);
    setPreviewFoto(URL.createObjectURL(file));
  };

  const handleSalvarItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;

    const precoNumerico = Number(String(precoSugerido).replace(",", "."));
    if (!Number.isFinite(precoNumerico) || precoNumerico < 0) {
      notificarToast("Informe um preço sugerido válido.", "aviso");
      return;
    }

    setSalvando(true);
    try {
      let fotoFinal = fotoUrl.trim() || "/images/demo/coquetel.webp";
      if (arquivoFoto) {
        fotoFinal = await uploadFotoCatalogoB2B(patrocinadorId, arquivoFoto);
      } else if (!ehUrlImagemSeguraCardapio(fotoFinal)) {
        notificarToast(
          "Use uma foto enviada do dispositivo (otimizada automaticamente até 800×800px) ou escolha da galeria oficial.",
          "aviso"
        );
        setSalvando(false);
        return;
      }

      await salvarItemCatalogoMaster(patrocinadorId, {
        nome: nome.trim(),
        categoriaSugerida: categoria.trim(),
        descricaoOficial: descricao.trim(),
        precoSugerido: precoNumerico,
        fotoOficialUrl: fotoFinal,
        seloPatrocinador: selo.trim() || "Parceiro Oficial",
        obrigatorioNoCardapio: obrigatorio,
        posicaoFixaTopo: posicaoTopo,
      });

      setNome("");
      setDescricao("");
      setArquivoFoto(null);
      if (previewFoto && previewFoto.startsWith("blob:")) {
        URL.revokeObjectURL(previewFoto);
      }
      setPreviewFoto(null);
      setFotoUrl("/images/demo/coquetel.webp");
      setModalAberto(false);
      notificarToast("Produto oficial adicionado ao catálogo.", "sucesso");
    } catch (err: any) {
      notificarToast(err?.message || "Erro ao salvar item no catálogo.", "erro");
    } finally {
      setSalvando(false);
    }
  };

  const handleRemover = async (id: string, nomeItem: string) => {
    const confirmou = await confirmarAcao({
      titulo: "Remover produto oficial",
      descricao: `Deseja remover "${nomeItem}" do catálogo master?`,
      textoConfirmar: "Remover produto",
      destrutivo: true,
    });
    if (!confirmou) return;
    try {
      await removerItemCatalogoMaster(patrocinadorId, id);
      notificarToast("Produto removido do catálogo.", "sucesso");
    } catch (err: any) {
      notificarToast(err?.message || "Falha ao remover item.", "erro");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-black text-neutral-950 tracking-tight flex items-center gap-2">
            <span>Catálogo Master de Produtos da Marca</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#06652D] font-bold border border-emerald-200">
              {itens.length} produtos oficiais
            </span>
          </h3>
          <p className="text-xs text-neutral-500">
            Estes produtos são adicionados automaticamente aos cardápios digitais dos restaurantes parceiros ao ativarem seus vouchers.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => setModalAberto(true)}
          className="h-10 px-4 rounded-xl bg-[#087A35] hover:bg-[#06652D] text-white font-black text-xs flex items-center gap-2 shadow-xs transition-all active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span>Cadastrar Produto Oficial</span>
        </Button>
      </div>

      {itens.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-neutral-200/80 shadow-xs flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-neutral-100 flex items-center justify-center text-neutral-400 mb-3">
            <UtensilsCrossed className="w-6 h-6" />
          </div>
          <h4 className="text-base font-bold text-neutral-800">Nenhum produto oficial no catálogo</h4>
          <p className="text-xs text-neutral-500 max-w-sm mt-1">
            Cadastre os itens que sua marca fornece para que eles constem com destaque nos estabelecimentos parceiros.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {itens.map((item) => (
            <div
              key={item.id}
              className="p-5 rounded-3xl bg-white border border-neutral-200/80 shadow-xs flex flex-col justify-between gap-4 hover:border-neutral-300 transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-[#06652D] border border-emerald-200">
                      {item.seloPatrocinador || "Parceiro Oficial"}
                    </span>
                    {item.obrigatorioNoCardapio && (
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-200 flex items-center gap-1">
                        <Lock className="w-3 h-3 text-neutral-500" />
                        Obrigatório
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemover(item.id, item.nome)}
                    aria-label={`Remover ${item.nome} do catálogo`}
                    className="p-2 text-muted-foreground hover:text-red-700 hover:bg-red-50 rounded-lg transition-all"
                    title="Remover produto do catálogo master"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-neutral-100 overflow-hidden shrink-0 border border-neutral-200/80 shadow-2xs">
                    <img
                      src={item.fotoOficialUrl || "/images/demo/coquetel.webp"}
                      alt={item.nome}
                      width={56}
                      height={56}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = "/images/demo/coquetel.webp";
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs uppercase font-bold text-muted-foreground block">
                      {item.categoriaSugerida}
                    </span>
                    <h4 className="text-sm font-bold text-neutral-950 leading-tight">
                      {item.nome}
                    </h4>
                    <span className="text-xs font-bold text-primary mt-1 block tabular-nums">
                      Sugerido: {formatarMoedaBRL(item.precoSugerido)}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground mt-3 line-clamp-2 leading-relaxed">
                  {item.descricaoOficial}
                </p>
              </div>

              <div className="pt-3 border-t border-neutral-100 flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-semibold text-neutral-700">{item.posicaoFixaTopo ? "Fixado no Topo" : "Posição Dinâmica"}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL DE CADASTRO DE ITEM NO CATÁLOGO */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="bg-white border-neutral-200 text-neutral-900 rounded-3xl max-w-md max-h-[90dvh] overflow-y-auto p-6 shadow-xl">
          <DialogHeader className="pr-8">
            <DialogTitle className="text-lg font-bold text-neutral-950 flex items-center gap-2">
              <UtensilsCrossed className="w-5 h-5 text-primary" />
              <span>Cadastrar Produto Oficial da Marca</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSalvarItem} className="space-y-3.5 mt-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                Nome Oficial do Produto
              </label>
              <Input
                type="text"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Chopp Pilsen 500ml"
                required
                className="bg-neutral-50 border-neutral-200 text-neutral-900 focus:bg-white focus:border-primary rounded-xl h-11"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Categoria Sugerida
                </label>
                <Input
                  type="text"
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  placeholder="Ex: Chopps & Cervejas"
                  required
                  className="bg-neutral-50 border-neutral-200 text-neutral-900 focus:bg-white focus:border-primary rounded-xl h-11"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Preço Sugerido (R$)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={precoSugerido}
                  onChange={(e) => setPrecoSugerido(e.target.value)}
                  required
                  className="bg-neutral-50 border-neutral-200 text-neutral-900 focus:bg-white focus:border-primary rounded-xl h-11 tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                Descrição Institucional / Notas Sensoriais
              </label>
              <Input
                type="text"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex: Puro malte filtrado, notas leves de cereais nobres..."
                required
                className="bg-neutral-50 border-neutral-200 text-neutral-900 focus:bg-white focus:border-primary rounded-xl h-11"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider block">
                Foto Oficial do Produto (até 800×800px)
              </label>

              <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-neutral-50 border border-neutral-200">
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-white border border-neutral-200 shrink-0">
                  <img
                    src={previewFoto || fotoUrl || "/images/demo/coquetel.webp"}
                    alt="Prévia do produto oficial"
                    width={64}
                    height={64}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <label className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-xl bg-white border border-neutral-300 hover:border-primary text-xs font-bold text-neutral-800 cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5 text-primary" />
                    <span>{arquivoFoto ? "Trocar imagem" : "Enviar imagem"}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleSelecionarArquivo}
                      className="sr-only"
                    />
                  </label>
                  <p className="text-xs text-muted-foreground leading-snug">
                    Otimizada automaticamente em WebP/JPEG leve para carregamento rápido nos cardápios.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {MAYA_MEDIA_LIBRARY.map((midia) => {
                  const ativa = !arquivoFoto && fotoUrl === midia.url;
                  return (
                    <button
                      key={midia.id}
                      type="button"
                      onClick={() => {
                        setArquivoFoto(null);
                        setPreviewFoto(null);
                        setFotoUrl(midia.url);
                      }}
                      className={`relative aspect-square rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                        ativa ? "border-primary ring-2 ring-primary/20" : "border-neutral-200 hover:border-neutral-400"
                      }`}
                      title={midia.titulo}
                    >
                      <img
                        src={midia.thumbnail}
                        alt={midia.titulo}
                        width={80}
                        height={80}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                Selo Exibido no Cardápio
              </label>
              <Input
                type="text"
                value={selo}
                onChange={(e) => setSelo(e.target.value)}
                placeholder="Ex: Cervejaria Oficial, Parceiro Master"
                required
                className="bg-neutral-50 border-neutral-200 text-neutral-900 focus:bg-white focus:border-primary rounded-xl h-11"
              />
            </div>

            <div className="p-3 bg-neutral-50 border border-neutral-200/80 rounded-2xl space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={obrigatorio}
                  onChange={(e) => setObrigatorio(e.target.checked)}
                  className="rounded border-neutral-300 text-primary focus:ring-primary"
                />
                <span className="text-neutral-700 font-semibold">
                  Obrigatório (o restaurante parceiro não pode remover do cardápio)
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={posicaoTopo}
                  onChange={(e) => setPosicaoTopo(e.target.checked)}
                  className="rounded border-neutral-300 text-primary focus:ring-primary"
                />
                <span className="text-neutral-700 font-semibold">
                  Fixar no Topo da Categoria no Cardápio Digital
                </span>
              </label>
            </div>

            <Button
              type="submit"
              disabled={salvando}
              className="w-full h-11 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs shadow-xs mt-2 flex items-center justify-center gap-2"
            >
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{salvando ? "Salvando Produto..." : "Adicionar ao Catálogo Master"}</span>
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

