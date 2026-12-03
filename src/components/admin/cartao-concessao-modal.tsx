"use client";

import { useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sparkles,
  ExternalLink,
  Share2,
  Sliders,
  ArrowRight,
  BookOpen,
  Copy,
  Check,
} from "lucide-react";
import { CartaoConcessaoVisual } from "@/components/cartao/cartao-concessao-visual";
import type { ModoOperacao } from "@/types";

interface CartaoConcessaoModalProps {
  restauranteNome: string;
  codigoLicenca: string;
  slug: string;
  whatsapp?: string;
  planoNome?: string;
  modoOperacaoPadrao?: ModoOperacao;
  onConcluir: (ajustes: { modoOperacao: ModoOperacao; slug: string }) => Promise<void> | void;
}

export function CartaoConcessaoModal({
  restauranteNome,
  codigoLicenca,
  slug: initialSlug,
  whatsapp,
  planoNome = "Plano MAYaMenu",
  modoOperacaoPadrao = "hibrido",
  onConcluir,
}: CartaoConcessaoModalProps) {
  const [modoOperacao, setModoOperacao] = useState<ModoOperacao>(modoOperacaoPadrao);
  const [slug] = useState(initialSlug);
  const [copiado, setCopiado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [mostrarAjustes, setMostrarAjustes] = useState(false);
  const [dataEmissaoFormatada] = useState(() =>
    new Intl.DateTimeFormat("pt-BR").format(new Date())
  );
  const ehAvaliacao = codigoLicenca.startsWith("TRIAL-");

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://mayamenu.com.br";
  const urlCardapio = `${baseUrl}/r/${slug}`;
  const urlManual = `${baseUrl}/manual`;

  const handleCopiarCodigo = () => {
    navigator.clipboard.writeText(codigoLicenca);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const handleEnviarWhatsApp = () => {
    const telefoneLimpo = (whatsapp || "").replace(/\D/g, "");
    const ddi = telefoneLimpo.length >= 10 && !telefoneLimpo.startsWith("55") ? `55${telefoneLimpo}` : telefoneLimpo;

    const texto = `Parabéns! Sua conta MAYaMenu (${planoNome}) está ativa!\n\n` +
      `Estabelecimento: ${restauranteNome}\n` +
      (ehAvaliacao ? "Acesso: Avaliação Pro gratuita por 30 dias\n" : `Chave de Acesso: ${codigoLicenca}\n`) +
      `Cardápio Digital: ${urlCardapio}?mesa=1\n` +
      `Manual de Instruções e FAQ: ${urlManual}\n\n` +
      `Guarde esta mensagem. Você pode acessar seu painel a qualquer momento usando seu e-mail e senha cadastrados.`;

    const encoded = encodeURIComponent(texto);
    const waUrl = ddi ? `https://wa.me/${ddi}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
    window.open(waUrl, "_blank");
  };

  const handleFinalizar = async () => {
    setSalvando(true);
    try {
      await onConcluir({ modoOperacao, slug });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent
        showCloseButton={false}
        className="w-[95vw] max-w-xl max-h-[90dvh] flex flex-col overflow-hidden bg-white border border-emerald-900/15 rounded-3xl p-0 shadow-2xl text-neutral-900"
      >
        {/* TOPO VERDE INSTITUCIONAL */}
        <div className="bg-gradient-to-r from-[#064e24] via-[#087A35] to-[#0a8c3e] p-5 sm:p-6 text-white text-center shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-emerald-50 text-xs font-bold uppercase tracking-wider mb-2">
            <Sparkles className="w-3.5 h-3.5 text-emerald-200" />
            {ehAvaliacao ? "Avaliação gratuita iniciada" : "Emissão de Concessão Digital"}
          </div>
          <DialogTitle className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Seu Passe de Acesso está Pronto!
          </DialogTitle>
          <DialogDescription className="text-xs text-emerald-100 max-w-md mx-auto mt-1">
            {ehAvaliacao
              ? "Sua avaliação Pro está ativa por 30 dias, sem cobrança automática. O MAYaMenu está pronto para começar."
              : "Receba sua credencial digital. O MAYaMenu está configurado e pronto para o primeiro pedido do salão."}
          </DialogDescription>
        </div>

        <div className="p-4 sm:p-6 space-y-5 flex-1 overflow-y-auto pb-safe-bottom">
          {/* CENÁRIO DE FUNDO COM CARTÃO HÍBRIDO DE CONCESSÃO */}
          <div className="relative isolate overflow-hidden rounded-3xl bg-[#053b1c] p-3.5 sm:p-5">
            <Image
              src="/fundo-qr-acesso.jpg"
              alt=""
              fill
              sizes="(max-width: 640px) 92vw, 540px"
              className="scale-110 object-cover object-center opacity-25 blur-[14px]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-br from-[#042f16]/90 via-[#065829]/82 to-[#087A35]/78"
            />
            <div className="relative z-10">
              <CartaoConcessaoVisual
                statusBadge={ehAvaliacao ? "Avaliação gratuita ativa" : "Concessão emitida"}
                identificadorEstabelecimento={codigoLicenca}
                estabelecimentoNome={restauranteNome}
                planoNome={planoNome}
                qrValue={`${urlCardapio}?mesa=1`}
                qrLabel="Escanear cardápio digital"
                dataEmissao={dataEmissaoFormatada}
                validadeLabel="30 dias"
                codigoLabel={ehAvaliacao ? "Avaliação Pro gratuita" : "Código de Ativação"}
                codigoAtivacao={ehAvaliacao ? "Acesso via e-mail e senha" : codigoLicenca}
                subtextoCodigo={
                  ehAvaliacao
                    ? "Acesso completo ao Pro por 30 dias. Entre no painel com o e-mail e a senha cadastrados."
                    : undefined
                }
                acaoCopiar={
                  !ehAvaliacao ? (
                    <button
                      type="button"
                      onClick={handleCopiarCodigo}
                      aria-label="Copiar chave de concessão"
                      title="Copiar Código"
                      className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl bg-white border border-emerald-300 text-[#06652D] hover:bg-emerald-50 transition-colors"
                    >
                      {copiado ? <Check className="w-4 h-4 text-[#087A35]" /> : <Copy className="w-4 h-4" />}
                    </button>
                  ) : undefined
                }
                linkCardapio={{ href: `${urlCardapio}?mesa=1`, label: `/r/${slug}` }}
                rodapeNota="Disponibilidade 99,9% • Acesso Seguro HTTPS"
              />
            </div>
          </div>

          {/* AJUSTES RÁPIDOS OPCIONAIS (EXPANSÍVEL) */}
          <div className="border border-emerald-900/15 rounded-2xl p-4 bg-emerald-50/40">
            <button
              type="button"
              onClick={() => setMostrarAjustes(!mostrarAjustes)}
              className="w-full min-h-11 flex items-center justify-between gap-2 text-left text-xs font-bold text-neutral-800 hover:text-neutral-950"
            >
              <span className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#087A35] shrink-0" />
                Ajustes Rápidos Opcionais (Modo do Salão &amp; Link)
              </span>
              <span className="text-xs text-[#06652D] font-semibold underline shrink-0">
                {mostrarAjustes ? "Ocultar" : "Personalizar"}
              </span>
            </button>

            {mostrarAjustes && (
              <div className="mt-4 pt-3 border-t border-emerald-200/80 space-y-4 animate-in fade-in duration-200">
                <div className="space-y-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-700 block">
                    Modo Operacional Inicial
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setModoOperacao("hibrido")}
                      className={`min-h-14 p-3 rounded-xl border text-left transition-all ${
                        modoOperacao === "hibrido"
                          ? "bg-emerald-50 border-[#087A35] text-[#064e24] ring-1 ring-[#087A35]"
                          : "bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-100"
                      }`}
                    >
                      <div className="text-xs font-bold">Híbrido</div>
                      <div className="text-xs text-muted-foreground mt-0.5">Garçom + Pedido no QR da Mesa</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setModoOperacao("com_garcom")}
                      className={`min-h-14 p-3 rounded-xl border text-left transition-all ${
                        modoOperacao === "com_garcom"
                          ? "bg-emerald-50 border-[#087A35] text-[#064e24] ring-1 ring-[#087A35]"
                          : "bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-100"
                      }`}
                    >
                      <div className="text-xs font-bold">Garçom</div>
                      <div className="text-xs text-muted-foreground mt-0.5">Apenas Garçom lança pedidos</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setModoOperacao("balcao")}
                      className={`min-h-14 p-3 rounded-xl border text-left transition-all ${
                        modoOperacao === "balcao"
                          ? "bg-emerald-50 border-[#087A35] text-[#064e24] ring-1 ring-[#087A35]"
                          : "bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-100"
                      }`}
                    >
                      <div className="text-xs font-bold">Balcão</div>
                      <div className="text-xs text-muted-foreground mt-0.5">Retirada &amp; Autoatendimento</div>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="concessao-slug" className="text-xs font-bold uppercase tracking-wider text-neutral-700 block">
                    Link Personalizado do Estabelecimento
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground font-mono">/r/</span>
                    <Input
                      id="concessao-slug"
                      type="text"
                      value={slug}
                      readOnly
                      aria-readonly="true"
                      className="bg-neutral-100 border-neutral-300 text-neutral-700 rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* CANAL PARALELO DE NOTIFICAÇÃO / WHATSAPP / MANUAL */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
            <div className="flex items-center gap-2.5 text-xs text-neutral-800">
              <BookOpen className="w-4 h-4 text-[#087A35] flex-shrink-0" />
              <span>Dúvidas de operação? Consulte o manual com FAQ e políticas.</span>
            </div>
            <a
              href="/manual"
              target="_blank"
              rel="noreferrer"
              className="min-h-11 inline-flex items-center gap-1 text-xs font-bold text-[#06652D] hover:underline"
            >
              Abrir Manual de Instruções
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* BOTÕES DE AÇÃO */}
          <div className="space-y-2.5 pt-2">
            <Button
              type="button"
              onClick={handleFinalizar}
              disabled={salvando}
              className="w-full min-h-12 bg-[#0B57D0] hover:bg-[#0842A0] text-white font-bold text-sm rounded-xl shadow-md flex items-center justify-center gap-2"
            >
              <span>{salvando ? "Entrando no Sistema..." : "Entrar no Salão e Começar a Trabalhar"}</span>
              <ArrowRight className="w-4 h-4" />
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleEnviarWhatsApp}
              className="w-full min-h-11 border-neutral-300 hover:bg-neutral-100 text-neutral-800 font-bold text-xs rounded-xl flex items-center justify-center gap-2"
            >
              <Share2 className="w-4 h-4 text-[#087A35]" />
              <span>Salvar Cartão &amp; Enviar Boas-Vindas no WhatsApp</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
