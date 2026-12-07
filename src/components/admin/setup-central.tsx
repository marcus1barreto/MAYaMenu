"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChefHat,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  Scale,
  SlidersHorizontal,
  Sparkles,
  Store,
  Trash2,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/auth-context";
import {
  getQuantidadeMesasOperacionais,
  getStatusPlanoComercial,
} from "@/lib/licenca-limites";
import { notificarToast } from "@/lib/feedback-ui";
import { simularImpressaoTermicaPDF } from "@/lib/thermal-pdf-simulator";
import { SetupMesas } from "./setup-mesas";
import { GestaoEquipe } from "./gestao-equipe";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type {
  ConfigSelfService,
  EspecializacaoId,
  ModalidadeSelfService,
  TaraRecipienteSelfService,
  TipoChavePix,
} from "@/types";
import {
  ESPECIALIZACOES,
  ESPECIALIZACOES_VALIDAS,
  normalizarEspecializacao,
} from "@/lib/especializacoes";
import { normalizarConfigSelfService } from "@/lib/self-service-engine";

const TARAS_PADRAO_ACAITERIA: TaraRecipienteSelfService[] = [
  { id: "copo_300", nome: "Copo 300ml", taraGramas: 15 },
  { id: "copo_500", nome: "Copo 500ml", taraGramas: 22 },
  { id: "tigela_m", nome: "Tigela Média", taraGramas: 38 },
  { id: "tigela_g", nome: "Tigela Grande", taraGramas: 55 },
];

export type SecaoSetup = "mesas" | "equipe" | "pagamentos" | "loja";

interface SetupCentralProps {
  secaoInicial?: string;
}

function normalizarSecaoSetup(raw?: string): SecaoSetup | null {
  if (raw === "mesas" || raw === "mesas_setup") return "mesas";
  if (raw === "equipe") return "equipe";
  if (raw === "pagamentos" || raw === "pix") return "pagamentos";
  if (raw === "loja" || raw === "config") return "loja";
  return null;
}

const TIPOS_CHAVE_PIX: Array<{ id: TipoChavePix; rotulo: string; placeholder: string }> = [
  { id: "cpf", rotulo: "CPF", placeholder: "000.000.000-00" },
  { id: "cnpj", rotulo: "CNPJ", placeholder: "00.000.000/0001-00" },
  { id: "telefone", rotulo: "Celular", placeholder: "+5585999999999" },
  { id: "email", rotulo: "E-mail", placeholder: "financeiro@restaurante.com.br" },
  { id: "aleatoria", rotulo: "Aleatória", placeholder: "Chave EVP do banco" },
];

export function SetupCentral({ secaoInicial }: SetupCentralProps) {
  const { user, restaurante, atualizarRestaurante } = useAuth();
  const router = useRouter();

  const [secao, setSecao] = useState<SecaoSetup | null>(() =>
    normalizarSecaoSetup(secaoInicial)
  );

  // Sincroniza quando a URL mudar (?secao=...)
  useEffect(() => {
    setSecao(normalizarSecaoSetup(secaoInicial));
  }, [secaoInicial]);

  // Estado de Pagamentos & Pix
  const [pixAtivo, setPixAtivo] = useState(
    Boolean(restaurante?.configuracoes?.pixConfig?.ativo)
  );
  const [pixTipoChave, setPixTipoChave] = useState<TipoChavePix>(
    restaurante?.configuracoes?.pixConfig?.tipoChave || "cnpj"
  );
  const [pixChave, setPixChave] = useState(
    restaurante?.configuracoes?.pixConfig?.chave || ""
  );
  const [pixBeneficiario, setPixBeneficiario] = useState(
    restaurante?.configuracoes?.pixConfig?.beneficiario || restaurante?.nome || ""
  );
  const [pixCidade, setPixCidade] = useState(
    restaurante?.configuracoes?.pixConfig?.cidade || restaurante?.municipio || ""
  );
  const [taxaServico, setTaxaServico] = useState<number>(
    restaurante?.configuracoes?.taxaServico !== undefined
      ? restaurante.configuracoes.taxaServico
      : 10
  );
  const [permitirPagamentoAntecipado, setPermitirPagamentoAntecipado] = useState(
    Boolean(restaurante?.configuracoes?.permitirPagamentoAntecipado)
  );

  // Estado de Loja & Operação
  const [modoOperacao, setModoOperacao] = useState<"hibrido" | "com_garcom" | "balcao">(
    restaurante?.configuracoes?.modoOperacao || "hibrido"
  );
  const [modoFilaKds, setModoFilaKds] = useState<"sequencial" | "agrupamento">(
    restaurante?.configuracoes?.modoFilaKds || "sequencial"
  );
  const [whatsappLoja, setWhatsappLoja] = useState<string>(restaurante?.whatsapp || "");
  const [especializacaoLocal, setEspecializacaoLocal] = useState<EspecializacaoId>(() =>
    normalizarEspecializacao(restaurante?.especializacao)
  );
  const [salvandoEspecializacao, setSalvandoEspecializacao] = useState(false);
  const [ssConfig, setSsConfig] = useState<ConfigSelfService>(() =>
    normalizarConfigSelfService(restaurante?.configuracoes?.selfService)
  );
  const [salvandoSelfService, setSalvandoSelfService] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [salvandoWhatsapp, setSalvandoWhatsapp] = useState(false);
  const [baixandoCartao, setBaixandoCartao] = useState(false);

  // Atualiza campos quando o restaurante carrega/atualiza
  useEffect(() => {
    if (!restaurante) return;
    const cfg = restaurante.configuracoes;
    setPixAtivo(Boolean(cfg?.pixConfig?.ativo));
    setPixTipoChave(cfg?.pixConfig?.tipoChave || "cnpj");
    setPixChave(cfg?.pixConfig?.chave || "");
    setPixBeneficiario(cfg?.pixConfig?.beneficiario || restaurante.nome || "");
    setPixCidade(cfg?.pixConfig?.cidade || restaurante.municipio || "");
    setTaxaServico(cfg?.taxaServico !== undefined ? cfg.taxaServico : 10);
    setEspecializacaoLocal(normalizarEspecializacao(restaurante.especializacao));
    setSsConfig(normalizarConfigSelfService(cfg?.selfService));
    setPermitirPagamentoAntecipado(Boolean(cfg?.permitirPagamentoAntecipado));
    setModoOperacao(cfg?.modoOperacao || "hibrido");
    setModoFilaKds(cfg?.modoFilaKds || "sequencial");
    setWhatsappLoja(restaurante.whatsapp || "");
  }, [restaurante]);

  const abrirSecao = (alvo: SecaoSetup | null) => {
    setSecao(alvo);
    if (alvo) {
      router.replace(`/admin/setup?secao=${alvo}`);
    } else {
      router.replace("/admin/setup");
    }
  };

  const salvarConfiguracoes = async (mensagemSucesso: string) => {
    if (!restaurante) return;
    setSalvando(true);
    try {
      await atualizarRestaurante({
        configuracoes: {
          tema: restaurante.configuracoes?.tema || "light",
          corPrimaria: restaurante.configuracoes?.corPrimaria || "#087A35",
          capaUrl: restaurante.configuracoes?.capaUrl || "",
          modoOperacao,
          modoFilaKds,
          taxaServico: Math.max(0, Math.min(30, Number(taxaServico) || 0)),
          permitirPagamentoAntecipado,
          pixConfig: {
            ativo: pixAtivo,
            tipoChave: pixTipoChave,
            chave: pixChave.trim(),
            beneficiario: pixBeneficiario.trim(),
            cidade: pixCidade.trim(),
          },
        },
      });
      notificarToast(mensagemSucesso, "sucesso");
    } catch (err) {
      notificarToast(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar agora. Tente novamente.",
        "erro"
      );
    } finally {
      setSalvando(false);
    }
  };

  const handleBaixarCartaoPng = async (altaResolucao = false) => {
    if (!user) return;
    setBaixandoCartao(true);
    try {
      const idToken = await user.getIdToken();
      const url = altaResolucao
        ? "/api/acesso/cartao-imagem?altaResolucao=1"
        : "/api/acesso/cartao-imagem";
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || "Cartão indisponível para download.");
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = altaResolucao
        ? "cartao-acesso-mayamenu-impressao.png"
        : "cartao-acesso-mayamenu.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
      notificarToast("Cartão de Acesso PNG baixado.", "sucesso");
    } catch (err) {
      notificarToast(
        err instanceof Error ? err.message : "Não foi possível baixar o cartão agora.",
        "aviso"
      );
    } finally {
      setBaixandoCartao(false);
    }
  };

  const statusPlano = getStatusPlanoComercial(restaurante);
  const { capacidadeLicenciada, quantidadeSalao } =
    getQuantidadeMesasOperacionais(restaurante);
  const ehPlanoEssencial =
    statusPlano === "essencial" ||
    statusPlano === "trial_expired" ||
    capacidadeLicenciada === 0;

  const urlPublicaCardapio = (() => {
    const origem =
      typeof window !== "undefined" ? window.location.origin : "https://mayamenu.com.br";
    const slugSeguro = restaurante?.slug ? encodeURIComponent(restaurante.slug) : "";
    return slugSeguro ? `${origem}/r/${slugSeguro}` : `${origem}/r/cardapio`;
  })();

  const handleSalvarEspecializacao = async (novaEsp: EspecializacaoId) => {
    if (!user || novaEsp === especializacaoLocal) return;
    setSalvandoEspecializacao(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/admin/especializacao", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ especializacao: novaEsp }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Não foi possível atualizar a especialização.");
      }
      setEspecializacaoLocal(novaEsp);
      notificarToast(
        `Especialização alterada para ${ESPECIALIZACOES[novaEsp].nome}.`,
        "sucesso"
      );
    } catch (err) {
      notificarToast(
        err instanceof Error ? err.message : "Erro ao salvar especialização.",
        "erro"
      );
    } finally {
      setSalvandoEspecializacao(false);
    }
  };

  const handleAlternarModalidadeSs = (mod: ModalidadeSelfService) => {
    setSsConfig((prev) => {
      const existe = prev.modalidadesAtivas.includes(mod);
      const proximas = existe
        ? prev.modalidadesAtivas.filter((m) => m !== mod)
        : [...prev.modalidadesAtivas, mod];
      return { ...prev, modalidadesAtivas: proximas };
    });
  };

  const handleSalvarSelfService = async () => {
    if (!user) return;
    setSalvandoSelfService(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/admin/self-service", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ selfService: ssConfig }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Não foi possível salvar a configuração de self-service.");
      }
      setSsConfig(normalizarConfigSelfService(data.selfService));
      notificarToast("Configuração de Self-Service Assistido salva com sucesso.", "sucesso");
    } catch (err) {
      notificarToast(
        err instanceof Error ? err.message : "Não foi possível salvar o self-service.",
        "erro"
      );
    } finally {
      setSalvandoSelfService(false);
    }
  };

  const handleSalvarWhatsapp = async () => {
    if (!user) return;
    setSalvandoWhatsapp(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/admin/perfil-loja", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ whatsapp: whatsappLoja }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Não foi possível salvar o WhatsApp.");
      }
      notificarToast("WhatsApp comercial salvo no cardápio público.", "sucesso");
    } catch (err) {
      notificarToast(
        err instanceof Error ? err.message : "Erro ao salvar WhatsApp.",
        "erro"
      );
    } finally {
      setSalvandoWhatsapp(false);
    }
  };

  const handleCopiarLinkCardapio = async () => {
    try {
      await navigator.clipboard.writeText(urlPublicaCardapio);
      notificarToast("Link do cardápio copiado!", "sucesso");
    } catch {
      notificarToast("Não foi possível copiar automaticamente.", "aviso");
    }
  };

  const handleAlterarQuantidadeMesasSalao = async (novaQtd: number) => {
    if (!restaurante || !user) return;
    const valorValido = Math.max(1, Math.min(capacidadeLicenciada, Math.floor(novaQtd)));
    const idToken = await user.getIdToken();
    const res = await fetch("/api/admin/mesas-salao", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ quantidadeMesasSalao: valorValido }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || "Não foi possível salvar a quantidade de mesas.");
    }
  };
  const tituloSecaoAtual =
    secao === "mesas"
      ? "Mesas & QRs"
      : secao === "equipe"
        ? "Equipe & PINs"
        : secao === "pagamentos"
          ? "Pagamentos & Pix"
          : secao === "loja"
            ? "Loja & Operação"
            : "Setup do Estabelecimento";

  const cardsSetup: Array<{
    id: SecaoSetup;
    titulo: string;
    subtitulo: string;
    icone: React.ReactNode;
  }> = [
    {
      id: "mesas",
      titulo: "Mesas & QRs",
      subtitulo: "Quantidade de mesas, praças e QRs",
      icone: <QrCode className="w-5 h-5" />,
    },
    {
      id: "equipe",
      titulo: "Equipe & PINs",
      subtitulo: "Colaboradores, PINs e crachás",
      icone: <Users className="w-5 h-5" />,
    },
    {
      id: "pagamentos",
      titulo: "Pagamentos & Pix",
      subtitulo: "Chave Pix, taxa e cobrança",
      icone: <CreditCard className="w-5 h-5" />,
    },
    {
      id: "loja",
      titulo: "Loja & Operação",
      subtitulo: "Salão/balcão, KDS, Cartão e 80mm",
      icone: <Store className="w-5 h-5" />,
    },
  ];

  const tipoPixMeta =
    TIPOS_CHAVE_PIX.find((t) => t.id === pixTipoChave) || TIPOS_CHAVE_PIX[0];

  return (
    <div className="min-h-screen bg-[#f6f8fc] text-slate-900 flex flex-col">
      {/* CABEÇALHO LIMPO COM RETORNO FIXO */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {secao ? (
              <button
                type="button"
                onClick={() => abrirSecao(null)}
                className="min-h-11 px-3.5 rounded-2xl border border-[#1456a0]/25 bg-[#1456a0]/8 hover:bg-[#1456a0] text-[#123b68] hover:text-white font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors shrink-0"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Setup</span>
              </button>
            ) : (
              <Link
                href="/admin"
                className="min-h-11 px-3.5 rounded-2xl border border-[#1456a0]/25 bg-[#1456a0]/8 hover:bg-[#1456a0] text-[#123b68] hover:text-white font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors shrink-0"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Central</span>
              </Link>
            )}

            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black tracking-tight text-[#0f2942] truncate leading-tight">
                {tituloSecaoAtual}
              </h1>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {restaurante?.nome || "MAYaMenu"}
              </p>
            </div>
          </div>

          {secao && (
            <Link
              href="/admin"
              className="min-h-10 px-3 rounded-xl text-xs font-bold text-slate-500 hover:text-[#1456a0] hover:bg-slate-100 inline-flex items-center shrink-0"
            >
              Central
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* SUB-CENTRAL DE SETUP */}
        {!secao && ehPlanoEssencial && (
          <div className="space-y-5">
            <div>
              <p className="text-sm sm:text-base font-bold text-[#0f2942]">
                Seu Cardápio Digital (Plano Essencial)
              </p>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Divulgue o QR Code do seu cardápio e configure seu WhatsApp para receber pedidos.
              </p>
            </div>

            {/* DESTAQUE 1: QR & LINK DO CARDÁPIO PÚBLICO */}
            <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row items-center gap-5">
              <div className="p-3.5 rounded-2xl bg-white border-2 border-slate-200 shadow-2xs shrink-0">
                <QRCodeSVG
                  value={urlPublicaCardapio}
                  size={140}
                  level="M"
                  fgColor="#0f2942"
                  bgColor="#ffffff"
                />
              </div>

              <div className="flex-1 min-w-0 space-y-3 text-center sm:text-left">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-[#0f2942]">
                    QR Code &amp; Link do Cardápio Público
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Coloque na bio do Instagram, no balcão ou envie direto no WhatsApp dos clientes.
                  </p>
                </div>

                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs text-[#123b68] break-all">
                  {urlPublicaCardapio}
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <Button
                    type="button"
                    onClick={() => void handleCopiarLinkCardapio()}
                    className="min-h-11 px-4 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs gap-1.5"
                  >
                    <Copy className="w-4 h-4" />
                    <span>Copiar Link</span>
                  </Button>

                  <Link
                    href={restaurante?.slug ? `/r/${encodeURIComponent(restaurante.slug)}` : "/"}
                    target="_blank"
                    className="min-h-11 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#123b68] font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4 text-[#1456a0]" />
                    <span>Abrir Cardápio</span>
                  </Link>
                </div>
              </div>
            </section>

            {/* DESTAQUE 2: CARD LOJA & WHATSAPP */}
            <button
              type="button"
              onClick={() => abrirSecao("loja")}
              className="group w-full rounded-3xl bg-white border border-slate-200/90 hover:border-[#1456a0]/45 shadow-xs hover:shadow-md transition-all p-5 text-left flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#1456a0]/10 text-[#1456a0] group-hover:bg-[#1456a0] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                  <Store className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-black text-[#0f2942] leading-snug">
                    Loja, WhatsApp &amp; Cartão PNG
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    {whatsappLoja
                      ? `WhatsApp ativo no Modo Vitrine (${whatsappLoja})`
                      : "Cadastre seu WhatsApp para receber pedidos direto do cardápio"}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-[#1456a0] shrink-0 transition-transform group-hover:translate-x-0.5" />
            </button>

            {/* CONVITE DISCRETO DE UPGRADE PRO (SEM INDUZIR CONFIGURAÇÃO DE MESAS/EQUIPE) */}
            <div className="rounded-3xl bg-blue-50/70 border border-blue-200/80 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-blue-200 text-[#1456a0] flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-black text-[#0f2942]">
                    Quer atender mesas, garçons e cozinha (KDS)?
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    O Plano Pro libera controle de mesas com QR, aplicativo do garçom, KDS da cozinha e Pix na mesa.
                  </p>
                </div>
              </div>
              <Link
                href="/precos"
                className="min-h-11 px-4 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                <span>Conhecer Plano Pro</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}

        {/* SUB-CENTRAL 2×2 DE SETUP (PRO / TRIAL) */}
        {!secao && !ehPlanoEssencial && (
          <div className="space-y-5">
            <div>
              <p className="text-sm sm:text-base font-bold text-[#0f2942]">
                O que você deseja ajustar?
              </p>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Cada área abre em tela própria, sem telas longas nem confusão.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3.5 sm:gap-5">
              {cardsSetup.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => abrirSecao(card.id)}
                  className="group rounded-3xl bg-white border border-slate-200/90 hover:border-[#1456a0]/45 shadow-xs hover:shadow-md transition-all p-4 sm:p-6 text-left flex flex-col justify-between gap-4 min-h-40"
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div className="w-11 h-11 rounded-2xl bg-[#1456a0]/10 text-[#1456a0] group-hover:bg-[#1456a0] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                      {card.icone}
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#1456a0] mt-1 transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-[#0f2942] leading-snug">
                      {card.titulo}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 leading-snug mt-1">
                      {card.subtitulo}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* SEÇÃO 1: MESAS & QRS */}
        {secao === "mesas" && restaurante?.id && (
          ehPlanoEssencial ? (
            <div className="rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-4 shadow-xs">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 text-[#1456a0] flex items-center justify-center">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-black text-[#0f2942]">
                  Mesas &amp; QRs de Salão fazem parte do Plano Pro
                </h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  No Plano Essencial você opera com o Cardápio Digital PWA puro (`/r/{restaurante.slug}`). Faça upgrade quando quiser gerenciar mesas, garçons e cozinha.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Link
                  href="/precos"
                  className="min-h-11 px-5 rounded-2xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs inline-flex items-center gap-1.5"
                >
                  <span>Ver Plano Pro</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => abrirSecao(null)}
                  className="min-h-11 px-5 rounded-2xl text-xs font-bold"
                >
                  Voltar ao Setup
                </Button>
              </div>
            </div>
          ) : (
            <SetupMesas
              restauranteId={restaurante.id}
              maxMesas={capacidadeLicenciada}
              quantidadeSalao={quantidadeSalao}
              onAlterarQuantidadeSalao={handleAlterarQuantidadeMesasSalao}
            />
          )
        )}

        {/* SEÇÃO 2: EQUIPE & PINS */}
        {secao === "equipe" && restaurante?.id && (
          ehPlanoEssencial ? (
            <div className="rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-4 shadow-xs">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 text-[#1456a0] flex items-center justify-center">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-black text-[#0f2942]">
                  Equipe, PINs e Crachás fazem parte do Plano Pro
                </h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  No Plano Essencial o cardápio digital é gerenciado diretamente por você sem necessidade de equipe operacional.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Link
                  href="/precos"
                  className="min-h-11 px-5 rounded-2xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs inline-flex items-center gap-1.5"
                >
                  <span>Ver Plano Pro</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => abrirSecao(null)}
                  className="min-h-11 px-5 rounded-2xl text-xs font-bold"
                >
                  Voltar ao Setup
                </Button>
              </div>
            </div>
          ) : (
            <GestaoEquipe
              restauranteId={restaurante.id}
              nomeRestaurante={restaurante.nome || "MAYaMenu"}
            />
          )
        )}

        {/* SEÇÃO 3: PAGAMENTOS & PIX (CARDS TÁTEIS, ZERO <select>) */}
        {secao === "pagamentos" && (
          <div className="space-y-5">
            {/* Taxa de Serviço */}
            <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-black text-[#0f2942]">
                  Taxa de serviço opcional (%)
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Sugerida no fechamento da conta (0% para não cobrar taxa).
                </p>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[0, 5, 10, 12].map((pct) => {
                  const ativo = taxaServico === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setTaxaServico(pct)}
                      className={`min-h-12 rounded-2xl border-2 text-sm font-black tabular-nums transition-all ${
                        ativo
                          ? "bg-[#1456a0] text-white border-[#1456a0]"
                          : "bg-white text-[#0f2942] border-slate-200 hover:border-[#1456a0]/45"
                      }`}
                    >
                      {pct}%
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Cobrança / Pagamento Antecipado */}
            <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-black text-[#0f2942]">
                  Quando o cliente paga?
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Escolha o formato padrão do seu estabelecimento.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPermitirPagamentoAntecipado(false)}
                  className={`p-4 rounded-2xl border-2 text-left transition-all ${
                    !permitirPagamentoAntecipado
                      ? "border-[#1456a0] bg-[#1456a0]/8"
                      : "border-slate-200 bg-white hover:border-[#1456a0]/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-black text-[#0f2942]">
                      Pagar na mesa ou caixa
                    </span>
                    {!permitirPagamentoAntecipado && (
                      <Check className="w-4 h-4 text-[#1456a0]" />
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Cliente consome normalmente e acerta a conta no final.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setPermitirPagamentoAntecipado(true)}
                  className={`p-4 rounded-2xl border-2 text-left transition-all ${
                    permitirPagamentoAntecipado
                      ? "border-[#1456a0] bg-[#1456a0]/8"
                      : "border-slate-200 bg-white hover:border-[#1456a0]/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-black text-[#0f2942]">
                      Permitir Pix antecipado
                    </span>
                    {permitirPagamentoAntecipado && (
                      <Check className="w-4 h-4 text-[#1456a0]" />
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Libera QR Pix para o cliente pagar antes ou durante o pedido.
                  </p>
                </button>
              </div>
            </section>

            {/* Chave Pix */}
            <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-black text-[#0f2942]">
                    Recebimento via Pix (QR Code)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    O dinheiro cai direto na sua conta — zero taxa do MAYaMenu.
                  </p>
                </div>
                <Button
                  type="button"
                  variant={pixAtivo ? "default" : "outline"}
                  onClick={() => setPixAtivo((v) => !v)}
                  className={`min-h-10 px-4 rounded-xl text-xs font-bold shrink-0 ${
                    pixAtivo ? "bg-[#1456a0] hover:bg-[#0f4582] text-white" : ""
                  }`}
                >
                  {pixAtivo ? "Pix Ativo" : "Ativar Pix"}
                </Button>
              </div>

              {pixAtivo && (
                <div className="space-y-4 pt-2 border-t border-slate-100">
                  <div>
                    <span className="text-xs font-bold uppercase text-slate-500 block mb-2">
                      Tipo de chave Pix
                    </span>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {TIPOS_CHAVE_PIX.map((tipo) => {
                        const ativo = pixTipoChave === tipo.id;
                        return (
                          <button
                            key={tipo.id}
                            type="button"
                            onClick={() => setPixTipoChave(tipo.id)}
                            className={`min-h-11 px-2.5 rounded-xl border-2 text-xs font-bold transition-all ${
                              ativo
                                ? "bg-[#1456a0] text-white border-[#1456a0]"
                                : "bg-white text-[#0f2942] border-slate-200 hover:border-[#1456a0]/45"
                            }`}
                          >
                            {tipo.rotulo}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs font-bold uppercase text-slate-600">
                        Chave Pix ({tipoPixMeta.rotulo})
                      </label>
                      <Input
                        value={pixChave}
                        onChange={(e) => setPixChave(e.target.value)}
                        placeholder={tipoPixMeta.placeholder}
                        className="min-h-11 rounded-xl text-base sm:text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase text-slate-600">
                        Nome do recebedor
                      </label>
                      <Input
                        value={pixBeneficiario}
                        onChange={(e) => setPixBeneficiario(e.target.value)}
                        placeholder="Nome do restaurante ou titular"
                        className="min-h-11 rounded-xl text-base sm:text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase text-slate-600">
                        Cidade
                      </label>
                      <Input
                        value={pixCidade}
                        onChange={(e) => setPixCidade(e.target.value)}
                        placeholder="Ex: Fortaleza"
                        className="min-h-11 rounded-xl text-base sm:text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>

            <Button
              type="button"
              disabled={salvando}
              onClick={() => void salvarConfiguracoes("Pagamentos e Pix salvos com sucesso.")}
              className="w-full min-h-12 rounded-2xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-black text-sm shadow-sm"
            >
              {salvando ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Salvar Pagamentos & Pix"
              )}
            </Button>
          </div>
        )}

        {/* SEÇÃO 4: LOJA & OPERAÇÃO (CARDS TÁTEIS + WHATSAPP + CARTÃO PNG + 80MM) */}
        {secao === "loja" && (
          <div className="space-y-5">
            {/* Especialização do Estabelecimento */}
            <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#1456a0]" />
                  <div>
                    <h2 className="text-base font-black text-[#0f2942]">
                      Especialização do Estabelecimento
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500">
                      Define o motor de montagem, fluxos operacionais permitidos e sugestões de cardápio.
                    </p>
                  </div>
                </div>
                {salvandoEspecializacao && (
                  <Loader2 className="w-4 h-4 animate-spin text-[#1456a0]" />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ESPECIALIZACOES_VALIDAS.map((espId) => {
                  const cfgEsp = ESPECIALIZACOES[espId];
                  const ativo = especializacaoLocal === espId;
                  return (
                    <button
                      key={espId}
                      type="button"
                      disabled={salvandoEspecializacao}
                      onClick={() => void handleSalvarEspecializacao(espId)}
                      className={`p-4 rounded-2xl border-2 text-left transition-all ${
                        ativo
                          ? "border-[#1456a0] bg-[#1456a0]/8"
                          : "border-slate-200 bg-white hover:border-[#1456a0]/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-[#0f2942]">
                          {cfgEsp.nome}
                        </span>
                        {ativo && <Check className="w-4 h-4 text-[#1456a0]" />}
                      </div>
                      <p className="text-xs text-slate-500 mt-1 leading-snug">
                        {cfgEsp.descricaoCurta}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Self-Service Assistido (Buffet / Balança) */}
            {!ehPlanoEssencial && (especializacaoLocal === "acaiteria" || ssConfig.ativo) && (
              <section className="rounded-3xl bg-white border border-purple-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Scale className="w-5 h-5 text-[#54236F]" />
                    <div>
                      <h2 className="text-base font-black text-[#0f2942]">
                        Self-Service Assistido (Buffet / Balança)
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500">
                        Cliente apresenta o QR da comanda; funcionário confere peso/valor e lança na mesma comanda.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-700">
                      {ssConfig.ativo ? "Ativo" : "Desativado"}
                    </span>
                    <Switch
                      checked={ssConfig.ativo}
                      onCheckedChange={(checked) =>
                        setSsConfig((prev) => ({
                          ...prev,
                          ativo: checked,
                          modalidadesAtivas:
                            checked && prev.modalidadesAtivas.length === 0
                              ? ["peso"]
                              : prev.modalidadesAtivas,
                        }))
                      }
                      aria-label="Ativar Self-Service Assistido"
                    />
                  </div>
                </div>

                <div className="space-y-3 pt-1 border-t border-slate-100">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-600 block mb-2">
                      Modalidades de Cobrança Habilitadas
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[
                        { id: "peso" as const, nome: "Por Peso (R$/kg)", desc: "Peso bruto - tara no servidor" },
                        { id: "preco_fixo" as const, nome: "Preço Fixo", desc: "Por pessoa ou buffet livre" },
                        { id: "unidade" as const, nome: "Por Unidade", desc: "Copo ou pote padrão" },
                      ].map((m) => {
                        const selecionada = ssConfig.modalidadesAtivas.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => handleAlternarModalidadeSs(m.id)}
                            className={`p-3 rounded-2xl border-2 text-left transition-all ${
                              selecionada
                                ? "border-[#54236F] bg-purple-50/70"
                                : "border-slate-200 bg-white hover:border-purple-300"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-black text-[#0f2942]">{m.nome}</span>
                              {selecionada && <Check className="w-4 h-4 text-[#54236F]" />}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">{m.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Preços das Modalidades Ativas */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {ssConfig.modalidadesAtivas.includes("peso") && (
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">Preço por Kg (R$)</label>
                        <Input
                          type="number"
                          step="0.10"
                          min="0"
                          value={ssConfig.precoKg || ""}
                          onChange={(e) =>
                            setSsConfig((prev) => ({
                              ...prev,
                              precoKg: Number(e.target.value) || 0,
                            }))
                          }
                          placeholder="Ex.: 69.90"
                          className="h-10 rounded-xl"
                        />
                      </div>
                    )}
                    {ssConfig.modalidadesAtivas.includes("preco_fixo") && (
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">Valor Preço Fixo (R$)</label>
                        <Input
                          type="number"
                          step="0.10"
                          min="0"
                          value={ssConfig.precoFixo || ""}
                          onChange={(e) =>
                            setSsConfig((prev) => ({
                              ...prev,
                              precoFixo: Number(e.target.value) || 0,
                            }))
                          }
                          placeholder="Ex.: 29.90"
                          className="h-10 rounded-xl"
                        />
                      </div>
                    )}
                    {ssConfig.modalidadesAtivas.includes("unidade") && (
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">Valor Unitário (R$)</label>
                        <Input
                          type="number"
                          step="0.10"
                          min="0"
                          value={ssConfig.precoUnidade || ""}
                          onChange={(e) =>
                            setSsConfig((prev) => ({
                              ...prev,
                              precoUnidade: Number(e.target.value) || 0,
                            }))
                          }
                          placeholder="Ex.: 18.00"
                          className="h-10 rounded-xl"
                        />
                      </div>
                    )}
                  </div>

                  {/* Taras de Recipientes (quando Por Peso ativo) */}
                  {ssConfig.modalidadesAtivas.includes("peso") && (
                    <div className="space-y-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">
                          Taras de Recipientes (desconto automático em gramas)
                        </span>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setSsConfig((prev) => ({
                                ...prev,
                                tarasRecipientes: TARAS_PADRAO_ACAITERIA,
                              }))
                            }
                            className="h-8 text-[11px] font-bold rounded-lg"
                          >
                            Carregar taras padrão
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setSsConfig((prev) => ({
                                ...prev,
                                tarasRecipientes: [
                                  ...prev.tarasRecipientes,
                                  {
                                    id: `recip_${Date.now().toString(36)}`,
                                    nome: "Novo recipiente",
                                    taraGramas: 20,
                                  },
                                ],
                              }))
                            }
                            className="h-8 text-[11px] font-bold rounded-lg"
                          >
                            <Plus className="w-3.5 h-3.5 mr-1" />
                            Recipiente
                          </Button>
                        </div>
                      </div>

                      {ssConfig.tarasRecipientes.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          Nenhuma tara cadastrada. O funcionário poderá informar a tara em gramas na hora.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {ssConfig.tarasRecipientes.map((tara, idx) => (
                            <div key={tara.id} className="flex items-center gap-2">
                              <Input
                                value={tara.nome}
                                onChange={(e) =>
                                  setSsConfig((prev) => ({
                                    ...prev,
                                    tarasRecipientes: prev.tarasRecipientes.map((item, i) =>
                                      i === idx ? { ...item, nome: e.target.value } : item
                                    ),
                                  }))
                                }
                                placeholder="Nome (ex.: Copo 500ml)"
                                className="h-9 text-xs bg-white rounded-lg flex-1"
                              />
                              <Input
                                type="number"
                                min="0"
                                max="2000"
                                value={tara.taraGramas}
                                onChange={(e) =>
                                  setSsConfig((prev) => ({
                                    ...prev,
                                    tarasRecipientes: prev.tarasRecipientes.map((item, i) =>
                                      i === idx
                                        ? { ...item, taraGramas: Math.max(0, Math.round(Number(e.target.value) || 0)) }
                                        : item
                                    ),
                                  }))
                                }
                                placeholder="g"
                                className="h-9 w-24 text-xs bg-white rounded-lg tabular-nums"
                              />
                              <span className="text-xs text-slate-500 font-semibold">g</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSsConfig((prev) => ({
                                    ...prev,
                                    tarasRecipientes: prev.tarasRecipientes.filter((_, i) => i !== idx),
                                  }))
                                }
                                aria-label={`Remover ${tara.nome}`}
                                className="size-9 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Complementos do menu + Info do buffet */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">
                          Permitir pedidos complementares do cardápio na mesma comanda (Híbrido)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Ex.: águas, sucos e adicionais do cardápio consolidados junto ao buffet.
                        </span>
                      </div>
                      <Switch
                        checked={ssConfig.permitirComplementosMenu}
                        onCheckedChange={(checked) =>
                          setSsConfig((prev) => ({ ...prev, permitirComplementosMenu: checked }))
                        }
                        aria-label="Permitir pedidos complementares no self-service"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-slate-700">
                        Orientações do Buffet para o Cliente (opcional)
                      </label>
                      <Input
                        value={ssConfig.descricaoBuffet || ""}
                        onChange={(e) =>
                          setSsConfig((prev) => ({ ...prev, descricaoBuffet: e.target.value }))
                        }
                        placeholder="Ex.: Sirva-se à vontade e apresente seu QR Code na balança antes de voltar à mesa."
                        className="h-10 rounded-xl text-xs"
                      />
                    </div>
                  </div>

                  <Button
                    type="button"
                    disabled={salvandoSelfService}
                    onClick={() => void handleSalvarSelfService()}
                    className="w-full sm:w-auto min-h-11 px-5 rounded-xl bg-[#54236F] hover:bg-[#431b59] text-white font-bold text-xs sm:text-sm"
                  >
                    {salvandoSelfService ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                        Salvando Self-Service...
                      </>
                    ) : (
                      "Salvar Self-Service"
                    )}
                  </Button>
                </div>
              </section>
            )}

            {/* WhatsApp Comercial (usado no Modo Vitrine do Plano Essencial e contato direto) */}
            <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-5 h-5 text-[#1456a0]" />
                <div>
                  <h2 className="text-base font-black text-[#0f2942]">
                    WhatsApp Comercial da Loja
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Exibido no cardápio digital para clientes tirarem dúvidas ou enviarem pedidos pelo WhatsApp.
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <Input
                  type="tel"
                  inputMode="tel"
                  value={whatsappLoja}
                  onChange={(e) => setWhatsappLoja(e.target.value)}
                  placeholder="Ex.: 85999999999 (DDD + número)"
                  className="min-h-11 rounded-xl text-base sm:text-sm flex-1"
                />
                <Button
                  type="button"
                  disabled={salvandoWhatsapp}
                  onClick={() => void handleSalvarWhatsapp()}
                  className="min-h-11 px-5 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs sm:text-sm shrink-0"
                >
                  {salvandoWhatsapp ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    "Salvar WhatsApp"
                  )}
                </Button>
              </div>
            </section>

            {/* Modo de Operação e Fila KDS: exibidos apenas em planos com operação de salão */}
            {!ehPlanoEssencial && (
              <>
            {/* Modo de Operação */}
            <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-black text-[#0f2942]">
                  Como seu atendimento funciona?
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Define como os pedidos entram no salão e na cozinha.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: "hibrido" as const,
                    titulo: "Híbrido",
                    desc: "Cliente pede pelo QR e o garçom também lança.",
                  },
                  {
                    id: "com_garcom" as const,
                    titulo: "Só Garçom",
                    desc: "Cliente vê o cardápio e o garçom lança os pedidos.",
                  },
                  {
                    id: "balcao" as const,
                    titulo: "Só Balcão",
                    desc: "Retirada rápida no balcão sem controle de mesas.",
                  },
                ].map((opt) => {
                  const ativo = modoOperacao === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setModoOperacao(opt.id)}
                      className={`p-4 rounded-2xl border-2 text-left transition-all ${
                        ativo
                          ? "border-[#1456a0] bg-[#1456a0]/8"
                          : "border-slate-200 bg-white hover:border-[#1456a0]/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-[#0f2942]">
                          {opt.titulo}
                        </span>
                        {ativo && <Check className="w-4 h-4 text-[#1456a0]" />}
                      </div>
                      <p className="text-xs text-slate-500 mt-1 leading-snug">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Fila da Cozinha (KDS) */}
            <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <ChefHat className="w-5 h-5 text-[#1456a0]" />
                <div>
                  <h2 className="text-base font-black text-[#0f2942]">
                    Organização da Cozinha (KDS)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Escolha como os pedidos aparecem na tela da cozinha.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    id: "sequencial" as const,
                    titulo: "Por ordem de chegada",
                    desc: "Cada comanda aparece na ordem exata em que foi pedida.",
                  },
                  {
                    id: "agrupamento" as const,
                    titulo: "Agrupada por prato",
                    desc: "Reúne pratos iguais para acelerar o preparo em horários de pico.",
                  },
                ].map((opt) => {
                  const ativo = modoFilaKds === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setModoFilaKds(opt.id)}
                      className={`p-4 rounded-2xl border-2 text-left transition-all ${
                        ativo
                          ? "border-[#1456a0] bg-[#1456a0]/8"
                          : "border-slate-200 bg-white hover:border-[#1456a0]/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-[#0f2942]">
                          {opt.titulo}
                        </span>
                        {ativo && <Check className="w-4 h-4 text-[#1456a0]" />}
                      </div>
                      <p className="text-xs text-slate-500 mt-1 leading-snug">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            <Button
              type="button"
              disabled={salvando}
              onClick={() =>
                void salvarConfiguracoes("Configurações da loja salvas com sucesso.")
              }
              className="w-full min-h-12 rounded-2xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-black text-sm shadow-sm"
            >
              {salvando ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Salvar Configurações da Loja"
              )}
            </Button>
              </>
            )}

            {/* Utilidades rápidas: Cartão PNG, Teste 80mm e Manual */}
            <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#1456a0]" />
                <h2 className="text-sm font-black text-[#0f2942]">
                  Utilidades do Estabelecimento
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={baixandoCartao}
                  onClick={() => void handleBaixarCartaoPng(false)}
                  className="min-h-12 rounded-2xl text-xs font-bold justify-start gap-2 px-4"
                >
                  {baixandoCartao ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#1456a0]" />
                  ) : (
                    <Download className="w-4 h-4 text-[#1456a0]" />
                  )}
                  <span>Baixar Cartão PNG</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    simularImpressaoTermicaPDF(
                      `Teste de Impressão - ${restaurante?.nome || "MAYaMenu"}`,
                      [
                        "========================================",
                        `       ${(restaurante?.nome || "MAYAMENU").toUpperCase()}`,
                        "         TESTE DE IMPRESSAO 80MM",
                        "========================================",
                        `Data/Hora: ${new Date().toLocaleString("pt-BR")}`,
                        "Mesa: 01 (Simulacao)",
                        "----------------------------------------",
                        "1x   Porcao Teste               R$ 30,00",
                        "----------------------------------------",
                        "TOTAL:                          R$ 30,00",
                        "========================================",
                      ]
                    )
                  }
                  className="min-h-12 rounded-2xl text-xs font-bold justify-start gap-2 px-4"
                >
                  <Printer className="w-4 h-4 text-[#1456a0]" />
                  <span>Testar Impressora 80mm</span>
                </Button>

                <Link
                  href="/manual"
                  className="min-h-12 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-xs font-bold inline-flex items-center gap-2 px-4 transition-colors"
                >
                  <BookOpen className="w-4 h-4 text-[#1456a0]" />
                  <span>Manual Completo</span>
                </Link>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
