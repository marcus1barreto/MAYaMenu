"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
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
  QrCode,
  ArrowRight,
  ShieldCheck,
  BookOpen,
  Copy,
  Check,
} from "lucide-react";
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
  const [slug, setSlug] = useState(initialSlug);
  const [copiado, setCopiado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [mostrarAjustes, setMostrarAjustes] = useState(false);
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
        className="w-[95vw] max-w-xl max-h-[90dvh] flex flex-col overflow-hidden bg-white border border-neutral-200 rounded-3xl p-0 shadow-2xl text-neutral-900"
      >
        {/* TOPO */}
        <div className="bg-primary p-5 sm:p-6 text-primary-foreground text-center shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-white text-xs font-bold uppercase tracking-wider mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            {ehAvaliacao ? "Avaliação gratuita iniciada" : "Emissão de Concessão Digital"}
          </div>
          <DialogTitle className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Seu Passe de Acesso está Pronto!
          </DialogTitle>
          <DialogDescription className="text-xs text-rose-100 max-w-md mx-auto mt-1">
            {ehAvaliacao ? "Sua avaliação Pro está ativa por 30 dias, sem cobrança automática. O MAYaMenu está pronto para começar." : "Receba sua credencial digital. O MAYaMenu está configurado e pronto para o primeiro pedido do salão."}
          </DialogDescription>
        </div>

        <div className="p-5 sm:p-6 space-y-5 flex-1 overflow-y-auto pb-safe-bottom">
          {/* CARTÃO FÍSICO DIGITAL */}
          <div className="relative rounded-2xl bg-neutral-950 text-white p-5 sm:p-6 shadow-xl border border-neutral-800 overflow-hidden">
            <div className="flex items-start justify-between gap-4 border-b border-neutral-800 pb-4 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center font-bold text-lg text-white shadow-md shrink-0">
                  M
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold tracking-wider uppercase text-rose-300 block">
                    MAYaMenu Digital Pass
                  </span>
                  <h3 className="text-lg font-bold text-white leading-tight line-clamp-2">
                    {restauranteNome}
                  </h3>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-950 border border-emerald-700 text-emerald-300 text-xs font-bold uppercase tracking-wider">
                  <ShieldCheck className="w-3.5 h-3.5" />
                   {planoNome} {/* exibir o plano concedido dinamicamente */}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
              {/* QR CODE EMBUTIDO */}
              <div className="flex flex-col items-center justify-center p-3 rounded-xl bg-white text-neutral-950 shadow-inner">
                <QRCodeSVG value={`${urlCardapio}?mesa=1`} size={88} level="M" />
                <span className="text-xs font-bold text-neutral-700 mt-1.5 flex items-center gap-1">
                  <QrCode className="w-3.5 h-3.5 text-primary" />
                  Escanear
                </span>
              </div>

              {/* DADOS DA CONCESSÃO */}
              <div className="sm:col-span-2 space-y-2.5 text-xs">
                <div>
                  <span className="text-xs uppercase font-semibold text-neutral-300 block">
                    {ehAvaliacao ? "Avaliação gratuita ativa" : "Chave de Concessão Oficial"}
                  </span>
                  {ehAvaliacao ? (
                    <p className="text-xs text-neutral-200 mt-1">Acesso completo ao Pro por 30 dias. Entre no painel com o e-mail e a senha cadastrados.</p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <code className="text-sm font-mono font-bold text-rose-300 bg-rose-950/60 px-2.5 py-1 rounded border border-rose-800/60 break-all">{codigoLicenca}</code>
                      <button type="button" onClick={handleCopiarCodigo} aria-label="Copiar chave de concessão" className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-neutral-900 border border-neutral-700 text-neutral-200 hover:text-white hover:border-neutral-500 transition-colors" title="Copiar Código">
                        {copiado ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <span className="text-xs uppercase font-semibold text-neutral-300 block">
                    Endereço Web PWA
                  </span>
                  <a
                    href={`${urlCardapio}?mesa=1`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-neutral-200 hover:text-white underline text-xs break-all block mt-0.5"
                  >
                    /r/{slug}
                  </a>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-300 pt-1">
                  <span className="tabular-nums">Disponibilidade: 99,9%</span>
                  <span>•</span>
                  <span>Acesso Seguro HTTPS</span>
                </div>
              </div>
            </div>
          </div>

          {/* AJUSTES RÁPIDOS OPCIONAIS (EXPANSÍVEL) */}
          <div className="border border-neutral-200 rounded-2xl p-4 bg-neutral-50/70">
            <button
              type="button"
              onClick={() => setMostrarAjustes(!mostrarAjustes)}
              className="w-full min-h-11 flex items-center justify-between gap-2 text-left text-xs font-bold text-neutral-800 hover:text-neutral-950"
            >
              <span className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-primary shrink-0" />
                Ajustes Rápidos Opcionais (Modo do Salão & Link)
              </span>
              <span className="text-xs text-primary font-semibold underline shrink-0">
                {mostrarAjustes ? "Ocultar" : "Personalizar"}
              </span>
            </button>

            {mostrarAjustes && (
              <div className="mt-4 pt-3 border-t border-neutral-200 space-y-4 animate-in fade-in duration-200">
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
                          ? "bg-rose-50 border-primary text-rose-950 ring-1 ring-primary"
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
                          ? "bg-rose-50 border-primary text-rose-950 ring-1 ring-primary"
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
                          ? "bg-rose-50 border-primary text-rose-950 ring-1 ring-primary"
                          : "bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-100"
                      }`}
                    >
                      <div className="text-xs font-bold">Balcão</div>
                      <div className="text-xs text-muted-foreground mt-0.5">Retirada & Autoatendimento</div>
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
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-rose-50/60 border border-rose-200">
            <div className="flex items-center gap-2.5 text-xs text-neutral-800">
              <BookOpen className="w-4 h-4 text-primary flex-shrink-0" />
              <span>Dúvidas de operação? Consulte o manual com FAQ e políticas.</span>
            </div>
            <a
              href="/manual"
              target="_blank"
              rel="noreferrer"
              className="min-h-11 inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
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
              className="w-full h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm rounded-xl shadow-md flex items-center justify-center gap-2"
            >
              <span>{salvando ? "Entrando no Sistema..." : "Entrar no Salão e Começar a Trabalhar"}</span>
              <ArrowRight className="w-4 h-4" />
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleEnviarWhatsApp}
              className="w-full h-11 border-neutral-300 hover:bg-neutral-100 text-neutral-800 font-bold text-xs rounded-xl flex items-center justify-center gap-2"
            >
              <Share2 className="w-4 h-4 text-emerald-700" />
              <span>Salvar Cartão & Enviar Boas-Vindas no WhatsApp</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
