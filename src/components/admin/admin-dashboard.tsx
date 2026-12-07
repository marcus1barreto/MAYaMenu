"use client";

import React, { useState, useEffect, useMemo } from "react";
import { moduloAtivo } from "@/lib/modules";
import { useAuth } from "@/context/auth-context";
import type {
  MenuItem,
  ComandaCliente,
  HistoricoSessaoMesa,
  TipoChavePix,
  FichaTecnicaItem,
  OpcaoComposicaoGlobal,
  PerfilOperacionalProduto,
} from "@/types";
import { getLimitesLicenca, getPlanoRestaurante, getQuantidadeMesasOperacionais, getStatusPlanoComercial } from "@/lib/licenca-limites";
import { LIMITES_POR_PLANO } from "@/lib/licenca-service";
import { db } from "@/lib/firebase";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { simularImpressaoTermicaPDF } from "@/lib/thermal-pdf-simulator";
import {
  escutarCardapio,
  escutarComandasSalão,
  escutarHistoricoSessoesMesas,
  escutarMetricasConsolidadas,
  marcarComandaPagaFirestore,
  alternarDisponibilidadePrato,
  salvarItemCardapio,
  excluirItemCardapio,
  atenderGarcomFirestore,
  lancarItemManualFirestore,
  trocarOrdemItens,
  fixarItemNoTopo,
  escutarOpcoesComposicao,
} from "@/lib/restaurante-service";
import {
  ROTULOS_PERFIL_OPERACIONAL,
  normalizarEspecializacao,
  obterConfigEspecializacao,
  resolverPerfilOperacionalItem,
} from "@/lib/especializacoes";
import { construirMapaMesasSalao } from "@/lib/salao-operacao";
import { formatarMoedaBRL } from "@/lib/formatadores";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import { GuidedEmptyCardapio } from "./guided-empty-cardapio";
import { ImportarCardapioModal } from "./importar-cardapio-modal";
import { ImportarCardapioIAModal } from "./importar-cardapio-ia-modal";
import { AdminQrScannerModal } from "./admin-qr-scanner-modal";
import { ModificadorBuilder } from "./modificador-builder";
import { BibliotecaOpcoesModal } from "./biblioteca-opcoes-modal";
import { GestaoEquipe } from "./gestao-equipe";
import { SetupMesas } from "./setup-mesas";
import { OnboardingTourCard } from "./onboarding-tour-card";
import { EspecialistaAssistenteModal } from "@/components/suporte/especialista-assistente-modal";
import { FichaTecnicaEditorModal } from "@/components/cozinha/ficha-tecnica-modal";
import { escutarFichasTecnicas } from "@/lib/fichas-tecnicas-service";
import { MAYA_MEDIA_LIBRARY } from "@/lib/maya-media-library";
import { ativarPatrocinioNoRestaurante } from "@/lib/b2b-service";
import {
  criarPreferenciaMercadoPago,
  confirmarPagamentoProBackend,
} from "@/lib/mercadopago-service";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  UtensilsCrossed,
  ChefHat,
  Smartphone,
  ExternalLink,
  LogOut,
  Plus,
  QrCode,
  Check,
  Users,
  Clock,
  Bell,
  Upload,
  Camera,
  Trash2,
  Loader2,
  Lock,
  Sparkles,
  BarChart3,
  ArrowLeft,
  ArrowUpRight,
  MoreHorizontal,
  ArrowUp,
  ArrowDown,
  Pin,
  Settings,
  ListOrdered,
  Layers,
  Zap,
  Percent,
  BookOpen,
  ShieldCheck,
  Globe,
  CheckCircle2,
  Printer,
  SlidersHorizontal,
  Activity,
  HelpCircle,
  FileUp,
  Scale,
} from "lucide-react";
import confetti from "canvas-confetti";
import Link from "next/link";
import Image from "next/image";
import { uploadFotoPrato, excluirFotoPrato } from "@/lib/storage-service";
import {
  UFS_BRASIL,
  normalizarMunicipio,
  normalizarUf,
} from "@/lib/taxonomia-canonica";
import { MesaDetalheModal } from "@/components/salao/mesa-detalhe-modal";
import {
  SelfServiceConferenciaModal,
  type CorrecaoConferenciaSelfService,
  type DestinoConferenciaSelfService,
} from "@/components/salao/self-service-conferencia-modal";
import { type MesaOperacional, type ComandaGarcom } from "@/components/garcom/garcom-view";
import { useCacheMidiaOperacional } from "@/hooks/useCacheMidiaOperacional";

export type ModoPainelAdmin = "operacao" | "gerencial" | "setup";

interface AdminDashboardProps {
  modo?: ModoPainelAdmin;
  secaoInicial?: string;
}

function resolverAbaPorModo(
  modo: ModoPainelAdmin,
  secaoInicial?: string
): "monitor" | "cardapio" | "mesas_setup" | "equipe" | "analytics" {
  if (modo === "operacao") return "monitor";
  if (modo === "gerencial") {
    return secaoInicial === "analytics" ? "analytics" : "cardapio";
  }
  return secaoInicial === "equipe" ? "equipe" : "mesas_setup";
}

export function AdminDashboard({
  modo = "operacao",
  secaoInicial,
}: AdminDashboardProps) {
  const { restaurante, user, logout, atualizarRestaurante } = useAuth();
  const [abaAtiva, setAbaAtiva] = useState<
    "monitor" | "cardapio" | "mesas_setup" | "equipe" | "analytics"
  >(() => resolverAbaPorModo(modo, secaoInicial));

  useEffect(() => {
    setAbaAtiva(resolverAbaPorModo(modo, secaoInicial));
  }, [modo, secaoInicial]);


  useEffect(() => {
    if (modo === "setup" && secaoInicial === "config") {
      setModalConfigAberto(true);
    }
  }, [modo, secaoInicial]);
  const [modalConfigAberto, setModalConfigAberto] = useState(false);
  const [modalProAberto, setModalProAberto] = useState(false);
  const [planoCheckoutSelecionado, setPlanoCheckoutSelecionado] = useState<"essencial_mensal_2026" | "pro_mensal_2026">("essencial_mensal_2026");
  const [agoraPlano, setAgoraPlano] = useState(0);
  const [iniciandoCheckout, setIniciandoCheckout] = useState(false);
  const [avisoCheckout, setAvisoCheckout] = useState<{ tipo: "sucesso" | "erro" | "info"; msg: string } | null>(null);
  const [itensCardapio, setItensCardapio] = useState<MenuItem[]>([]);
  const [carregandoCardapio, setCarregandoCardapio] = useState(true);
  const [tourForcadoAberto, setTourForcadoAberto] = useState(false);
  const [modalEspecialistaAberto, setModalEspecialistaAberto] = useState(false);
  const [maisAcoesCardapioAberto, setMaisAcoesCardapioAberto] = useState(false);
  const [fichasPorItem, setFichasPorItem] = useState<Record<string, FichaTecnicaItem>>({});
  const [itemEditandoFicha, setItemEditandoFicha] = useState<MenuItem | null>(null);
  const [modoOperacao, setModoOperacao] = useState<"com_garcom" | "hibrido" | "balcao">(
    restaurante?.configuracoes?.modoOperacao || "hibrido"
  );
  const [modoFilaKds, setModoFilaKds] = useState<"sequencial" | "agrupamento">(
    restaurante?.configuracoes?.modoFilaKds || "sequencial"
  );
  const [taxaServicoConfig, setTaxaServicoConfig] = useState<number>(
    restaurante?.configuracoes?.taxaServico !== undefined ? restaurante.configuracoes.taxaServico : 10
  );
  const [permitirPagamentoAntecipado, setPermitirPagamentoAntecipado] = useState<boolean>(
    Boolean((restaurante?.configuracoes as any)?.permitirPagamentoAntecipado)
  );
  const [pixAtivo, setPixAtivo] = useState<boolean>(
    restaurante?.configuracoes?.pixConfig?.ativo ?? false
  );
  const [pixTipoChave, setPixTipoChave] = useState<TipoChavePix>(
    restaurante?.configuracoes?.pixConfig?.tipoChave || "cpf"
  );
  const [pixChave, setPixChave] = useState<string>(
    restaurante?.configuracoes?.pixConfig?.chave || ""
  );
  const [pixBeneficiario, setPixBeneficiario] = useState<string>(
    restaurante?.configuracoes?.pixConfig?.beneficiario || restaurante?.nome || ""
  );
  const [pixCidade, setPixCidade] = useState<string>(
    restaurante?.configuracoes?.pixConfig?.cidade || ""
  );
  const [ufRestaurante, setUfRestaurante] = useState<string>(
    restaurante?.uf || ""
  );
  const [municipioRestaurante, setMunicipioRestaurante] = useState<string>(
    restaurante?.municipio || restaurante?.configuracoes?.pixConfig?.cidade || ""
  );
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  const [erroConfig, setErroConfig] = useState<string | null>(null);
  const [scannerBalcaoAberto, setScannerBalcaoAberto] = useState(false);
  const [modalImportarCardapioAberto, setModalImportarCardapioAberto] = useState(false);
  const [modalImportarIAAberto, setModalImportarIAAberto] = useState(false);
  const [opcoesGlobais, setOpcoesGlobais] = useState<OpcaoComposicaoGlobal[]>([]);
  const [modalBibliotecaAberto, setModalBibliotecaAberto] = useState(false);
  const [feedbackBalcao, setFeedbackBalcao] = useState<string | null>(null);
  const [subAbaAnalytics, setSubAbaAnalytics] = useState<"geral" | "laboratorio">("geral");
  const [sessoesHistorico, setSessoesHistorico] = useState<HistoricoSessaoMesa[]>([]);
  const [metricasConsolidadas, setMetricasConsolidadas] = useState<{
    totalFaturado: number;
    totalSessoes: number;
    totalClientes: number;
  } | null>(null);

  // Estados para Gestão de Patrocínio & Extensão Cumulativa (+6 meses)
  const [voucherPatrocinioInput, setVoucherPatrocinioInput] = useState("");
  const [ativandoPatrocinio, setAtivandoPatrocinio] = useState(false);
  const [erroPatrocinio, setErroPatrocinio] = useState<string | null>(null);
  const [sucessoPatrocinio, setSucessoPatrocinio] = useState<string | null>(null);

  const handleAtivarPatrocinio = async () => {
    const cod = voucherPatrocinioInput.trim().toUpperCase();
    if (!cod) {
      setErroPatrocinio("Informe o código do voucher.");
      return;
    }
    if (!restaurante?.id) return;

    setAtivandoPatrocinio(true);
    setErroPatrocinio(null);
    setSucessoPatrocinio(null);

    try {
      const res = await ativarPatrocinioNoRestaurante({
        restauranteId: restaurante.id,
        nomeRestaurante: restaurante.nome,
        slugRestaurante: restaurante.slug,
        codigoVoucher: cod,
      });

      if (!res.sucesso) {
        setErroPatrocinio(res.mensagem || "Não foi possível validar este voucher.");
        return;
      }

      setSucessoPatrocinio(
        `Patrocínio ativado com sucesso! Foram adicionados +${res.mesesAdicionados || 6} meses ao seu plano PRO.`
      );
      setVoucherPatrocinioInput("");
    } catch (err: any) {
      setErroPatrocinio(err?.message || "Falha ao ativar patrocínio.");
    } finally {
      setAtivandoPatrocinio(false);
    }
  };

  // O retorno do checkout é apenas uma indicação; a confirmação real vem do backend/PSP.
  useEffect(() => {
    if (typeof window === "undefined" || !user?.uid || !restaurante?.id) return;

    const params = new URLSearchParams(window.location.search);
    const statusPagamento = params.get("status_pagamento");
    if (!statusPagamento) return;

    const attemptId = params.get("attempt") || "";
    const paymentId = params.get("payment_id") || params.get("collection_id") || undefined;
    const limparRetorno = () => {
      window.history.replaceState({}, "", window.location.pathname);
    };

    if (statusPagamento === "falha") {
      setAvisoCheckout({
        tipo: "erro",
        msg: "O checkout não foi finalizado. Nenhuma assinatura foi ativada. Você pode tentar novamente.",
      });
      limparRetorno();
      return;
    }

    if (statusPagamento !== "sucesso" && statusPagamento !== "pendente") {
      limparRetorno();
      return;
    }

    if (!attemptId) {
      setAvisoCheckout({
        tipo: "erro",
        msg: "Não foi possível identificar a tentativa de pagamento. Nenhuma alteração foi feita na assinatura.",
      });
      limparRetorno();
      return;
    }

    let cancelado = false;
    (async () => {
      try {
        const resultado = await confirmarPagamentoProBackend({ attemptId, paymentId });
        if (cancelado) return;

        if (resultado.sucesso && resultado.status === "approved") {
          try {
            confetti({ particleCount: 90, spread: 60, origin: { y: 0.6 } });
          } catch {
            // A animação é opcional; não interfere na confirmação financeira.
          }
          setAvisoCheckout({
            tipo: "sucesso",
            msg: "Pagamento confirmado pelo Mercado Pago. Seu plano MAYaMenu está ativo.",
          });
        } else if (["pending", "in_process", "authorized"].includes(resultado.status)) {
          setAvisoCheckout({
            tipo: "info",
            msg: "O Mercado Pago ainda não confirmou a compensação. A assinatura será ativada automaticamente após a aprovação.",
          });
        } else {
          setAvisoCheckout({
            tipo: "erro",
            msg: "O pagamento não foi aprovado. Nenhuma assinatura foi ativada.",
          });
        }
      } catch (err: any) {
        if (cancelado) return;
        console.error("Falha ao confirmar pagamento no backend:", err);
        setAvisoCheckout({
          tipo: "erro",
          msg: err?.message || "Não foi possível confirmar o pagamento. Nenhuma ativação foi realizada.",
        });
      } finally {
        if (!cancelado) limparRetorno();
      }
    })();

    return () => {
      cancelado = true;
    };
  }, [restaurante?.id, user?.uid]);

  // Inicia o Checkout Oficial do Mercado Pago. O servidor define preço, titular,
  // referência externa, URLs de retorno e URL do webhook.
  const handleIniciarCheckoutMercadoPago = async () => {
    if (!restaurante?.id) return;
    setIniciandoCheckout(true);
    setAvisoCheckout(null);

    try {
      const data = await criarPreferenciaMercadoPago({
        restauranteId: restaurante.id,
        planoId: planoCheckoutSelecionado,
      });

      if (!data.sucesso || !data.initPoint) {
        setAvisoCheckout({
          tipo: "erro",
          msg: "Não foi possível criar a sessão de pagamento no Mercado Pago.",
        });
        return;
      }

      window.location.assign(data.initPoint);
    } catch (err: any) {
      setAvisoCheckout({
        tipo: "erro",
        msg: err?.message || "Erro de conexão com o serviço de pagamentos.",
      });
    } finally {
      setIniciandoCheckout(false);
    }
  };

  // Escuta o histórico de sessões encerradas e métricas agregadas apenas na aba de Analytics
  useEffect(() => {
    if (!restaurante?.id || abaAtiva !== "analytics") return;
    const unsub = escutarHistoricoSessoesMesas(restaurante.id, (dados) => {
      setSessoesHistorico(dados);
    });
    const unsubMetricas = escutarMetricasConsolidadas(restaurante.id, (dados) => {
      setMetricasConsolidadas(dados);
    });
    return () => {
      unsub();
      unsubMetricas();
    };
  }, [restaurante?.id, abaAtiva]);

  // Sincroniza cardápio apenas quando necessário (Cardápio, Salão ao Vivo ou modo Gerencial)
  const precisaCardapio =
    abaAtiva === "cardapio" || abaAtiva === "monitor" || modo === "gerencial";
  useEffect(() => {
    if (!restaurante?.id || !precisaCardapio) return;

    setCarregandoCardapio(true);
    const unsub = escutarCardapio(restaurante.id, (novosItens) => {
      setItensCardapio(novosItens);
      setCarregandoCardapio(false);
    });
    const unsubOpcoes = escutarOpcoesComposicao(restaurante.id, (opcoes) => {
      setOpcoesGlobais(opcoes);
    });

    return () => {
      unsub();
      unsubOpcoes();
    };
  }, [restaurante?.id, precisaCardapio]);

  // Sincroniza fichas técnicas do Chef apenas na aba de Cardápio
  useEffect(() => {
    if (!restaurante?.id || abaAtiva !== "cardapio") return;
    const unsubFichas = escutarFichasTecnicas(restaurante.id, setFichasPorItem);
    return () => {
      unsubFichas();
    };
  }, [restaurante?.id, abaAtiva]);

  // Pré-cache operacional leve das fotos otimizadas do cardápio ativo (/admin)
  useCacheMidiaOperacional(
    restaurante?.id,
    [
      restaurante?.configuracoes?.logoUrl,
      ...itensCardapio.map((i) => i.fotoUrl),
      ...Object.values(fichasPorItem).map((f) => f.fotoReferenciaUrl),
    ],
    Boolean(restaurante?.id && precisaCardapio)
  );

  // Controle de Mesas do Salão (sincronizadas com Firestore conforme o limite do plano)
  const { maxItensMenu } = getLimitesLicenca(restaurante);
  const { quantidadeSalao: maxMesas } = getQuantidadeMesasOperacionais(restaurante);
  const statusPlanoComercial = getStatusPlanoComercial(restaurante, agoraPlano);
  const planoComOperacao = statusPlanoComercial === "trial" || statusPlanoComercial === "pro" || statusPlanoComercial === "legacy";
  const moduloGarcomAtivo = moduloAtivo("mod.garcom_salao") && planoComOperacao;
  const moduloAnalyticsAtivo = moduloAtivo("mod.analytics_historico") && (statusPlanoComercial === "trial" || statusPlanoComercial === "pro");
  useEffect(() => {
    setAgoraPlano(Date.now());
    const intervalo = window.setInterval(() => setAgoraPlano(Date.now()), 60_000);
    return () => window.clearInterval(intervalo);
  }, []);

  useEffect(() => {
    if (statusPlanoComercial === "essencial" || statusPlanoComercial === "trial_expired") {
      setAbaAtiva("cardapio");
      if (modo !== "gerencial") {
        // Reavalia também durante a sessão: o fim do trial não pode deixar
        // uma tela operacional aberta até o próximo login.
        window.location.replace("/admin/gerencial");
      }
    }
  }, [statusPlanoComercial, modo, secaoInicial]);
  const [mesasKdsAtivas, setMesasKdsAtivas] = useState<number[]>([]);

  useEffect(() => {
    if (!restaurante?.id || abaAtiva !== "monitor") {
      setMesasKdsAtivas([]);
      return;
    }
    const qKds = query(
      collection(db, "restaurantes", restaurante.id, "kds_tickets"),
      where("status", "in", ["a_fazer", "em_preparo", "pronto"])
    );
    const unsub = onSnapshot(
      qKds,
      (snap) => {
        const nums = new Set<number>();
        snap.docs.forEach((d) => {
          const data = d.data() || {};
          if (data.status === "a_fazer" || data.status === "em_preparo" || data.status === "pronto") {
            const n = Number(data.numeroMesa ?? data.mesa);
            if (Number.isFinite(n) && n > 0) nums.add(n);
          }
        });
        setMesasKdsAtivas(Array.from(nums));
      },
      () => {
        // Silencia erro caso sessão ainda esteja propagando
      }
    );
    return () => unsub();
  }, [restaurante?.id, abaAtiva]);

  const [mesas, setMesas] = useState<MesaOperacional[]>(() => {
    const mapaLimpo: MesaOperacional[] = [];
    for (let i = 1; i <= maxMesas; i++) {
      mapaLimpo.push({ numero: i, status: "livre", comandas: [] });
    }
    return mapaLimpo;
  });
  const [comandas, setComandas] = useState<(ComandaCliente & { refPath?: string })[]>([]);
  const [mesaSelecionada, setMesaSelecionada] = useState<MesaOperacional | null>(null);
  const [modalMesaAberto, setModalMesaAberto] = useState(false);
  const [conferenciaSelfServiceAlvo, setConferenciaSelfServiceAlvo] = useState<{
    destino: DestinoConferenciaSelfService | null;
    correcao?: CorrecaoConferenciaSelfService | null;
  } | null>(null);

  // Escuta comandas ativas (arquivada == false) apenas quando o Monitor do Salão está ativo
  useEffect(() => {
    if (!restaurante?.id || abaAtiva !== "monitor") return;

    const unsub = escutarComandasSalão(restaurante.id, (lista) => {
      setComandas(lista);
      const mapa = construirMapaMesasSalao(lista, maxMesas);
      setMesas(Array.from(mapa.values()));
      setMesaSelecionada((prevSelecionada) => {
        if (!prevSelecionada) return null;
        return mapa.get(prevSelecionada.numero) || {
          numero: prevSelecionada.numero,
          status: "livre",
          comandas: [],
        };
      });
    });

    return () => unsub();
  }, [restaurante?.id, maxMesas, abaAtiva]);

  // Agrupamento O(M) memoizado do cardápio por categoria (priorizando patrocinadas no topo)
  const categoriasCardapioOrdenadas = useMemo(() => {
    const porCategoria = new Map<string, MenuItem[]>();
    const catsPatrocinadas = new Set<string>();

    for (const item of itensCardapio) {
      const cat = item.categoria || "Geral";
      const lista = porCategoria.get(cat);
      if (lista) lista.push(item);
      else porCategoria.set(cat, [item]);

      if (
        item.origemPatrocinadorId ||
        item.seloPatrocinador ||
        (item as { posicaoFixaTopo?: boolean }).posicaoFixaTopo
      ) {
        catsPatrocinadas.add(cat);
      }
    }

    const nomesOrdenados = [
      ...Array.from(porCategoria.keys()).filter((c) => catsPatrocinadas.has(c)),
      ...Array.from(porCategoria.keys()).filter((c) => !catsPatrocinadas.has(c)),
    ];

    return nomesOrdenados.map((catNome) => {
      const itensOrdenados = (porCategoria.get(catNome) || []).slice().sort((a, b) => {
        const aPat = Boolean(
          a.origemPatrocinadorId ||
            a.seloPatrocinador ||
            (a as { posicaoFixaTopo?: boolean }).posicaoFixaTopo
        );
        const bPat = Boolean(
          b.origemPatrocinadorId ||
            b.seloPatrocinador ||
            (b as { posicaoFixaTopo?: boolean }).posicaoFixaTopo
        );
        if (aPat && !bPat) return -1;
        if (!aPat && bPat) return 1;
        return (a.ordem ?? 0) - (b.ordem ?? 0);
      });
      return {
        catNome,
        itensDaCat: itensOrdenados,
        temPatrocinadoNestaCat: catsPatrocinadas.has(catNome),
      };
    });
  }, [itensCardapio]);

  // Métricas memoizadas do Analytics (single-pass O(S + M) sem múltiplos sorts)
  const analyticsResumo = useMemo(() => {
    let totalFaturado = 0;
    let totalClientes = 0;
    const mapaMesas = new Map<number, { faturamento: number; vezesOcupada: number }>();
    for (let i = 1; i <= maxMesas; i += 1) {
      mapaMesas.set(i, { faturamento: 0, vezesOcupada: 0 });
    }

    for (const s of sessoesHistorico) {
      const sub = Number(s.subtotalTotal) || 0;
      totalFaturado += sub;
      totalClientes += Number(s.quantidadePagantes) || 1;
      const num = Number(s.mesa);
      if (num && mapaMesas.has(num)) {
        const atual = mapaMesas.get(num)!;
        atual.faturamento += sub;
        atual.vezesOcupada += 1;
      }
    }

    const totalSessoes = sessoesHistorico.length;
    const ticketMedio = totalSessoes > 0 ? totalFaturado / totalSessoes : 0;

    const arrayMesas: Array<{ numero: number; faturamento: number; vezesOcupada: number }> = [];
    let maxFaturamento = 1;
    let maisOcupada: { numero: number; faturamento: number; vezesOcupada: number } | undefined;
    let menosOcupada: { numero: number; faturamento: number; vezesOcupada: number } | undefined;

    for (const [numero, dados] of mapaMesas.entries()) {
      const item = { numero, faturamento: dados.faturamento, vezesOcupada: dados.vezesOcupada };
      arrayMesas.push(item);
      if (item.faturamento > maxFaturamento) maxFaturamento = item.faturamento;
      if (!maisOcupada || item.vezesOcupada > maisOcupada.vezesOcupada) maisOcupada = item;
      if (!menosOcupada || item.vezesOcupada < menosOcupada.vezesOcupada) menosOcupada = item;
    }

    return {
      totalFaturado,
      totalSessoes,
      ticketMedio,
      totalClientes,
      arrayMesas,
      maxFaturamento,
      maisOcupada,
      menosOcupada,
    };
  }, [sessoesHistorico, maxMesas]);

  const handleAbrirMesa = (num: number) => {
    const mesaEncontrada = mesas.find((m) => m.numero === num) || {
      numero: num,
      status: "livre" as const,
      comandas: [],
    };
    setMesaSelecionada(mesaEncontrada);
    setModalMesaAberto(true);
  };

  const handleMarcarComoPago = async (mesaNumero: number, clienteId: string): Promise<boolean> => {
    if (!restaurante?.id) return false;
    try {
      // O backend (fecharComandaBackend) quita a comanda e registra atomicamente
      // o lançamento imutável em movimentacoes_caixa na mesma transação.
      await marcarComandaPagaFirestore(restaurante.id, mesaNumero, clienteId);
    } catch (err) {
      console.error("Falha ao confirmar pagamento da comanda:", err);
      notificarToast(err instanceof Error ? err.message : "Não foi possível confirmar o pagamento.", "erro");
      return false;
    }

    setMesas((prev) =>
      prev.map((m) => {
        if (m.numero !== mesaNumero) return m;
        const novasComandas = m.comandas.map((c) =>
          c.id === clienteId ? { ...c, status: "pago" as const } : c
        );
        const todasPagas = novasComandas.every((c) => c.status === "pago");
        return {
          ...m,
          status: todasPagas ? ("paga_ocupada" as const) : m.status,
          comandas: novasComandas,
        };
      })
    );

    setMesaSelecionada((prev) => {
      if (!prev || prev.numero !== mesaNumero) return prev;
      const novas = prev.comandas.map((c) =>
        c.id === clienteId ? { ...c, status: "pago" as const } : c
      );
      const todasPagas = novas.every((c) => c.status === "pago");
      return {
        ...prev,
        status: todasPagas ? ("paga_ocupada" as const) : prev.status,
        comandas: novas,
      };
    });
    return true;
  };

  const handleLiberarMesa = async (mesaNumero: number): Promise<boolean> => {
    if (!restaurante?.id) return false;
    const mesaAlvo = mesas.find((m) => m.numero === mesaNumero);
    const comandasIds = mesaAlvo ? mesaAlvo.comandas.map((c) => c.id) : [];
    if (comandasIds.length === 0) {
      notificarToast("Não há comandas identificadas para liberar esta mesa.", "aviso");
      return false;
    }

    try {
      const { liberarMesaFirestore } = await import("@/lib/restaurante-service");
      await liberarMesaFirestore(restaurante.id, mesaNumero, comandasIds);
      const { doc, updateDoc, serverTimestamp } = await import("firebase/firestore");
      const { db } = await import("@/lib/firebase");
      await updateDoc(
        doc(db, "restaurantes", restaurante.id, "mesas", String(mesaNumero)),
        { statusEstrutural: "livre", atualizadoEm: serverTimestamp() }
      ).catch(() => { });
    } catch (err) {
      console.error("Falha ao liberar mesa no backend:", err);
      notificarToast(err instanceof Error ? err.message : "Não foi possível liberar a mesa.", "erro");
      return false;
    }

    // Só limpa o estado local após o backend confirmar o arquivamento de todas as comandas.
    setMesas((prev) =>
      prev.map((m) =>
        m.numero === mesaNumero ? { ...m, status: "livre", comandas: [] } : m
      )
    );
    setMesaSelecionada(null);
    setModalMesaAberto(false);
    return true;
  };

  const handleConfirmarComandaBalcao = async (payload: {
    mesaNumero: number | string;
    clienteId: string;
    nomeCliente: string;
    total: number;
    ticket: any;
  }) => {
    const numMesa = Number(payload.mesaNumero) || 1;
    if (!restaurante?.id) return;

    const pagamentoConfirmado = await handleMarcarComoPago(numMesa, payload.clienteId);
    if (!pagamentoConfirmado) return;

    if (modoOperacao === "balcao") {
      const mesaLiberada = await handleLiberarMesa(numMesa);
      if (!mesaLiberada) {
        setFeedbackBalcao(
          `Pagamento confirmado para ${payload.nomeCliente}, mas a mesa permanece ocupada até regularizar as demais comandas.`
        );
        setTimeout(() => setFeedbackBalcao(null), 7000);
        return;
      }
    }

    setFeedbackBalcao(
      `Pagamento confirmado e comanda da Mesa ${payload.mesaNumero} (${payload.nomeCliente}) baixada com sucesso!`
    );
    setTimeout(() => setFeedbackBalcao(null), 5000);
  };

  const handleAtenderGarcom = async (mesaNumero: number, clienteId: string) => {
    if (!restaurante?.id) return;
    try {
      await atenderGarcomFirestore(restaurante.id, mesaNumero, clienteId);
    } catch (err) {
      console.error("Falha ao desarmar chamado no Firestore:", err);
      notificarToast(err instanceof Error ? err.message : "Não foi possível encerrar o chamado.", "erro");
      return;
    }

    setMesas((prev) =>
      prev.map((m) => {
        if (m.numero !== mesaNumero) return m;
        const novasComandas = m.comandas.map((c) =>
          c.id === clienteId && c.chamadoGarcom
            ? { ...c, chamadoGarcom: { ...c.chamadoGarcom, ativo: false } }
            : c
        );
        const aindaTemChamado = novasComandas.some((c) => c.chamadoGarcom?.ativo);
        return { ...m, chamandoGarcom: aindaTemChamado, comandas: novasComandas };
      })
    );

    setMesaSelecionada((prev) => {
      if (!prev || prev.numero !== mesaNumero) return prev;
      const novasComandas = prev.comandas.map((c) =>
        c.id === clienteId && c.chamadoGarcom
          ? { ...c, chamadoGarcom: { ...c.chamadoGarcom, ativo: false } }
          : c
      );
      const aindaTemChamado = novasComandas.some((c) => c.chamadoGarcom?.ativo);
      return { ...prev, chamandoGarcom: aindaTemChamado, comandas: novasComandas };
    });
  };

  const handleLancarItemManual = (
    mesaNumero: number,
    clienteNome: string,
    item: MenuItem,
    quantidade: number,
    observacao?: string,
    composicao?: {
      modificadores: import("@/types").ModificadorSelecionadoPedido[];
      precoUnitarioFinal: number;
    }
  ) => {
    const precoUnitario = composicao?.precoUnitarioFinal ?? item.precoBase;
    const precoFinal = Number((precoUnitario * quantidade).toFixed(2));

    let clienteIdDestino: string | undefined = undefined;

    setMesas((prev) =>
      prev.map((m) => {
        if (m.numero === mesaNumero) {
          const comandaExistente = m.comandas.find(
            (c) => c.nomeCliente.toLowerCase() === clienteNome.toLowerCase()
          );

          let novasComandas: ComandaGarcom[];
          if (comandaExistente) {
            clienteIdDestino = comandaExistente.id;
            novasComandas = m.comandas.map((c) =>
              c.id === comandaExistente.id
                ? {
                  ...c,
                  subtotal: c.subtotal + precoFinal,
                  itens: [
                    ...c.itens,
                    {
                      nome: item.nome,
                      quantidade,
                      precoFinal: precoUnitario,
                      modificadores: composicao?.modificadores,
                      perfilOperacional: item.perfilOperacional,
                    },
                  ],
                }
                : c
            );
          } else {
            const novoCId = `cli-${Date.now().toString(36)}`;
            clienteIdDestino = novoCId;
            const novaComanda: ComandaGarcom = {
              id: novoCId,
              nomeCliente: clienteNome,
              subtotal: precoFinal,
              status: "aguardando_pratos",
              itens: [
                {
                  nome: item.nome,
                  quantidade,
                  precoFinal: precoUnitario,
                  modificadores: composicao?.modificadores,
                  perfilOperacional: item.perfilOperacional,
                },
              ],
            };
            novasComandas = [...m.comandas, novaComanda];
          }

          return {
            ...m,
            status: "ocupada",
            comandas: novasComandas,
          };
        }
        return m;
      })
    );

    setMesaSelecionada((prev) => {
      if (!prev || prev.numero !== mesaNumero) return prev;
      const comandaExistente = prev.comandas.find(
        (c) => c.nomeCliente.toLowerCase() === clienteNome.toLowerCase()
      );
      if (comandaExistente) {
        return {
          ...prev,
          status: "ocupada",
          comandas: prev.comandas.map((c) =>
            c.id === comandaExistente.id
              ? {
                ...c,
                subtotal: c.subtotal + precoFinal,
                itens: [
                  ...c.itens,
                  {
                    nome: item.nome,
                    quantidade,
                    precoFinal: precoUnitario,
                    modificadores: composicao?.modificadores,
                    perfilOperacional: item.perfilOperacional,
                  },
                ],
              }
              : c
          ),
        };
      }
      return {
        ...prev,
        status: "ocupada",
        comandas: [
          ...prev.comandas,
          {
            id: `cli-${Date.now().toString(36)}`,
            nomeCliente: clienteNome,
            subtotal: precoFinal,
            status: "aguardando_pratos",
            itens: [
              {
                nome: item.nome,
                quantidade,
                precoFinal: precoUnitario,
                modificadores: composicao?.modificadores,
                perfilOperacional: item.perfilOperacional,
              },
            ],
          },
        ],
      };
    });

    // Injeção real no Firestore para o KDS da Cozinha / Estação
    if (restaurante?.id) {
      lancarItemManualFirestore({
        restauranteId: restaurante.id,
        slug: restaurante.slug,
        mesaNumero,
        clienteNome,
        clienteId: clienteIdDestino,
        item,
        quantidade,
        observacao,
        modificadores: composicao?.modificadores,
        precoUnitarioFinal: precoUnitario,
      }).catch((err) => {
        console.warn("Falha ao injetar item lançado manualmente no Firestore pelo Admin:", err);
      });
    }
  };

  // Toggle de item ativo/pausado instantâneo conectado ao Firestore
  const handleToggleAtivo = async (id: string) => {
    const itemAtual = itensCardapio.find((it) => it.id === id);
    if (!itemAtual) return;
    const novoStatus = !itemAtual.ativo;

    // Atualização otimista imediata na UI
    setItensCardapio((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ativo: novoStatus } : item))
    );

    if (restaurante?.id) {
      try {
        await alternarDisponibilidadePrato(restaurante.id, id, novoStatus);
      } catch (err) {
        console.warn("Falha ao sincronizar disponibilidade do prato:", err);
      }
    }
  };

  // Modal de Adicionar / Editar Prato
  const [modalPratoAberto, setModalPratoAberto] = useState(false);
  const [isEditandoPrato, setIsEditandoPrato] = useState(false);
  const [itemEmEdicao, setItemEmEdicao] = useState<Partial<MenuItem> | null>(null);
  const [salvandoPrato, setSalvandoPrato] = useState(false);
  const [arquivoFoto, setArquivoFoto] = useState<File | null>(null);
  const [previewFoto, setPreviewFoto] = useState<string | null>(null);
  const [enviandoFoto, setEnviandoFoto] = useState(false);

  const configEspecializacao = useMemo(
    () => obterConfigEspecializacao(restaurante?.especializacao),
    [restaurante?.especializacao]
  );

  const handleAbrirNovoPrato = () => {
    setIsEditandoPrato(false);
    setArquivoFoto(null);
    setPreviewFoto(null);
    setItemEmEdicao({
      id: `item-${Date.now().toString(36)}`,
      nome: "",
      categoria: configEspecializacao.categoriasSugeridas[0] || "Hambúrgueres",
      descricao: "",
      precoBase: 30,
      tempoPreparoEstimado: 15,
      perfilOperacional: configEspecializacao.perfilOperacionalPadrao,
      ativo: true,
      fotoUrl: "",
      grupoModificadores: [],
    });
    setModalPratoAberto(true);
  };

  const handleEditarPrato = (item: MenuItem) => {
    setIsEditandoPrato(true);
    setArquivoFoto(null);
    setPreviewFoto(item.fotoUrl || null);
    setItemEmEdicao({ ...item });
    setModalPratoAberto(true);
  };

  const handleFotoSelecionada = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Limite de 5MB
    if (file.size > 5 * 1024 * 1024) {
      notificarToast("A imagem selecionada ultrapassa o limite de 5 MB. Escolha uma imagem menor.", "aviso");
      return;
    }

    if (previewFoto && previewFoto.startsWith("blob:")) {
      URL.revokeObjectURL(previewFoto);
    }
    setArquivoFoto(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewFoto(objectUrl);
    e.target.value = "";
  };

  const handleRemoverFoto = () => {
    if (previewFoto && previewFoto.startsWith("blob:")) {
      URL.revokeObjectURL(previewFoto);
    }
    setArquivoFoto(null);
    setPreviewFoto(null);
    if (itemEmEdicao) {
      setItemEmEdicao({ ...itemEmEdicao, fotoUrl: "" });
    }
  };

  const handleSalvarPrato = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemEmEdicao || !itemEmEdicao.nome?.trim() || !restaurante?.id) return;

    setSalvandoPrato(true);
    let fotoUrlFinal = itemEmEdicao.fotoUrl?.trim() || "";

    // 1. Se o lojista selecionou uma nova foto, faz upload no Storage primeiro
    if (arquivoFoto) {
      setEnviandoFoto(true);
      try {
        const urlUpload = await uploadFotoPrato(restaurante.id, arquivoFoto);

        // Se já existia uma foto antiga no Storage antes da troca, remove para não deixar lixo
        if (
          itemEmEdicao.fotoUrl &&
          itemEmEdicao.fotoUrl !== urlUpload &&
          (itemEmEdicao.fotoUrl.includes("firebasestorage.googleapis.com") ||
            itemEmEdicao.fotoUrl.includes("storage.googleapis.com"))
        ) {
          excluirFotoPrato(itemEmEdicao.fotoUrl).catch((err) =>
            console.warn("Aviso ao limpar foto anterior no Storage:", err)
          );
        }

        fotoUrlFinal = urlUpload;
      } catch (uploadErr) {
        console.error("Falha ao enviar foto para o Storage:", uploadErr);
        // Resiliência: avisa o usuário mas permite continuar o salvamento dos dados do prato
        notificarToast("Não foi possível enviar a foto no momento. O prato será salvo com as informações de texto.", "aviso");
      } finally {
        setEnviandoFoto(false);
      }
    }

    // 2. Salva o prato no Firestore
    try {
      // Se for novo item, coloca na última posição da categoria
      const itensMesmaCat = itensCardapio.filter(
        (i) => (i.categoria || "Geral") === (itemEmEdicao.categoria?.trim() || "Geral")
      );
      const ordemCalculada =
        itemEmEdicao.ordem !== undefined
          ? itemEmEdicao.ordem
          : itensMesmaCat.length;

      const itemPronto: MenuItem = {
        id: itemEmEdicao.id || `item-${Date.now().toString(36)}`,
        nome: itemEmEdicao.nome.trim(),
        categoria: itemEmEdicao.categoria?.trim() || "Geral",
        descricao: itemEmEdicao.descricao?.trim() || "",
        precoBase: Number(itemEmEdicao.precoBase) || 0,
        tempoPreparoEstimado:
          itemEmEdicao.tempoPreparoEstimado !== undefined
            ? Math.max(1, Number(itemEmEdicao.tempoPreparoEstimado))
            : 15,
        ativo: itemEmEdicao.ativo !== undefined ? itemEmEdicao.ativo : true,
        ordem: ordemCalculada,
        fotoUrl: fotoUrlFinal,
        perfilOperacional: resolverPerfilOperacionalItem(
          restaurante?.especializacao,
          itemEmEdicao.perfilOperacional
        ),
        grupoModificadores: itemEmEdicao.grupoModificadores || [],
      };

      await salvarItemCardapio(restaurante.id, itemPronto);
      setModalPratoAberto(false);
      setItemEmEdicao(null);
      setArquivoFoto(null);
      setPreviewFoto(null);
    } catch (err) {
      console.warn("Falha ao salvar prato:", err);
    } finally {
      setSalvandoPrato(false);
    }
  };

  // Sistema de Ordenação Tátil (sem drag-and-drop): Move item para cima ou para baixo
  const handleMoverItem = async (item: MenuItem, direcao: "cima" | "baixo") => {
    if (!restaurante?.id) return;
    const cat = item.categoria || "Geral";
    const itensDaCat = itensCardapio
      .filter((i) => (i.categoria || "Geral") === cat)
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));

    const indexAtual = itensDaCat.findIndex((i) => i.id === item.id);
    if (indexAtual === -1) return;

    const indexAlvo = direcao === "cima" ? indexAtual - 1 : indexAtual + 1;
    if (indexAlvo < 0 || indexAlvo >= itensDaCat.length) return;

    const itemAlvo = itensDaCat[indexAlvo];
    const ordemAtual = item.ordem ?? indexAtual;
    const ordemAlvo = itemAlvo.ordem ?? indexAlvo;

    try {
      await trocarOrdemItens(
        restaurante.id,
        { id: item.id, ordem: ordemAtual },
        { id: itemAlvo.id, ordem: ordemAlvo }
      );
    } catch (err) {
      console.error("Falha ao reordenar pratos:", err);
    }
  };

  // Sistema de Ordenação Tátil: Fixa o prato imediatamente no topo (ordem: 0)
  const handleFixarTopo = async (item: MenuItem) => {
    if (!restaurante?.id) return;
    const cat = item.categoria || "Geral";
    const itensDaCat = itensCardapio
      .filter((i) => (i.categoria || "Geral") === cat)
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));

    try {
      await fixarItemNoTopo(restaurante.id, item.id, itensDaCat);
    } catch (err) {
      console.error("Falha ao fixar prato no topo:", err);
    }
  };

  const handleExcluirPrato = async (id: string, fotoUrl?: string) => {
    const itemAlvo = itensCardapio.find((it) => it.id === id);
    if (itemAlvo && ((itemAlvo as any).bloqueadoParaExclusao || (itemAlvo as any).origemPatrocinadorId)) {
      notificarToast(
        "Este produto faz parte do programa de patrocínio oficial e não pode ser excluído enquanto a concessão estiver ativa. Você pode ajustar o preço ou pausar a disponibilidade.",
        "aviso",
        7000
      );
      return;
    }

    const confirmou = await confirmarAcao({
      titulo: "Excluir prato do cardápio",
      descricao: "Tem certeza que deseja excluir este prato do cardápio?",
      textoConfirmar: "Excluir prato",
      destrutivo: true,
    });
    if (!confirmou) return;
    if (restaurante?.id) {
      try {
        await excluirItemCardapio(restaurante.id, id, fotoUrl);
      } catch (err) {
        console.warn("Falha ao excluir prato:", err);
      }
    }
  };

  const handleSalvarConfiguracoes = async (): Promise<boolean> => {
    setSalvandoConfig(true);
    setErroConfig(null);
    try {
      await atualizarRestaurante({
        configuracoes: {
          tema: restaurante?.configuracoes?.tema || "white-label",
          corPrimaria: restaurante?.configuracoes?.corPrimaria || "#EA1D2C",
          capaUrl: restaurante?.configuracoes?.capaUrl || "",
          modoOperacao,
          modoFilaKds,
          taxaServico: Number(taxaServicoConfig) || 0,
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

      const ufNormalizada = normalizarUf(ufRestaurante) || "";
      const municipioNormalizado =
        normalizarMunicipio(municipioRestaurante || pixCidade) || "";
      const alterouLocalizacao =
        ufNormalizada !== (restaurante?.uf || "") ||
        municipioNormalizado !== (restaurante?.municipio || "");

      if (alterouLocalizacao) {
        try {
          await atualizarRestaurante({
            uf: ufNormalizada,
            municipio: municipioNormalizado,
          });
        } catch (err) {
          console.warn(
            "Aviso ao persistir UF/Município (aguardando atualização de regras Firestore):",
            err
          );
        }
      }
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Não foi possível salvar as configurações da loja. Tente novamente.";
      console.error("Falha ao salvar configurações da loja:", err);
      setErroConfig(msg);
      return false;
    } finally {
      setSalvandoConfig(false);
    }
  };

  const slug = restaurante?.slug || "";
  const urlPublica = slug ? `/r/${slug}` : "/admin";

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col transition-colors duration-200">
      {(statusPlanoComercial === "trial" || statusPlanoComercial === "trial_expired" || statusPlanoComercial === "legacy" || statusPlanoComercial === "essencial") && (
        <div className="bg-neutral-950 text-white border-b border-neutral-800 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{statusPlanoComercial === "trial" ? "Avaliação Pro ativa por 30 dias. Ao final, escolha Essencial ou Pro; não haverá cobrança automática." : statusPlanoComercial === "trial_expired" ? "Seu acesso expirou. Contrate Essencial ou Pro para continuar; nenhum valor será cobrado automaticamente." : "Conheça os planos atuais do MAYaMenu."}</span>
          <button type="button" onClick={() => setModalProAberto(true)} className="rounded-xl bg-[#1456a0] hover:bg-[#0f4582] px-3 py-1.5 text-white font-bold">{statusPlanoComercial === "trial" ? "Ver planos" : statusPlanoComercial === "essencial" ? "Conhecer o Pro" : "Escolher plano"}</button>
        </div>
      )}

      {/* BARRA SUPERIOR DO PAINEL SEPARADA POR CONTEXTO DE ROTA */}
      <header className="px-4 sm:px-6 py-3 bg-card border-b border-border flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {user && !user.uid.startsWith("qr_setor_") && !user.uid.startsWith("pin_") && (
            <Link
              href="/admin"
              className="min-h-11 sm:min-h-10 px-3 rounded-xl border border-[#1456a0]/25 bg-[#1456a0]/8 hover:bg-[#1456a0] text-[#123b68] hover:text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors shrink-0"
              title="Voltar para a Central de Módulos"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Central</span>
            </Link>
          )}
          <div className="w-9 h-9 rounded-xl bg-[#1456a0] flex items-center justify-center font-black text-white shadow-md shrink-0">
            M
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h1 className="text-base sm:text-lg font-black tracking-tight leading-tight truncate">
                {restaurante?.nome || "Painel MAYaMenu"}
              </h1>
              {restaurante?.patrocinio?.ativo ? (
                <span className="hidden sm:inline-flex text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 items-center gap-1 shrink-0 shadow-2xs">
                  <Sparkles className="w-2.5 h-2.5 text-amber-600" />
                  Patrocinado por {restaurante.patrocinio.patrocinadorNome}
                </span>
              ) : (statusPlanoComercial === "pro" || statusPlanoComercial === "trial") ? (
                <span className="hidden sm:inline-flex text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#123b68] border border-blue-200 items-center gap-1 shrink-0 shadow-2xs">
                  <Sparkles className="w-2.5 h-2.5 text-[#1456a0]" />
                   {statusPlanoComercial === "trial" ? "Avaliação Pro • 30 dias" : "Plano Pro ativo"}
                </span>
              ) : (
                <div className="hidden sm:flex items-center gap-1.5">
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#123b68] border border-blue-200">
                    {statusPlanoComercial === "essencial" ? "Plano Essencial" : statusPlanoComercial === "trial_expired" ? "Acesso expirado" : "Plano legado"}
                  </span>
                  {modo !== "operacao" && (
                    <button
                      type="button"
                      onClick={() => setModalConfigAberto(true)}
                      className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                      title="Possui um voucher de patrocinador? Clique para ativar"
                    >
                      <span>Voucher</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground truncate">
              {modo === "operacao"
                ? "Operação • Salão & Balcão"
                : modo === "gerencial"
                  ? "Cardápio & Resultados"
                  : "Setup • Mesas, Equipe & Loja"}
            </p>
          </div>
        </div>

        {/* SELETOR PRINCIPAL DE ROTAS: no mobile a Nave-Mãe usa o botão ← Central (evita 3 barras empilhadas) */}
        <nav
          aria-label="Alternar área do painel"
          className={`order-3 lg:order-none w-full lg:w-auto items-center gap-1 p-1 bg-muted/70 border border-border rounded-2xl shadow-2xs ${
            user && !user.uid.startsWith("qr_setor_") && !user.uid.startsWith("pin_")
              ? "hidden lg:flex"
              : planoComOperacao
                ? "grid grid-cols-3 lg:flex"
                : "grid grid-cols-1"
          }`}
        >
          {planoComOperacao && (
            <Link href="/admin/operacao" className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${modo === "operacao" ? "bg-card text-foreground shadow-xs border border-border/80" : "text-muted-foreground hover:text-foreground"}`}>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" /><span>Operação</span>
              {mesas.filter((m) => m.status !== "livre").length > 0 && <Badge className="bg-amber-500 text-neutral-950 text-xs font-black px-1.5 py-0 h-4">{mesas.filter((m) => m.status !== "livre").length}</Badge>}
            </Link>
          )}
          <Link href="/admin/gerencial" className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${modo === "gerencial" ? "bg-card text-foreground shadow-xs border border-border/80" : "text-muted-foreground hover:text-foreground"}`}>
            <BarChart3 className="w-3.5 h-3.5 text-[#1456a0] shrink-0" /><span>Cardápio</span>
          </Link>
          {planoComOperacao && (
            <Link href="/admin/setup" className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${modo === "setup" ? "bg-card text-foreground shadow-xs border border-border/80" : "text-muted-foreground hover:text-foreground"}`}>
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#1456a0] shrink-0" /><span>Setup</span>
            </Link>
          )}
        </nav>

        {/* AÇÕES CONTEXTUAIS DA ROTA ATUAL */}
        <div className="flex flex-wrap items-center gap-2">
          {modo === "operacao" && (
            <>
              {planoComOperacao && (
              <Button
                type="button"
                onClick={() => setScannerBalcaoAberto(true)}
                className="bg-amber-400 hover:bg-amber-500 text-neutral-950 font-bold text-xs min-h-11 sm:min-h-10 px-3.5 rounded-xl flex items-center gap-1.5 shadow-xs transition-all active:scale-95"
                title="Escanear comanda do cliente no balcão para baixa imediata"
              >
                <QrCode className="w-4 h-4 text-neutral-950" />
                <span className="hidden sm:inline">Escanear Comanda</span>
              </Button>
              )}

              {planoComOperacao && (
              <Link
                href={restaurante?.id ? `/cozinha?r=${encodeURIComponent(restaurante.id)}` : "/cozinha"}
                target="_blank"
                className="hidden md:inline-flex bg-card border border-border hover:bg-muted text-amber-900 font-bold text-xs min-h-11 sm:min-h-10 px-3.5 rounded-xl items-center gap-1.5 transition-colors"
              >
                <ChefHat className="w-4 h-4 text-amber-800" />
                <span>KDS Cozinha</span>
                <ExternalLink className="w-3 h-3 opacity-60" />
              </Link>
              )}

              <Link
                href={moduloGarcomAtivo ? (restaurante?.id ? `/garcom?r=${encodeURIComponent(restaurante.id)}` : "/garcom") : "/precos"}
                target="_blank"
                className="hidden md:inline-flex relative group bg-card border border-border hover:bg-muted text-[#123b68] font-bold text-xs min-h-11 sm:min-h-10 px-3.5 rounded-xl items-center gap-1.5 shadow-2xs hover:border-blue-300 transition-all"
                title={!moduloGarcomAtivo ? "Disponível no plano Pro" : "Abrir o Terminal de Pedidos e Atendimento do Garçom em nova aba"}
              >
                <UtensilsCrossed className="w-4 h-4 text-[#1456a0]" />
                 <span>App Garçom</span>
                  {!moduloGarcomAtivo && (
                   <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-xs font-bold uppercase text-amber-900">
                     PRO
                   </span>
                  )}
                <ExternalLink className="w-3 h-3 opacity-60" />
              </Link>

              <Link
                href={planoComOperacao ? `${urlPublica}?mesa=1` : urlPublica}
                target="_blank"
                className="bg-card border border-border hover:bg-muted text-foreground font-bold text-xs min-h-11 sm:min-h-10 px-3.5 rounded-xl inline-flex items-center gap-1.5 transition-colors"
                title="Visualizar o cardápio digital como cliente"
              >
                <Smartphone className="w-4 h-4 text-primary" />
                <span className="hidden md:inline">Cardápio PWA</span>
                <ExternalLink className="w-3 h-3 opacity-60" />
              </Link>

              <Button
                type="button"
                variant="ghost"
                onClick={() => setTourForcadoAberto((v) => !v)}
                aria-label="Abrir guia rápido"
                className="text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl text-xs min-h-11 sm:min-h-10 px-3 flex items-center gap-1"
                title="Abrir Guia Rápido (Tour de 4 passos)"
              >
                <HelpCircle className="w-4 h-4" />
                <span className="hidden xl:inline">Guia</span>
              </Button>
            </>
          )}

          {modo === "gerencial" && (
            <Link
              href={planoComOperacao ? `${urlPublica}?mesa=1` : urlPublica}
              target="_blank"
              className="bg-card border border-border hover:bg-muted text-foreground font-bold text-xs min-h-11 sm:min-h-10 px-3.5 rounded-xl inline-flex items-center gap-1.5 transition-colors"
              title="Visualizar o cardápio publicado para os clientes"
            >
              <Smartphone className="w-4 h-4 text-primary" />
              <span>Ver Cardápio PWA</span>
              <ExternalLink className="w-3 h-3 opacity-60" />
            </Link>
          )}

          {modo === "setup" && (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-muted/60 border border-border/80 rounded-xl">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModalConfigAberto(true)}
                className="text-foreground hover:bg-card font-bold text-xs min-h-11 sm:min-h-9 px-3 rounded-lg flex items-center gap-1.5"
                title="Ajustes da Loja, Pix, Taxa e Aparência"
              >
                <Settings className="w-4 h-4 text-primary" />
                <span>Loja &amp; Pix</span>
              </Button>

              <Button
                type="button"
                variant="ghost"
                onClick={() =>
                  simularImpressaoTermicaPDF(`Teste de Impressão - ${restaurante?.nome || "MAYaMenu"}`, [
                    "========================================",
                    `       ${(restaurante?.nome || "MAYAMENU").toUpperCase()}`,
                    "         TESTE DE IMPRESSAO 80MM",
                    "========================================",
                    `Data/Hora: ${new Date().toLocaleString("pt-BR")}`,
                    "Mesa: 01 (Simulacao)",
                    "----------------------------------------",
                    "QTD  ITEM                       VALOR",
                    "----------------------------------------",
                    "1x   Porcao Teste               R$ 30,00",
                    "     + Acompanha: Farofa        R$  0,00",
                    "----------------------------------------",
                    "Subtotal:                       R$ 30,00",
                    "Taxa de Servico (10%):          R$  3,00",
                    "TOTAL:                          R$ 33,00",
                    "========================================",
                    "   Simulador Termico PDF - MAYaMenu",
                  ])
                }
                aria-label="Testar impressão térmica 80mm"
                className="text-muted-foreground hover:text-foreground hover:bg-card font-semibold text-xs min-h-11 sm:min-h-9 px-3 rounded-lg flex items-center gap-1.5"
                title="Simulador de Impressora Térmica (PDF 80mm)"
              >
                <Printer className="w-4 h-4" />
                <span className="hidden sm:inline">Teste 80mm</span>
              </Button>

              <Link
                href="/manual"
                target="_blank"
                className="text-muted-foreground hover:text-foreground hover:bg-card font-semibold text-xs min-h-11 sm:min-h-9 px-3 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                title="Abrir Manual Completo"
              >
                <BookOpen className="w-4 h-4 text-primary" />
                <span className="hidden sm:inline">Manual</span>
              </Link>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => setModalEspecialistaAberto(true)}
            className="bg-card border-border hover:bg-muted text-foreground font-bold text-xs min-h-11 sm:min-h-10 px-3.5 rounded-xl flex items-center gap-1.5"
            title="Abrir Central de Ajuda Contextual com IA"
          >
            <HelpCircle className="w-4 h-4 text-primary" />
            <span className="hidden sm:inline">Ajuda IA</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            onClick={logout}
            className="text-muted-foreground hover:text-[#1456a0] hover:bg-muted rounded-xl text-xs h-9 px-2.5 transition-colors"
            title="Sair do Painel"
          >
            <LogOut className="w-3.5 h-3.5" />
          </Button>
        </div>
      </header>

      {/* BANNER DE FEEDBACK VISUAL DO BALCÃO */}
      {feedbackBalcao && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 text-center text-emerald-800 text-xs font-bold flex items-center justify-center gap-2 animate-in fade-in">
          <Check className="w-3.5 h-3.5 text-emerald-600" />
          <span>{feedbackBalcao}</span>
        </div>
      )}

      {/* BANNER DE AVISO DO CHECKOUT / PAGAMENTO */}
      {avisoCheckout && (
        <div
          className={`px-4 py-2.5 text-center text-xs font-bold flex items-center justify-between gap-3 border-b animate-in fade-in ${avisoCheckout.tipo === "sucesso"
            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
            : avisoCheckout.tipo === "info"
              ? "bg-blue-50 border-blue-200 text-blue-900"
              : "bg-blue-50 border-blue-200 text-[#123b68]"
            }`}
        >
          <div className="flex items-center justify-center gap-2 mx-auto">
            {avisoCheckout.tipo === "sucesso" ? (
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : avisoCheckout.tipo === "info" ? (
              <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-[#1456a0] shrink-0" />
            )}
            <span>{avisoCheckout.msg}</span>
          </div>
          <button
            type="button"
            onClick={() => setAvisoCheckout(null)}
            className="text-muted-foreground hover:text-foreground text-xs p-1"
            title="Fechar aviso"
          >
            ✕
          </button>
        </div>
      )}

      {/* SUB-NAVEGAÇÃO 100% VISÍVEL NO MOBILE (SEM CORTE HORIZONTAL) */}
      {modo !== "operacao" && (
        <div className="border-b border-border px-4 sm:px-6 bg-card/70">
          <div className="max-w-5xl mx-auto py-2">
            {modo === "gerencial" ? (
              <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setAbaAtiva("cardapio")}
                  className={`min-h-11 sm:min-h-9 py-2 px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
                    abaAtiva === "cardapio"
                      ? "bg-[#1456a0]/10 text-[#123b68] border border-[#1456a0]/30 shadow-2xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  <UtensilsCrossed className="w-4 h-4 text-[#1456a0] shrink-0" />
                  <span>Cardápio ({itensCardapio.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => { if (moduloAnalyticsAtivo) setAbaAtiva("analytics"); }}
                  disabled={!moduloAnalyticsAtivo}
                  className={`min-h-11 sm:min-h-9 py-2 px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 relative group ${
                    abaAtiva === "analytics"
                      ? "bg-[#1456a0]/10 text-[#123b68] border border-[#1456a0]/30 shadow-2xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  <BarChart3 className="w-4 h-4 text-[#1456a0] shrink-0" />
                  <span>Inteligência</span>
                  {!moduloAnalyticsAtivo && (
                    <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 top-full mt-1 z-50 whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 py-1 text-xs font-bold text-white shadow-lg">
                      Disponível na versão Pro
                    </span>
                  )}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setAbaAtiva("mesas_setup")}
                  className={`min-h-11 sm:min-h-9 py-2 px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
                    abaAtiva === "mesas_setup"
                      ? "bg-[#1456a0]/10 text-[#123b68] border border-[#1456a0]/30 shadow-2xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  <QrCode className="w-4 h-4 text-[#1456a0] shrink-0" />
                  <span>Mesas &amp; QRs</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAbaAtiva("equipe")}
                  className={`min-h-11 sm:min-h-9 py-2 px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 ${
                    abaAtiva === "equipe"
                      ? "bg-[#1456a0]/10 text-[#123b68] border border-[#1456a0]/30 shadow-2xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  <Users className="w-4 h-4 text-[#1456a0] shrink-0" />
                  <span>Equipe &amp; PINs</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CONTEÚDO PRINCIPAL (MAIS ACIMA NO VIEWPORT) */}
      <main className="flex-1 px-4 sm:px-6 py-3.5 sm:py-4 max-w-5xl w-full mx-auto">
        {(() => {
          const alertasComunicacao = mesas.flatMap((m) =>
            (m.comandas || [])
              .filter((c) => c.chamadoGarcom?.ativo || c.status === "conta_pedida")
              .map((c) => ({
                mesa: m.numero,
                tipo: c.status === "conta_pedida" ? "Pediu a conta" : (c.chamadoGarcom?.motivo || "Solicita atendimento"),
              }))
          );
          if (alertasComunicacao.length === 0) return null;
          return (
            <div className="mb-4 rounded-2xl border border-blue-300 bg-blue-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm font-bold text-[#123b68]">
                Comunicações de Mesa:{" "}
                {alertasComunicacao
                  .map((a) => `Mesa ${a.mesa} (${a.tipo})`)
                  .join(" • ")}
              </div>
              {abaAtiva !== "monitor" && (
                <Link
                  href="/admin/operacao"
                  className="px-3 py-1.5 rounded-lg bg-[#1456a0] hover:bg-[#0f4582] text-white text-xs font-bold"
                >
                  Ver Salão ao Vivo
                </Link>
              )}
            </div>
          );
        })()}
        {(() => {
          const anomaliasCozinha = mesasKdsAtivas.filter((num) => {
            const mesaSalao = mesas.find((m) => Number(m.numero) === num);
            return !mesaSalao || (mesaSalao.status === "livre" && (mesaSalao.comandas?.length ?? 0) === 0);
          });
          if (anomaliasCozinha.length === 0) return null;
          return (
            <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm font-bold text-amber-900">
                Divergência detectada: há pedido ativo na Cozinha para {anomaliasCozinha.map((m) => `Mesa ${m}`).join(", ")} que ainda não apareceu no salão.
              </div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
              >
                Sincronizar
              </button>
            </div>
          );
        })()}
        {/* ABA: CARDÁPIO */}
        {abaAtiva === "cardapio" && (
          <div className="space-y-4">
            {carregandoCardapio ? (
              <div className="py-20 flex flex-col items-center justify-center space-y-3">
                <Loader2 className="w-8 h-8 text-[#2874c7] animate-spin" />
                <p className="text-xs font-bold text-muted-foreground">Carregando cardápio...</p>
              </div>
            ) : itensCardapio.length === 0 ? (
              /* TRILHA RÁPIDA + GUIDED EMPTY STATE */
              <div className="space-y-4">
                <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-blue-200 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-[#1456a0]">
                      <Sparkles className="w-3.5 h-3.5" />
                      Coloque no ar em poucos minutos
                    </span>
                    <h2 className="text-base font-black text-[#123b68]">
                      1. Importe seu cardápio com IA &bull; 2. Revise &bull; 3. Compartilhe{" "}
                      <span className="font-mono text-xs sm:text-sm">/r/{restaurante?.slug || "seu-restaurante"}</span>
                    </h2>
                    <p className="text-xs text-slate-600">
                      Envie uma foto ou PDF do cardápio atual para a IA estruturar categorias, preços e adicionais automaticamente — ou cadastre o 1º item abaixo.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      onClick={() => setModalImportarIAAberto(true)}
                      className="min-h-11 px-5 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-black text-xs flex items-center gap-2 shadow-md shadow-blue-900/20"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Importar Cardápio com IA (Foto ou PDF)</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setModalImportarCardapioAberto(true)}
                      className="min-h-11 px-4 rounded-xl border-blue-200 bg-white hover:bg-blue-50 text-[#123b68] text-xs font-bold flex items-center gap-1.5"
                    >
                      <FileUp className="w-3.5 h-3.5 text-[#1456a0]" />
                      <span>Importar JSON</span>
                    </Button>
                  </div>
                </div>

                <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <ChefHat className="w-5 h-5 text-amber-600 shrink-0" />
                    <div>
                      <p className="text-xs font-black text-foreground">
                        Prefere criar os pratos junto com a Cozinha e já salvar a Ficha Técnica?
                      </p>
                      <p className="text-xs text-muted-foreground">
                        O administrador entra direto no Espaço do Chef sem precisar digitar PIN.
                      </p>
                    </div>
                  </div>
                  <Link
                    href={
                      restaurante?.id
                        ? `/cozinha/receitas?r=${encodeURIComponent(restaurante.id)}`
                        : "/cozinha/receitas"
                    }
                    className={cn(
                      buttonVariants({ variant: "default" }),
                      "min-h-11 sm:min-h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-neutral-950 font-black text-xs"
                    )}
                  >
                    Criar 1º Item no Espaço do Chef
                  </Link>
                </div>

                <GuidedEmptyCardapio
                  restauranteId={restaurante?.id || "demo"}
                  onItemCriado={() => {
                    // O listener em tempo real já sincroniza o novo prato
                  }}
                />
              </div>
            ) : (
              <div className="space-y-6">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base sm:text-lg font-black text-[#0f2942]">
                        Pratos do Cardápio
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500">
                        Adicione, edite preços, ordene ou pause itens esgotados.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <Button
                        type="button"
                        onClick={handleAbrirNovoPrato}
                        className="flex-1 sm:flex-none bg-[#1456a0] hover:bg-[#0f4582] text-white font-black text-xs sm:text-sm min-h-11 sm:min-h-10 px-4 rounded-xl flex items-center justify-center gap-1.5 shadow-sm shadow-blue-900/20"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Novo Prato</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setModalBibliotecaAberto(true)}
                        className="flex-1 sm:flex-none min-h-11 sm:min-h-10 px-3.5 rounded-xl border-[#1456a0]/30 text-[#123b68] hover:bg-blue-50 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5"
                      >
                        <Layers className="w-4 h-4 text-[#1456a0]" />
                        <span>Bases e Complementos</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setModalImportarIAAberto(true)}
                        className="flex-1 sm:flex-none min-h-11 sm:min-h-10 px-3.5 rounded-xl border-[#1456a0]/30 text-[#123b68] hover:bg-blue-50 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5"
                      >
                        <Sparkles className="w-4 h-4 text-[#1456a0]" />
                        <span>Importar IA</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setMaisAcoesCardapioAberto((v) => !v)}
                        aria-expanded={maisAcoesCardapioAberto}
                        className="min-h-11 sm:min-h-10 px-3 rounded-xl text-xs font-bold flex items-center gap-1 text-slate-600"
                        title="Outras ferramentas do cardápio"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                        <span className="hidden sm:inline">Mais</span>
                      </Button>
                    </div>
                  </div>

                  {maisAcoesCardapioAberto && (
                    <div className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200 animate-in fade-in">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setMaisAcoesCardapioAberto(false);
                          setModalImportarCardapioAberto(true);
                        }}
                        className="min-h-10 px-3.5 rounded-xl bg-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <FileUp className="w-3.5 h-3.5 text-[#1456a0]" />
                        <span>Importar JSON</span>
                      </Button>

                      <Link
                        href={
                          restaurante?.id
                            ? `/cozinha/receitas?r=${encodeURIComponent(restaurante.id)}`
                            : "/cozinha/receitas"
                        }
                        className={cn(
                          buttonVariants({ variant: "outline" }),
                          "min-h-10 px-3.5 rounded-xl text-xs font-bold bg-white text-[#123b68] inline-flex items-center gap-1.5"
                        )}
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[#1456a0]" />
                        <span>Livro do Chef (Fichas Técnicas)</span>
                      </Link>
                    </div>
                  )}
                </div>

                {/* AGRUPAMENTO POR CATEGORIAS COM ORDENAÇÃO TÁTIL (Patrocinadas em 1º lugar) */}
                {categoriasCardapioOrdenadas.map(({ catNome, itensDaCat, temPatrocinadoNestaCat }) => {
                    return (
                      <div key={catNome} className="space-y-2.5">
                        <div className="flex items-center gap-2 px-1">
                          <span className={`w-2 h-2 rounded-full ${temPatrocinadoNestaCat ? "bg-amber-500" : "bg-[#1456a0]"}`} />
                          <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
                            <span>{catNome} ({itensDaCat.length})</span>
                            {temPatrocinadoNestaCat && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold uppercase">
                                Patrocinador Master
                              </span>
                            )}
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5">
                          {itensDaCat.map((item, idx) => {
                            const ehPrimeiro = idx === 0;
                            const ehUltimo = idx === itensDaCat.length - 1;
                            const ehPatrocinado = Boolean(item.origemPatrocinadorId || item.seloPatrocinador || (item as any).posicaoFixaTopo);
                            const precoPendente = !Number.isFinite(item.precoBase) || item.precoBase <= 0;

                            return (
                              <div
                                key={item.id}
                                className={`p-3.5 sm:p-4 rounded-2xl border-2 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${ehPatrocinado
                                  ? "bg-amber-50/20 border-amber-300/80 shadow-xs hover:border-amber-400"
                                  : precoPendente
                                    ? "bg-amber-50/35 border-amber-300 hover:border-amber-400 shadow-xs"
                                    : item.ativo
                                      ? "bg-white border-neutral-200/90 hover:border-neutral-300 shadow-sm hover:shadow-md"
                                      : "bg-neutral-50 border-neutral-200/70 opacity-75"
                                  }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  {item.fotoUrl && (
                                    <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-neutral-100 flex-shrink-0 border-2 border-neutral-200 shadow-xs">
                                      <img
                                        src={item.fotoUrl}
                                        alt={item.nome}
                                        width={56}
                                        height={56}
                                        loading="lazy"
                                        decoding="async"
                                        className="w-full h-full object-cover"
                                      />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <h4 className="text-sm font-bold text-neutral-950 line-clamp-2 leading-snug">{item.nome}</h4>
                                      {precoPendente && (
                                        <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1 shrink-0">
                                          Preço pendente
                                        </span>
                                      )}
                                      {!item.ativo && (
                                        <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-neutral-200 text-neutral-700 border border-neutral-300 shrink-0">
                                          Indisponível
                                        </span>
                                      )}
                                      {ehPatrocinado && (
                                        <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300 flex items-center gap-1 shrink-0 shadow-2xs">
                                          <Sparkles className="w-3 h-3 text-amber-700" />
                                          {item.seloPatrocinador || "Parceiro Oficial"} • Fixado no Topo
                                        </span>
                                      )}
                                      {fichasPorItem[item.id] && (
                                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1 shrink-0">
                                          <BookOpen className="w-3 h-3 text-emerald-700" />
                                          Ficha Técnica
                                        </span>
                                      )}
                                      <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-200 font-bold tabular-nums">
                                        #{idx + 1}
                                      </span>
                                    </div>
                                    <p className="text-xs text-muted-foreground line-clamp-2 max-w-md mt-0.5">
                                      {item.descricao}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 mt-1">
                                      <span
                                        className={`text-sm font-bold tabular-nums ${
                                          precoPendente ? "text-amber-900" : "text-primary"
                                        }`}
                                      >
                                        {formatarMoedaBRL(Number.isFinite(item.precoBase) ? item.precoBase : 0)}
                                      </span>
                                      {precoPendente && (
                                        <button
                                          type="button"
                                          onClick={() => handleEditarPrato(item)}
                                          className="min-h-9 px-2 text-xs font-bold text-amber-900 underline underline-offset-2 hover:text-amber-700"
                                        >
                                          Definir preço
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-border">
                                  {/* CONTROLES TÁTEIS DE ORDENAÇÃO */}
                                  <div className="flex items-center gap-1 bg-muted/60 border border-border p-1 rounded-xl">
                                    <button
                                      type="button"
                                      onClick={() => handleMoverItem(item, "cima")}
                                      disabled={ehPrimeiro || ehPatrocinado}
                                      aria-label={`Mover ${item.nome} para cima`}
                                      title={ehPatrocinado ? "Item patrocinado com posição contratual fixa no topo" : "Mover para cima"}
                                      className="size-11 sm:size-9 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none transition-all active:scale-90"
                                    >
                                      <ArrowUp className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleMoverItem(item, "baixo")}
                                      disabled={ehUltimo || ehPatrocinado}
                                      aria-label={`Mover ${item.nome} para baixo`}
                                      title={ehPatrocinado ? "Item patrocinado com posição contratual fixa no topo" : "Mover para baixo"}
                                      className="size-11 sm:size-9 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none transition-all active:scale-90"
                                    >
                                      <ArrowDown className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleFixarTopo(item)}
                                      disabled={ehPrimeiro || ehPatrocinado}
                                      aria-label={`Fixar ${item.nome} no topo da categoria`}
                                      title={ehPatrocinado ? "Item já está no topo por patrocínio" : "Destacar no Topo desta categoria"}
                                      className="min-h-11 sm:min-h-9 px-2.5 rounded-lg text-xs font-bold uppercase text-amber-900 hover:bg-amber-50 disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center gap-1"
                                    >
                                      <Pin className="w-3.5 h-3.5" />
                                      <span>Topo</span>
                                    </button>
                                  </div>

                                  {/* AÇÕES DE EDIÇÃO & DISPONIBILIDADE */}
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setItemEditandoFicha(item)}
                                      className={`min-h-11 sm:min-h-9 px-3 rounded-xl text-xs font-bold transition-colors border flex items-center gap-1.5 ${
                                        fichasPorItem[item.id]
                                          ? "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300"
                                          : "bg-card hover:bg-muted text-muted-foreground border-border"
                                      }`}
                                      title="Cadastrar ou editar receita, gramatura e modo de preparo deste prato"
                                    >
                                      <BookOpen className="w-3.5 h-3.5 text-amber-800" />
                                      <span>Ficha</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleEditarPrato(item)}
                                      className="min-h-11 sm:min-h-9 px-3 bg-muted hover:bg-muted/80 text-foreground rounded-xl text-xs font-semibold transition-colors border border-border"
                                    >
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleExcluirPrato(item.id, item.fotoUrl)}
                                      aria-label={`Excluir ${item.nome}`}
                                      className={`size-11 sm:size-9 flex items-center justify-center rounded-xl text-xs transition-colors border ${item.bloqueadoParaExclusao
                                        ? "bg-amber-50 text-amber-800 hover:bg-amber-100 border-amber-300 cursor-help"
                                        : "bg-red-50 hover:bg-red-100 text-destructive border-red-200"
                                        }`}
                                      title={
                                        item.bloqueadoParaExclusao
                                          ? "Item oficial do patrocínio (bloqueado para exclusão)"
                                          : "Excluir item"
                                      }
                                    >
                                      {item.bloqueadoParaExclusao ? (
                                        <Lock className="w-3.5 h-3.5" />
                                      ) : (
                                        <Trash2 className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <Switch
                                      checked={item.ativo}
                                      onCheckedChange={() => handleToggleAtivo(item.id)}
                                    />
                                  </div>
                                </div>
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
        )}

        {/* ABA OPERACIONAL: SALÃO AO VIVO (MONITOR DE MESAS) */}
        {abaAtiva === "monitor" && (
          <div className="space-y-5">
            {!carregandoCardapio && restaurante?.id && (
              <OnboardingTourCard
                restauranteId={restaurante.id}
                nomeRestaurante={restaurante.nome || "Seu Restaurante"}
                totalItensMenu={itensCardapio.length}
                forcarAberto={tourForcadoAberto}
                onFecharTour={() => setTourForcadoAberto(false)}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <h2 className="text-lg font-black text-foreground tracking-tight">
                    Salão ao Vivo
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Monitore consumo em tempo real, chamados de atendimento, pedidos de conta e fechamento das mesas.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {/* Legenda de Status — Mapa Semântico Unificado */}
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span className="w-2.5 h-2.5 rounded-full bg-neutral-400" />
                    Livre
                  </span>
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-600" />
                    Ocupada
                  </span>
                  <span className="flex items-center gap-1.5 text-amber-900">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 border border-amber-500" />
                    Chamando
                  </span>
                  {(() => {
                    const qtdContaPedida = mesas.filter(
                      (m) => m.status === "conta_pedida"
                    ).length;
                    const temContaPedida = qtdContaPedida > 0;
                    return (
                      <span
                        className={`flex items-center gap-1.5 tabular-nums ${
                          temContaPedida
                            ? "text-primary font-bold"
                            : "text-muted-foreground"
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-full bg-primary" />
                        Pediu Conta{temContaPedida ? ` (${qtdContaPedida})` : ""}
                      </span>
                    );
                  })()}
                </div>

                {restaurante?.configuracoes?.selfService?.ativo && (
                  <Button
                    type="button"
                    onClick={() => setConferenciaSelfServiceAlvo({ destino: null, correcao: null })}
                    className="min-h-11 sm:min-h-10 px-3.5 rounded-xl text-xs font-bold bg-[#54236F] hover:bg-[#431b59] text-white inline-flex items-center gap-1.5"
                  >
                    <Scale className="w-3.5 h-3.5" />
                    <span>Conferir Self-Service</span>
                  </Button>
                )}

                <Link
                  href="/admin/setup"
                  className="min-h-11 sm:min-h-10 px-3.5 rounded-xl text-xs font-bold border border-border bg-card text-foreground hover:bg-muted inline-flex items-center gap-1.5 transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Setup de Mesas</span>
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {mesas.map((mesa) => {
                    const num = mesa.numero;
                    const ehChamado = Boolean(mesa.chamandoGarcom);
                    const totalMesa = mesa.comandas.reduce((acc, c) => acc + c.subtotal, 0);
                    const qtdClientes = mesa.comandas.length;

                    return (
                      <button
                        type="button"
                        key={num}
                        onClick={() => handleAbrirMesa(num)}
                        aria-label={`Abrir detalhes da Mesa ${num}`}
                        className={`p-3.5 sm:p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between min-h-[144px] group relative overflow-hidden cursor-pointer select-none active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${ehChamado
                          ? "bg-amber-50 border-amber-400 ring-2 ring-amber-400/50 shadow-md"
                          : mesa.status === "conta_pedida"
                            ? "bg-blue-50/90 border-primary ring-2 ring-primary/30 hover:border-primary shadow-sm"
                            : mesa.status === "paga_ocupada"
                              ? "bg-emerald-50/90 border-emerald-500 shadow-sm"
                              : mesa.status === "ocupada"
                                ? "bg-sky-50 border-sky-300 hover:border-sky-500 shadow-xs"
                                : "bg-white border-neutral-200/90 hover:border-neutral-400 shadow-xs hover:shadow-sm"
                          }`}
                      >
                        {/* Indicador de Status Superior */}
                        <div className="flex items-start justify-between w-full gap-1.5">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm tabular-nums transition-transform group-hover:scale-105 shrink-0 ${ehChamado
                              ? "bg-amber-400 text-neutral-950 shadow-xs"
                              : mesa.status === "conta_pedida"
                                ? "bg-primary text-primary-foreground shadow-xs"
                                : mesa.status === "paga_ocupada"
                                  ? "bg-emerald-700 text-white shadow-xs"
                                  : mesa.status === "ocupada"
                                    ? "bg-sky-700 text-white shadow-xs"
                                    : "bg-neutral-100 text-neutral-900 border border-neutral-200 group-hover:bg-neutral-200/70"
                              }`}
                          >
                            {num}
                          </div>

                          <div className="flex flex-col items-end gap-1 min-w-0">
                            {ehChamado && (
                              <Badge className="bg-amber-400 text-neutral-950 text-xs font-bold uppercase tracking-wider px-2 py-0.5 flex items-center gap-1 shadow-xs">
                                <Bell className="w-3 h-3 fill-neutral-950" />
                                Garçom!
                              </Badge>
                            )}

                            <Badge
                              variant="outline"
                              className={`text-xs uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${mesa.status === "conta_pedida"
                                ? mesa.comandas.some((cmd) => cmd.metodoPagamento === "pix")
                                  ? "bg-teal-100 text-teal-900 border-teal-300 flex items-center gap-1"
                                  : "bg-blue-100 text-[#123b68] border-blue-300"
                                : mesa.status === "paga_ocupada"
                                  ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                                  : mesa.status === "ocupada"
                                    ? "bg-sky-100 text-sky-900 border-sky-300"
                                    : "bg-neutral-100 text-neutral-700 border-neutral-300"
                                }`}
                            >
                              {mesa.status === "conta_pedida" ? (
                                mesa.comandas.some((cmd) => cmd.metodoPagamento === "pix") ? (
                                  <>
                                    <QrCode className="w-3 h-3" />
                                    PIX
                                  </>
                                ) : (
                                  "Conta"
                                )
                              ) : mesa.status === "paga_ocupada" ? (
                                "Paga"
                              ) : mesa.status === "ocupada" ? (
                                "Ocupada"
                              ) : (
                                "Livre"
                              )}
                            </Badge>

                            {mesa.alertaUpsell && (
                              <Badge className="bg-purple-100 text-purple-900 border border-purple-300 text-xs font-bold uppercase tracking-wider px-2 py-0.5 shadow-xs flex items-center gap-1 tabular-nums">
                                +15m parada
                              </Badge>
                            )}
                          </div>
                        </div>

                        {/* Resumo da Mesa */}
                        <div className="mt-3">
                          <span className="text-xs font-bold text-neutral-950 block tabular-nums">Mesa {num}</span>
                          {mesa.status !== "livre" ? (
                            <div className="mt-1">
                              <span className="text-sm font-bold text-foreground block leading-none tabular-nums">
                                {(() => {
                                  const subTotal = mesa.comandas.reduce((acc, c) => acc + (c.subtotal || 0), 0);
                                  const taxaPct = restaurante?.configuracoes?.taxaServico ?? 10;
                                  return formatarMoedaBRL(subTotal + subTotal * (taxaPct / 100));
                                })()}
                              </span>
                              <span className="text-xs text-muted-foreground flex items-center gap-1 mt-1 font-medium tabular-nums">
                                <Users className="w-3 h-3 text-muted-foreground" />
                                {qtdClientes} {qtdClientes === 1 ? "pessoa" : "pessoas"}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-emerald-700 font-semibold block mt-1">Disponível</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
            </div>
          </div>
        )}

        {/* ABA AJUSTES: MESAS, PRAÇAS & QR CODES */}
        {abaAtiva === "mesas_setup" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-primary" />
                  <h2 className="text-lg font-black text-foreground tracking-tight">
                    Mesas, Praças &amp; QR Codes
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Configure reservas, garçons por praça, disponibilidade física e gere/imprima os QR Codes das mesas.
                </p>
              </div>

              <Link
                href="/admin/operacao"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-10 sm:min-h-8 px-3 rounded-xl text-xs font-bold border-emerald-300 text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1.5"
                )}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Voltar ao Salão ao Vivo</span>
              </Link>
            </div>

            <SetupMesas
              restauranteId={restaurante?.id || ""}
              maxMesas={maxMesas}
            />
          </div>
        )}

        {/* ABA: EQUIPE & ACESSOS */}
        {abaAtiva === "equipe" && (
          <GestaoEquipe
            restauranteId={restaurante?.id || ""}
            nomeRestaurante={restaurante?.nome || "MAYaMenu"}
          />
        )}

        {/* ABA: MAYA INTELIGÊNCIA / ANALYTICS (PREMIUM UPSELL) */}
        {abaAtiva === "analytics" && (
          <div className="relative min-h-[640px] rounded-3xl overflow-hidden border border-border bg-card p-4 sm:p-8 shadow-sm">
            {/* CONTEÚDO DOS RELATÓRIOS (Desfocado apenas para concessões legadas sem analytics) */}
            {(() => {
              const planoAtual = getPlanoRestaurante(restaurante);
              const isFree = planoAtual === "free";

              return (
                <>
                  <div
                    className={`space-y-6 ${isFree
                      ? "filter blur-md select-none pointer-events-none opacity-40"
                      : "opacity-100"
                      }`}
                  >
                    {/* Sub-Navegação: Geral vs Laboratório de Salão */}
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-border">
                      <div>
                        <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                          <BarChart3 className="w-5 h-5 text-primary" />
                          MAYa Inteligência Operacional
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {subAbaAnalytics === "geral"
                            ? "Métricas reais de faturamento consolidado, ticket médio e giro do salão"
                            : "Diagnóstico espacial de ociosidade e atratividade mesa a mesa"}
                        </p>
                      </div>

                      <div className="flex bg-muted/60 border border-border p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setSubAbaAnalytics("geral")}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${subAbaAnalytics === "geral"
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                          Visão Geral
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubAbaAnalytics("laboratorio")}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${subAbaAnalytics === "laboratorio"
                            ? "bg-purple-600 text-white shadow-xs"
                            : "text-muted-foreground hover:text-purple-600:text-purple-300"
                            }`}
                        >
                          <Zap className="w-3.5 h-3.5" />
                          Laboratório de Salão
                        </button>
                      </div>
                    </div>

                    {/* ESTADO VAZIO (ZERO SESSÕES CONCLUÍDAS) */}
                    {sessoesHistorico.length === 0 ? (
                      <div className="p-12 text-center bg-card/60 border border-border rounded-3xl space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground mx-auto">
                          <BarChart3 className="w-6 h-6" />
                        </div>
                        <h4 className="text-sm font-bold text-foreground">
                          Inteligência em Calibração
                        </h4>
                        <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                          Nenhuma comanda foi encerrada ainda. Conforme as mesas forem ocupadas e fechadas pelos garçons ou clientes, os dados de giro, faturamento real e mapa de calor do salão surgirão aqui sem dados fictícios.
                        </p>
                      </div>
                    ) : subAbaAnalytics === "geral" ? (
                      /* SUB-ABA 1: VISÃO GERAL BASEADA EM DADOS REAIS */
                      (() => {
                        const { totalFaturado, totalSessoes, ticketMedio, totalClientes } = analyticsResumo;

                        return (
                          <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              {/* 1. Faturamento Total Histórico */}
                              <div className="bg-white border-2 border-neutral-200/90 p-5 rounded-2xl space-y-2 shadow-sm hover:shadow-md transition-all">
                                <div className="flex justify-between items-start">
                                  <span className="text-xs font-black text-neutral-600 uppercase tracking-wider">Faturamento Concluído</span>
                                  <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-black">Real</Badge>
                                </div>
                                <div className="text-3xl font-black text-neutral-950">
                                  {formatarMoedaBRL(totalFaturado)}
                                </div>
                                <p className="text-[11px] text-neutral-500 font-medium">{totalSessoes} comandas encerradas no total</p>
                              </div>

                              {/* 2. Ticket Médio Real */}
                              <div className="bg-white border-2 border-neutral-200/90 p-5 rounded-2xl space-y-2 shadow-sm hover:shadow-md transition-all">
                                <div className="flex justify-between items-start">
                                  <span className="text-xs font-black text-neutral-600 uppercase tracking-wider">Ticket Médio por Mesa</span>
                                  <Badge className="bg-blue-100 text-[#123b68] border border-blue-300 text-xs font-black">Média</Badge>
                                </div>
                                <div className="text-3xl font-black text-[#1456a0]">
                                  {formatarMoedaBRL(ticketMedio)}
                                </div>
                                <p className="text-[11px] text-neutral-500 font-medium">{totalClientes} pagantes registrados</p>
                              </div>

                              {/* 3. Giro das Mesas */}
                              <div className="bg-white border-2 border-neutral-200/90 p-5 rounded-2xl space-y-2 shadow-sm hover:shadow-md transition-all">
                                <div className="flex justify-between items-start">
                                  <span className="text-xs font-black text-neutral-600 uppercase tracking-wider">Atendimentos Concluídos</span>
                                  <Badge className="bg-blue-100 text-blue-800 border border-blue-300 text-xs font-black">Salão</Badge>
                                </div>
                                <div className="text-3xl font-black text-neutral-950">{totalSessoes}</div>
                                <p className="text-[11px] text-neutral-500 font-medium">Média de {(totalSessoes / Math.max(mesas.length, 1)).toFixed(1)} giros por mesa</p>
                              </div>
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      /* SUB-ABA 2: LABORATÓRIO DE SALÃO (MAPA DE CALOR E DIAGNÓSTICO ESPACIAL) */
                      (() => {
                        const { arrayMesas, maxFaturamento, maisOcupada, menosOcupada } = analyticsResumo;

                        return (
                          <div className="space-y-4">
                            {/* Diagnóstico dos Extremos */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="p-4 bg-emerald-50 border-2 border-emerald-200/90 rounded-2xl space-y-1 shadow-xs">
                                <span className="text-xs font-black uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                                  🔥 Ponto Quente (Mais Procurada)
                                </span>
                                <div className="text-base font-black text-neutral-950">
                                  Mesa {maisOcupada?.numero || 1} • {maisOcupada?.vezesOcupada || 0} rotações
                                </div>
                                <p className="text-[11px] text-neutral-600 leading-relaxed">
                                  Esta mesa atrai o maior fluxo de clientes do salão, faturando {formatarMoedaBRL(maisOcupada?.faturamento || 0)}.
                                </p>
                              </div>

                              <div className="p-4 bg-purple-50 border-2 border-purple-200/90 rounded-2xl space-y-1 shadow-xs">
                                <span className="text-xs font-black uppercase tracking-wider text-purple-800 flex items-center gap-1">
                                  ❄️ Ponto Frio (Diagnóstico Espacial)
                                </span>
                                <div className="text-base font-black text-neutral-950">
                                  Mesa {menosOcupada?.numero || 1} • {menosOcupada?.vezesOcupada || 0} rotações
                                </div>
                                <p className="text-[11px] text-neutral-600 leading-relaxed">
                                  Atenção: Mesa com menor frequência. Avalie posicionamento, acústica, corrente de ar ou visibilidade pelos garçons.
                                </p>
                              </div>
                            </div>

                            {/* Grid do Mapa de Calor das Mesas */}
                            <div className="p-5 bg-white border-2 border-neutral-200/90 rounded-2xl space-y-3.5 shadow-sm">
                              <div className="flex flex-wrap justify-between items-center gap-2">
                                <span className="text-xs font-black text-neutral-950 uppercase tracking-wider">
                                  Mapa de Calor do Salão (Giro por Ponto)
                                </span>
                                <span className="text-[11px] text-neutral-500 font-medium">
                                  Intensidade proporcional ao faturamento acumulado
                                </span>
                              </div>

                              <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2.5">
                                {arrayMesas.map((m) => {
                                  const proporcao = m.faturamento / maxFaturamento;
                                  const corCalor =
                                    m.vezesOcupada === 0
                                      ? "bg-neutral-50 text-neutral-500 border-2 border-neutral-200"
                                      : proporcao > 0.7
                                        ? "bg-[#1456a0] text-white border-2 border-[#1456a0] shadow-md shadow-blue-900/25"
                                        : proporcao > 0.3
                                          ? "bg-amber-100 text-amber-950 border-2 border-amber-300 font-bold"
                                          : "bg-neutral-100 text-neutral-800 border-2 border-neutral-200";

                                  return (
                                    <div
                                      key={m.numero}
                                      className={`p-3 rounded-xl border-2 text-center transition-all ${corCalor}`}
                                    >
                                      <div className="text-xs font-black">Mesa {m.numero}</div>
                                      <div className="text-xs font-mono mt-0.5 opacity-90">
                                        {m.vezesOcupada}x
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </div>

                  {/* Só mostra o cadeado e o overlay para concessões legadas sem analytics */}
                  {isFree && (() => {
                    const faturadoAcumulado = metricasConsolidadas?.totalFaturado || sessoesHistorico.reduce((acc, s) => acc + (Number(s.subtotalTotal) || 0), 0);
                    const clientesAcumulados = metricasConsolidadas?.totalClientes || sessoesHistorico.reduce((acc, s) => acc + (Number(s.quantidadePagantes) || 1), 0);
                    const sessoesAcumuladas = metricasConsolidadas?.totalSessoes || sessoesHistorico.length;

                    return (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-card/90 backdrop-blur-md z-20 animate-in fade-in">
                        <div className="w-16 h-16 rounded-3xl bg-blue-500/10 border-2 border-[#2874c7]/20 text-[#1456a0] flex items-center justify-center mb-4 shadow-lg shadow-blue-900/10 animate-pulse">
                          <Lock className="w-8 h-8" />
                        </div>

                        <Badge className="bg-[#1456a0]/15 text-[#1456a0] border border-blue-500/30 text-xs font-black uppercase tracking-widest px-3 py-1 mb-3 shadow-xs">
                          Módulo Exclusivo MAYaMenu PRO
                        </Badge>

                        <h2 className="text-2xl sm:text-3xl font-black text-foreground max-w-xl tracking-tight leading-tight">
                          Descubra onde o seu restaurante <span className="text-[#1456a0]">ganha e perde dinheiro</span>.
                        </h2>

                        {/* TEASER PERSUASIVO COM NÚMEROS REAIS ACUMULADOS */}
                        {sessoesAcumuladas > 0 ? (
                          <div className="my-4 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 max-w-lg w-full text-left space-y-2">
                            <span className="text-[11px] font-black uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              Métricas capturadas na sua operação este mês:
                            </span>
                            <div className="grid grid-cols-2 gap-3 pt-1">
                              <div>
                                <span className="text-xs text-muted-foreground uppercase font-bold block">Faturamento Rastreado</span>
                                <span className="text-base font-black text-foreground">
                                  {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(faturadoAcumulado)}
                                </span>
                              </div>
                              <div>
                                <span className="text-xs text-muted-foreground uppercase font-bold block">Pessoas Atendidas</span>
                                <span className="text-base font-black text-foreground">{clientesAcumulados} clientes</span>
                              </div>
                            </div>
                            <p className="text-[11px] text-muted-foreground pt-1 border-t border-amber-500/20">
                              🔒 Este histórico é limitado na concessão legada atual. Contrate o Pro para ter histórico completo, Curva ABC de pratos e mapa de calor do salão!
                            </p>
                          </div>
                        ) : (
                          <p className="text-xs sm:text-sm text-muted-foreground max-w-lg mt-3 leading-relaxed">
                            Monitore a <strong>taxa de ociosidade das mesas</strong>, tempo médio de preparo do KDS, pratos mais lucrativos e ticket médio em tempo real com o poder da Inteligência MAYa.
                          </p>
                        )}

                        <div className="flex flex-col sm:flex-row items-center gap-3 mt-4">
                          <Button
                            type="button"
                            onClick={() => setModalProAberto(true)}
                            className="h-11 px-6 bg-[#1456a0] hover:bg-[#0f4582] text-white font-black text-xs uppercase tracking-wider rounded-2xl shadow-lg shadow-blue-900/25 flex items-center gap-2 transform active:scale-95 transition-all"
                          >
                            <Sparkles className="w-4 h-4" />
                            <span>Desbloquear Histórico Completo no PRO</span>
                            <ArrowUpRight className="w-4 h-4 ml-1" />
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setModalEspecialistaAberto(true)}
                            className="h-11 px-5 border border-border bg-card hover:bg-muted text-foreground font-bold text-xs rounded-2xl"
                          >
                            Central de Ajuda &amp; Especialista
                          </Button>
                        </div>

                        <div className="flex items-center gap-4 mt-6 text-xs text-muted-foreground font-semibold">
                          <span className="flex items-center gap-1.5">
                            <Check className="w-4 h-4 text-emerald-600 stroke-[3]" /> Sem taxa de adesão
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1.5">
                            <Check className="w-4 h-4 text-emerald-600 stroke-[3]" /> Ativação instantânea
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1.5">
                            <Check className="w-4 h-4 text-emerald-600 stroke-[3]" /> Suporte 24/7
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </>
              );
            })()}
          </div>
        )}
      </main>

      {/* MODAL DE ASSINATURA MAYAMENU PRO (MERCADO PAGO) */}
      <Dialog open={modalProAberto} onOpenChange={(open) => setModalProAberto(open)}>
        <DialogContent className="max-w-lg bg-card border-border text-card-foreground rounded-3xl p-6 sm:p-7 shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
          <DialogHeader className="text-center sm:text-center pb-1">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#1456a0] via-[#2874c7] to-sky-500 mx-auto flex items-center justify-center mb-2.5 shadow-lg shadow-blue-900/20">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-blue-50 text-[#1456a0] text-xs font-black uppercase tracking-wider mx-auto mb-1 border border-blue-200">
              ⚡ Ativação Instantânea via Mercado Pago
            </div>
            <DialogTitle className="text-2xl font-black text-foreground tracking-tight">
              Escolha seu plano MAYaMenu
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              O Essencial mantém seu cardápio digital. O Pro libera a operação completa do restaurante.
            </DialogDescription>
          </DialogHeader>

          {/* MENSAGEM DE AVISO / RETORNO SE HOUVER */}
          {avisoCheckout && (
            <div
              className={`p-3 rounded-2xl text-xs font-semibold border flex items-start gap-2.5 ${avisoCheckout.tipo === "sucesso"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : avisoCheckout.tipo === "info"
                  ? "bg-blue-50 border-blue-200 text-blue-800"
                  : "bg-blue-50 border-blue-200 text-[#123b68]"
                }`}
            >
              {avisoCheckout.tipo === "sucesso" ? (
                <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">{avisoCheckout.msg}</div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-2">
            <button type="button" onClick={() => setPlanoCheckoutSelecionado("essencial_mensal_2026")} className={`text-left rounded-2xl p-4 border-2 ${planoCheckoutSelecionado === "essencial_mensal_2026" ? "border-[#1456a0] bg-blue-50/50" : "border-border bg-card"}`}>
              <span className="text-xs font-bold">Essencial</span><div className="text-2xl font-black text-[#1456a0] mt-2">R$ 39,90 <span className="text-xs font-medium text-muted-foreground">/mês</span></div>
              <p className="text-[11px] text-muted-foreground mt-2">Cardápio PWA com QR Code, WhatsApp direto, itens e categorias ilimitados, identidade visual e suporte padrão. Sem operação de mesas ou pedidos. Tarifa flexível mensal, pré-paga e sem renovação automática.</p>
              <span className="block mt-3 text-xs font-bold">{planoCheckoutSelecionado === "essencial_mensal_2026" ? "✓ Selecionado" : "Selecionar Essencial"}</span>
            </button>
            <button type="button" onClick={() => setPlanoCheckoutSelecionado("pro_mensal_2026")} className={`text-left rounded-2xl p-4 border-2 ${planoCheckoutSelecionado === "pro_mensal_2026" ? "border-[#1456a0] bg-blue-50/50" : "border-border bg-card"}`}>
              <span className="text-xs font-bold">Pro • Operação completa</span><div className="text-2xl font-black text-[#1456a0] mt-2">R$ 119,90 <span className="text-xs font-medium text-muted-foreground">/mês</span></div>
              <p className="text-[11px] text-muted-foreground mt-2">Tudo do Essencial + até 20 mesas, salão, garçom, KDS em tempo real, Pix dinâmico, impressão térmica USB, relatórios e elegibilidade B2B. Tarifa flexível mensal, pré-paga e sem renovação automática.</p>
              <span className="block mt-3 text-xs font-bold">{planoCheckoutSelecionado === "pro_mensal_2026" ? "✓ Selecionado" : "Selecionar Pro"}</span>
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground">A avaliação dura 30 dias, sem fidelidade ou multa. Ao terminar, os recursos operacionais são bloqueados até a contratação expressa de Essencial ou Pro. Não há cobrança automática nem conversão automática.</p>

          {/* BANDEIRAS HONESTAS DE SEGURANÇA E CONFIANÇA */}
          <div className="space-y-2 my-2 bg-muted/40 p-3 rounded-2xl border border-border">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              <span>Ambiente de Pagamento Certificado &amp; Seguro</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-card border border-border">
                <div className="w-6 h-6 rounded-md bg-[#009EE3] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                  MP
                </div>
                <div>
                  <span className="font-bold text-foreground block leading-tight">Mercado Pago</span>
                  <span className="text-xs text-muted-foreground">Checkout Oficial</span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-card border border-border">
                <div className="w-6 h-6 rounded-md bg-emerald-600 text-white flex items-center justify-center font-black text-xs shrink-0 shadow-2xs">
                  SSL
                </div>
                <div>
                  <span className="font-bold text-foreground block leading-tight">Site Seguro</span>
                  <span className="text-xs text-muted-foreground">Criptografia 256-Bit</span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-card border border-border">
                <div className="w-6 h-6 rounded-md bg-[#1456a0] text-white flex items-center justify-center font-black text-xs shrink-0 shadow-2xs">
                  ⚡
                </div>
                <div>
                  <span className="font-bold text-foreground block leading-tight">Pix ou Cartão</span>
                  <span className="text-xs text-muted-foreground">Até 12x no Crédito</span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-card border border-border">
                <div className="w-6 h-6 rounded-md bg-blue-600 text-white flex items-center justify-center font-black text-xs shrink-0 shadow-2xs">
                  LGPD
                </div>
                <div>
                  <span className="font-bold text-foreground block leading-tight">Privacidade</span>
                  <span className="text-xs text-muted-foreground">Dados Protegidos</span>
                </div>
              </div>
            </div>

            {/* AVISO SOBRE CONDIÇÕES INSTITUCIONAIS */}
            <div className="mt-2 pt-2 border-t border-border flex items-start gap-2 text-xs text-muted-foreground">
              <div className="w-4 h-4 rounded bg-muted text-muted-foreground flex items-center justify-center font-black text-xs shrink-0 mt-0.5">
                i
              </div>
              <p className="leading-snug">
                <strong className="text-foreground">Precisa de condições institucionais?</strong> Entre em contato com nossa equipe comercial para avaliar opções de contratação.
              </p>
            </div>
          </div>

          {/* BOTÕES DE AÇÃO */}
          <div className="space-y-2 pt-2">
            <Button
              type="button"
              disabled={iniciandoCheckout}
              onClick={handleIniciarCheckoutMercadoPago}
              className="w-full h-12 bg-[#1456a0] hover:bg-[#0f4582] text-white font-black rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-900/25 active:scale-98 transition-all cursor-pointer"
            >
              {iniciandoCheckout ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Conectando ao Mercado Pago...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>
                    Pagar com PIX ou Cartão •{" "}
                    {planoCheckoutSelecionado === "essencial_mensal_2026" ? "R$ 39,90" : "R$ 119,90"}
                  </span>
                  <ArrowUpRight className="w-4 h-4 ml-1" />
                </>
              )}
            </Button>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setModalProAberto(false);
                  setModalConfigAberto(true);
                }}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground underline underline-offset-2"
              >
                Possui voucher de parceiro? Ative aqui
              </button>

              <button
                type="button"
                onClick={() => setModalProAberto(false)}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                Voltar ao Salão
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL OPERACIONAL DE DETALHES DA MESA (Operação completa do Salão/Caixa no Admin) */}
      <MesaDetalheModal
        mesa={mesaSelecionada}
        isOpen={modalMesaAberto}
        onClose={() => setModalMesaAberto(false)}
        slug={slug}
        restauranteId={restaurante?.id}
        nomeRestaurante={restaurante?.nome}
        cardapio={itensCardapio}
        especializacao={restaurante?.especializacao}
        opcoesGlobais={opcoesGlobais}
        configSelfService={restaurante?.configuracoes?.selfService}
        onAbrirConferenciaSelfService={(opts) => {
          setModalMesaAberto(false);
          setConferenciaSelfServiceAlvo({
            destino: opts.destino,
            correcao: opts.correcao || null,
          });
        }}
        taxaServicoPercentual={restaurante?.configuracoes?.taxaServico}
        permitirPagamentoAntecipado={Boolean((restaurante?.configuracoes as any)?.permitirPagamentoAntecipado)}
        modoSomenteLeitura={false}
        onMarcarPago={handleMarcarComoPago}
        onLiberarMesa={handleLiberarMesa}
        onAtenderGarcom={handleAtenderGarcom}
        onLancarItem={handleLancarItemManual}
      />

      {/* MODAL DO CONFERENTE SELF-SERVICE (NO SALÃO AO VIVO) */}
      {restaurante?.configuracoes?.selfService?.ativo && restaurante?.id && (
        <SelfServiceConferenciaModal
          isOpen={Boolean(conferenciaSelfServiceAlvo)}
          onClose={() => setConferenciaSelfServiceAlvo(null)}
          restauranteId={restaurante.id}
          configSelfService={restaurante.configuracoes.selfService}
          mesas={mesas}
          operadorNome={user?.displayName || "Admin / Caixa"}
          destinoInicial={conferenciaSelfServiceAlvo?.destino}
          correcaoInicial={conferenciaSelfServiceAlvo?.correcao}
        />
      )}

      {/* MODAL DE ADICIONAR / EDITAR PRATO DO CARDÁPIO */}
      <Dialog open={modalPratoAberto} onOpenChange={(open) => !open && setModalPratoAberto(false)}>
        <DialogContent className="w-[95vw] max-w-xl bg-card border-border text-card-foreground rounded-3xl p-0 shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 pr-12 shrink-0 border-b border-border">
            <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
              <UtensilsCrossed className="w-5 h-5 text-primary shrink-0" />
              <span>{isEditandoPrato ? "Editar Prato" : "Novo Prato no Cardápio"}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Preencha os detalhes do prato. As alterações são sincronizadas em tempo real com todos os clientes.
            </DialogDescription>
          </DialogHeader>

          {itemEmEdicao && (
            <form onSubmit={handleSalvarPrato} className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 custom-scrollbar">
                <div className="space-y-1.5">
                  <label htmlFor="prato-nome" className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Nome do Prato *
                  </label>
                  <Input
                    id="prato-nome"
                    required
                    placeholder="Ex: Smash Burger Duplo"
                    value={itemEmEdicao.nome || ""}
                    onChange={(e) => setItemEmEdicao({ ...itemEmEdicao, nome: e.target.value })}
                    className="bg-background border-input text-foreground placeholder:text-muted-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* 1. Categoria (Digitação livre + Sugestões) */}
                  <div className="space-y-1.5">
                    <label htmlFor="prato-categoria" className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Categoria *
                    </label>
                    <Input
                      id="prato-categoria"
                      list="lista-categorias"
                      placeholder="Ex: Combos Promocionais"
                      value={itemEmEdicao.categoria || ""}
                      onChange={(e) => setItemEmEdicao({ ...itemEmEdicao, categoria: e.target.value })}
                      className="bg-background border-input text-foreground placeholder:text-muted-foreground rounded-xl text-base sm:text-sm min-h-11 sm:min-h-10 w-full"
                    />
                    <datalist id="lista-categorias">
                      {configEspecializacao.categoriasSugeridas.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                  </div>

                  {/* 2. Preço Base (Aceita qualquer valor com centavos) */}
                  <div className="space-y-1.5">
                    <label htmlFor="prato-preco" className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Preço Base (R$) *
                    </label>
                    <Input
                      id="prato-preco"
                      required
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      placeholder="29.90"
                      value={itemEmEdicao.precoBase ?? ""}
                      onChange={(e) =>
                        setItemEmEdicao({ ...itemEmEdicao, precoBase: parseFloat(e.target.value) || 0 })
                      }
                      className="bg-background border-input text-foreground placeholder:text-muted-foreground rounded-xl font-sans tabular-nums text-base sm:text-sm min-h-11 sm:min-h-10"
                    />
                  </div>

                  {/* 3. Tempo de Preparo Estimado (Mantido do Agrupamento Ágil) */}
                  <div className="space-y-1.5">
                    <label htmlFor="prato-tempo" className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-800" />
                      Preparo (min)
                    </label>
                    <Input
                      id="prato-tempo"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="180"
                      placeholder="15"
                      value={itemEmEdicao.tempoPreparoEstimado ?? ""}
                      onChange={(e) =>
                        setItemEmEdicao({
                          ...itemEmEdicao,
                          tempoPreparoEstimado: parseInt(e.target.value, 10) || undefined,
                        })
                      }
                      className="bg-background border-input text-foreground placeholder:text-muted-foreground rounded-xl font-sans tabular-nums text-base sm:text-sm min-h-11 sm:min-h-10"
                    />
                  </div>
                </div>

                {/* Chips táteis de tempo de preparo (1 toque, sem precisar digitar no celular) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-muted-foreground mr-1">
                    Atalho rápido:
                  </span>
                  {[5, 10, 15, 20, 30].map((min) => {
                    const ativo = Number(itemEmEdicao.tempoPreparoEstimado) === min;
                    return (
                      <button
                        key={min}
                        type="button"
                        onClick={() =>
                          setItemEmEdicao({ ...itemEmEdicao, tempoPreparoEstimado: min })
                        }
                        className={`min-h-9 px-3 rounded-xl text-xs font-bold tabular-nums border transition-colors ${
                          ativo
                            ? "bg-[#1456a0] text-white border-[#1456a0]"
                            : "bg-white text-slate-700 border-slate-200 hover:border-[#1456a0]/45"
                        }`}
                      >
                        {min} min
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-muted-foreground flex items-start gap-1.5 bg-muted/40 p-2.5 rounded-xl border border-border">
                  <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  <span>
                    Tempo médio para a cozinha liberar este prato. Essencial para o KDS priorizar pedidos no Modo Agrupamento Ágil.
                  </span>
                </p>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Descrição dos Ingredientes
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Ex: Dois burgers de 100g, cheddar duplo, cebola caramelizada e maionese da casa."
                    value={itemEmEdicao.descricao || ""}
                    onChange={(e) => setItemEmEdicao({ ...itemEmEdicao, descricao: e.target.value })}
                    className="w-full rounded-xl bg-background border border-input p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                  />
                </div>

                {/* PERFIL OPERACIONAL (travado pelos limites da especialização contratada) */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-foreground block">
                    Fluxo Operacional do Item ({configEspecializacao.nome})
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {configEspecializacao.perfisOperacionaisPermitidos.map((perfilId) => {
                      const perfilAtual = resolverPerfilOperacionalItem(
                        restaurante?.especializacao,
                        itemEmEdicao.perfilOperacional
                      );
                      const selecionado = perfilAtual === perfilId;
                      const meta = ROTULOS_PERFIL_OPERACIONAL[perfilId];
                      return (
                        <button
                          key={perfilId}
                          type="button"
                          onClick={() =>
                            setItemEmEdicao({
                              ...itemEmEdicao,
                              perfilOperacional: perfilId as PerfilOperacionalProduto,
                            })
                          }
                          className={`p-2.5 rounded-xl border text-left transition-colors ${
                            selecionado
                              ? "border-[#1456a0] bg-blue-50/70"
                              : "border-slate-200 bg-white hover:border-[#1456a0]/45"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900">{meta.titulo}</span>
                            {selecionado && <Check className="w-3.5 h-3.5 text-[#1456a0]" />}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            {meta.resumo}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* CONSTRUTOR DE MODIFICADORES (COMPLEMENTOS E VARIAÇÕES) */}
                <div className="pt-2 border-t border-border mt-4 mb-4">
                  <ModificadorBuilder
                    grupos={itemEmEdicao.grupoModificadores || []}
                    opcoesGlobais={opcoesGlobais}
                    especializacao={normalizarEspecializacao(restaurante?.especializacao)}
                    onChange={(novosGrupos) =>
                      setItemEmEdicao({ ...itemEmEdicao, grupoModificadores: novosGrupos })
                    }
                  />
                </div>

                {/* FOTO DO PRATO (STORAGE UPLOAD COM PREVIEW) */}
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-primary" />
                      Foto do Prato
                    </span>
                    <span className="text-xs text-muted-foreground font-normal">Máx 5MB (JPG, PNG, WebP)</span>
                  </label>

                  {/* PREVIEW DA IMAGEM SE HOUVER */}
                  {previewFoto ? (
                    <div className="relative w-full h-44 rounded-2xl overflow-hidden bg-muted border border-border group">
                      {previewFoto.startsWith("blob:") ? (
                        <img
                          src={previewFoto}
                          alt="Prévia do prato"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Image
                          src={previewFoto}
                          alt="Prévia do prato"
                          fill
                          sizes="(max-width: 640px) 100vw, 512px"
                          className="object-cover"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end justify-between p-3 opacity-90 group-hover:opacity-100 transition-opacity">
                        <span className="text-[11px] text-white truncate max-w-[200px]">
                          {arquivoFoto ? arquivoFoto.name : "Imagem atual do prato"}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={handleRemoverFoto}
                          className="h-8 px-2.5 bg-red-600/90 hover:bg-red-600 text-white rounded-xl text-xs flex items-center gap-1 shadow-sm"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                           Remover (apagar)
                        </Button>
                      </div>
                    </div>
                  ) : (
                    /* AÇÕES SEPARADAS: CÂMERA TRASEIRA (capture="environment") VS. GALERIA */
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <label className="flex items-center gap-3 w-full min-h-14 border-2 border-dashed border-[#1456a0]/40 hover:border-[#1456a0] rounded-2xl cursor-pointer bg-[#1456a0]/5 hover:bg-[#1456a0]/10 transition-all p-3">
                          <div className="p-2.5 bg-[#1456a0] rounded-xl text-white shrink-0 shadow-xs">
                            <Camera className="w-4 h-4" />
                          </div>
                          <div className="text-left min-w-0">
                            <p className="text-xs font-bold text-[#123b68] leading-tight">
                              Tirar foto do prato
                            </p>
                            <p className="text-[11px] text-slate-600 leading-tight mt-0.5">
                              Abre a câmera traseira
                            </p>
                          </div>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={handleFotoSelecionada}
                            className="hidden"
                          />
                        </label>

                        <label className="flex items-center gap-3 w-full min-h-14 border-2 border-dashed border-border hover:border-[#2874c7] rounded-2xl cursor-pointer bg-muted/20 hover:bg-muted/40 transition-all p-3">
                          <div className="p-2.5 bg-[#1456a0]/10 rounded-xl text-[#1456a0] shrink-0">
                            <Upload className="w-4 h-4" />
                          </div>
                          <div className="text-left min-w-0">
                            <p className="text-xs font-bold text-foreground leading-tight">
                              Escolher da galeria
                            </p>
                            <p className="text-[11px] text-muted-foreground leading-tight mt-0.5">
                              Fotos salvas no aparelho
                            </p>
                          </div>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleFotoSelecionada}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <p className="text-[11px] text-muted-foreground text-center">
                        Otimizada automaticamente até 800×800 px (WebP/JPEG leve) no Firebase Storage
                      </p>
                    </div>
                  )}

                  {/* BIBLIOTECA BASE MAYAMENU (OPÇÕES LEVES COMPARTILHADAS POR REFERÊNCIA) */}
                  <div className="pt-1">
                    <span className="text-[11px] font-bold text-muted-foreground block mb-1.5">
                      Ou escolha da Biblioteca Base MAYaMenu (recomendamos a foto real do prato):
                    </span>
                    <div className="grid grid-cols-5 gap-2">
                      {MAYA_MEDIA_LIBRARY.map((foto) => {
                        const selecionada = previewFoto === foto.url;
                        return (
                          <button
                            key={foto.id}
                            type="button"
                            onClick={() => {
                              setArquivoFoto(null);
                              setPreviewFoto(foto.url);
                              if (itemEmEdicao) {
                                setItemEmEdicao({ ...itemEmEdicao, fotoUrl: foto.url });
                              }
                            }}
                            className={`relative aspect-square rounded-xl overflow-hidden border-2 transition-all group ${selecionada
                              ? "border-primary scale-105 shadow-md shadow-primary/20"
                              : "border-border hover:border-muted-foreground/60 opacity-80 hover:opacity-100"
                              }`}
                          >
                            <Image src={foto.thumbnail} alt={foto.titulo} fill sizes="96px" className="object-cover" />
                            {selecionada && (
                              <div className="absolute inset-0 bg-primary/25 flex items-center justify-center">
                                <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl bg-muted/30 border border-border">
                  <span className="text-xs font-bold text-foreground">Disponível para Pedidos</span>
                  <Switch
                    checked={itemEmEdicao.ativo !== false}
                    onCheckedChange={(val) => setItemEmEdicao({ ...itemEmEdicao, ativo: val })}
                  />
                </div>
              </div>

              {/* Rodapé fixo com os botões (shrink-0) */}
              <div className="px-6 py-4 bg-muted/20 border-t border-border shrink-0 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setModalPratoAberto(false)}
                  disabled={salvandoPrato || enviandoFoto}
                  className="text-muted-foreground hover:text-foreground rounded-xl text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={salvandoPrato || enviandoFoto}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-xs h-10 px-5 shadow-xs flex items-center gap-1.5"
                >
                  {enviandoFoto ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Enviando imagem...
                    </>
                  ) : salvandoPrato ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    "Salvar Prato"
                  )}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* LEITOR DE QR CODE DO BALCÃO / CAIXA */}
      <AdminQrScannerModal
        isOpen={scannerBalcaoAberto}
        onClose={() => setScannerBalcaoAberto(false)}
        cardapio={itensCardapio}
        onComandaConfirmada={handleConfirmarComandaBalcao}
      />

      {/* IMPORTAÇÃO EM LOTE DO CARDÁPIO (JSON) */}
      <ImportarCardapioModal
        open={modalImportarCardapioAberto}
        onOpenChange={setModalImportarCardapioAberto}
        restauranteId={restaurante?.id || ""}
        itensAtuais={itensCardapio}
        maxItensMenu={maxItensMenu}
      />

      {/* IMPORTAÇÃO INTELIGENTE DO CARDÁPIO COM IA (AZURE OCR + FOUNDRY) */}
      <ImportarCardapioIAModal
        open={modalImportarIAAberto}
        onOpenChange={setModalImportarIAAberto}
        restauranteId={restaurante?.id || ""}
        itensAtuais={itensCardapio}
        maxItensMenu={maxItensMenu}
      />

      {/* MODAL DE CONFIGURAÇÕES GLOBAIS DA LOJA */}
      <Dialog open={modalConfigAberto} onOpenChange={setModalConfigAberto}>
        <DialogContent className="bg-card border-border text-card-foreground max-w-lg w-[95vw] rounded-3xl p-0 max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
          <DialogHeader className="px-5 sm:px-6 pt-5 sm:pt-6 pb-4 pr-12 border-b border-border shrink-0">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
                <Settings className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-black text-foreground">Configurações da Loja</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Gerencie o fluxo operacional e parâmetros do seu restaurante.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
            {/* MODELO OPERACIONAL DO SALÃO */}
            <div className="space-y-3 p-4 rounded-xl bg-muted/30 border border-border">
              <label className="text-xs font-bold uppercase tracking-wider text-foreground block">
                Modelo Operacional do Salão
              </label>
              <p className="text-xs text-muted-foreground">
                Defina como os pedidos fluem entre a mesa, o garçom e a cozinha:
              </p>

              <div className="grid grid-cols-1 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModoOperacao("hibrido")}
                  className={`p-3 rounded-xl border text-left transition-all ${modoOperacao === "hibrido"
                    ? "bg-primary/10 border-primary text-foreground shadow-xs"
                    : "bg-card border-border text-muted-foreground hover:border-primary/40 hover:bg-muted/50"
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Híbrido / Suporte (Padrão)</span>
                    {modoOperacao === "hibrido" && <Check className="w-4 h-4 text-primary" />}
                  </div>
                  <span className="text-xs text-muted-foreground block mt-1 leading-snug">
                    O pedido é enviado diretamente para a cozinha. O garçom recebe e gerencia as solicitações.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setModoOperacao("com_garcom")}
                  className={`p-3 rounded-xl border text-left transition-all ${modoOperacao === "com_garcom"
                    ? "bg-primary/10 border-primary text-foreground shadow-xs"
                    : "bg-card border-border text-muted-foreground hover:border-primary/40 hover:bg-muted/50"
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Garçom Obrigatório</span>
                    {modoOperacao === "com_garcom" && <Check className="w-4 h-4 text-primary" />}
                  </div>
                  <span className="text-xs text-muted-foreground block mt-1 leading-snug">
                    O pedido fica pendente e o garçom valida antes de enviar para a cozinha.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setModoOperacao("balcao")}
                  className={`p-3 rounded-xl border text-left transition-all ${modoOperacao === "balcao"
                    ? "bg-primary/10 border-primary text-foreground shadow-xs"
                    : "bg-card border-border text-muted-foreground hover:border-primary/40 hover:bg-muted/50"
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Sem Garçom (Autoatendimento)</span>
                    {modoOperacao === "balcao" && <Check className="w-4 h-4 text-primary" />}
                  </div>
                  <span className="text-xs text-muted-foreground block mt-1 leading-snug">
                    O cliente pede na mesa e retira diretamente no balcão/caixa.
                  </span>
                </button>
              </div>
            </div>

            {/* MODO DE OPERAÇÃO DO KDS (COZINHA) */}
            <div className="space-y-4 pt-4 border-t border-border">
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-600" />
                  Modo de Operação do KDS (Cozinha)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Altere a forma como os pedidos são organizados no monitor da cozinha em tempo real.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Card 1: Modo Sequencial */}
                <label
                  className={`relative cursor-pointer rounded-xl border p-4 flex flex-col gap-2 transition-all duration-200 ${modoFilaKds === "sequencial"
                    ? "bg-primary/10 border-primary shadow-xs"
                    : "bg-card border-border hover:border-primary/40 hover:bg-muted/50"
                    }`}
                >
                  <input
                    type="radio"
                    name="modo_fila"
                    value="sequencial"
                    checked={modoFilaKds === "sequencial"}
                    onChange={() => setModoFilaKds("sequencial")}
                    className="sr-only"
                  />
                  <div className="flex items-center gap-2">
                    <div
                      className={`p-1.5 rounded-lg ${modoFilaKds === "sequencial"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                        }`}
                    >
                      <ListOrdered className="w-4 h-4" />
                    </div>
                    <span
                      className={`text-sm font-bold ${modoFilaKds === "sequencial" ? "text-primary" : "text-foreground"
                        }`}
                    >
                      Sequencial (Padrão)
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Pedidos entram na fila por ordem de chegada. Ideal para dias de movimento tranquilo ou cozinhas lineares.
                  </p>
                </label>

                {/* Card 2: Modo Agrupamento */}
                <label
                  className={`relative cursor-pointer rounded-xl border p-4 flex flex-col gap-2 transition-all duration-200 ${modoFilaKds === "agrupamento"
                    ? "bg-emerald-500/10 border-emerald-500 shadow-xs"
                    : "bg-card border-border hover:border-emerald-500/40 hover:bg-muted/50"
                    }`}
                >
                  <input
                    type="radio"
                    name="modo_fila"
                    value="agrupamento"
                    checked={modoFilaKds === "agrupamento"}
                    onChange={() => setModoFilaKds("agrupamento")}
                    className="sr-only"
                  />
                  <div className="absolute top-3 right-3 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded text-xs font-bold text-emerald-800 uppercase tracking-wider">
                     Apenas PRO
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className={`p-1.5 rounded-lg ${modoFilaKds === "agrupamento"
                        ? "bg-emerald-700 text-white"
                        : "bg-muted text-muted-foreground"
                        }`}
                    >
                      <Layers className="w-4 h-4" />
                    </div>
                    <span
                      className={`text-sm font-bold ${modoFilaKds === "agrupamento" ? "text-emerald-700" : "text-foreground"
                        }`}
                    >
                      Agrupamento Ágil
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Consolida pedidos da mesma mesa e prioriza pratos com base no tempo de preparo. Essencial para horários de pico.
                  </p>
                </label>
              </div>
            </div>

            {/* CONFIGURAÇÃO DA TAXA DE SERVIÇO */}
            <div className="space-y-3 p-4 rounded-xl bg-muted/30 border border-border">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Percent className="w-3.5 h-3.5 text-primary" />
                  Taxa de Serviço do Salão
                </label>
                <span className="text-xs font-mono font-bold text-primary">
                  {taxaServicoConfig}%
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Percentual sugerido na conta no momento do fechamento da mesa (0% para desativar, 10% padrão, até 20%).
              </p>
              <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-foreground">Permitir pagamento antecipado</p>
                  <p className="text-xs text-muted-foreground">
                    Libera o botão Cobrar mesmo com itens ainda não entregues na mesa.
                  </p>
                </div>
                <Switch
                  aria-label="Permitir pagamento antecipado"
                  checked={permitirPagamentoAntecipado}
                  onCheckedChange={setPermitirPagamentoAntecipado}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Input
                  id="config-taxa-servico"
                  aria-label="Percentual da taxa de serviço"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="30"
                  step="1"
                  value={taxaServicoConfig}
                  onChange={(e) => setTaxaServicoConfig(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="bg-background border-input text-foreground font-sans tabular-nums text-base sm:text-sm min-h-11 sm:min-h-10 w-24"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  {[0, 10, 12, 13, 15].map((sugestao) => (
                    <button
                      key={sugestao}
                      type="button"
                      onClick={() => setTaxaServicoConfig(sugestao)}
                      className={`min-h-11 sm:min-h-10 px-3 rounded-xl text-xs font-bold tabular-nums transition-all ${taxaServicoConfig === sugestao
                        ? "bg-neutral-900 text-white shadow-xs"
                        : "bg-card border border-border text-foreground hover:bg-muted"
                        }`}
                    >
                      {sugestao}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* LOCALIZAÇÃO PADRONIZADA DO ESTABELECIMENTO (UF E MUNICÍPIO) */}
            <div className="space-y-3 p-4 rounded-xl bg-muted/30 border border-border">
              <span className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-primary" />
                Localização do Estabelecimento
              </span>
              <p className="text-xs text-muted-foreground">
                Informe estado (UF) e município padronizados do estabelecimento.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="config-uf-restaurante" className="text-xs font-bold text-foreground block mb-1">
                    UF
                  </label>
                  <select
                    id="config-uf-restaurante"
                    value={ufRestaurante}
                    onChange={(e) => setUfRestaurante(e.target.value)}
                    className="w-full min-h-11 sm:min-h-10 px-3 bg-background border border-input rounded-xl text-base sm:text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="">Selecione...</option>
                    {UFS_BRASIL.map((uf) => (
                      <option key={uf} value={uf}>
                        {uf}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="config-municipio-restaurante" className="text-xs font-bold text-foreground block mb-1">
                    Município
                  </label>
                  <Input
                    id="config-municipio-restaurante"
                    type="text"
                    maxLength={80}
                    placeholder="Ex: São Paulo"
                    value={municipioRestaurante}
                    onChange={(e) => setMunicipioRestaurante(e.target.value)}
                    className="bg-background border-input text-foreground text-base sm:text-sm min-h-11 sm:min-h-10"
                  />
                </div>
              </div>
            </div>

            {/* CONFIGURAÇÃO DE PIX DO ESTABELECIMENTO (BACEN) */}
            <div className="space-y-3 p-4 rounded-xl bg-muted/30 border border-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="config-pix-ativo" className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                  Recebimento Instantâneo via Pix
                </label>
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-bold text-muted-foreground">
                    {pixAtivo ? "Ativado" : "Desativado"}
                  </span>
                  <Switch
                    id="config-pix-ativo"
                    aria-label="Ativar recebimento instantâneo via Pix"
                    checked={pixAtivo}
                    onCheckedChange={setPixAtivo}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Permita que clientes paguem a comanda via Copia-e-Cola ou QR Code direto para sua conta sem taxas de intermediação.
              </p>

              {pixAtivo && (
                <div className="space-y-3 pt-2 border-t border-border">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="config-pix-tipo" className="text-xs font-bold text-foreground block mb-1">
                        Tipo de Chave Pix
                      </label>
                      <select
                        id="config-pix-tipo"
                        value={pixTipoChave}
                        onChange={(e) => setPixTipoChave(e.target.value as TipoChavePix)}
                        className="w-full min-h-11 sm:min-h-10 px-3 bg-background border border-input rounded-xl text-base sm:text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      >
                        <option value="cpf">CPF</option>
                        <option value="cnpj">CNPJ</option>
                        <option value="telefone">Celular / WhatsApp</option>
                        <option value="email">E-mail</option>
                        <option value="aleatoria">Chave Aleatória (EVP)</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="config-pix-chave" className="text-xs font-bold text-foreground block mb-1">
                        Chave Pix
                      </label>
                      <Input
                        id="config-pix-chave"
                        type="text"
                        inputMode={
                          pixTipoChave === "cpf" || pixTipoChave === "cnpj"
                            ? "numeric"
                            : pixTipoChave === "telefone"
                              ? "tel"
                              : pixTipoChave === "email"
                                ? "email"
                                : "text"
                        }
                        placeholder="Ex: 12345678909 ou chave@pix.com"
                        value={pixChave}
                        onChange={(e) => setPixChave(e.target.value)}
                        className="bg-background border-input text-foreground text-base sm:text-sm min-h-11 sm:min-h-10"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="config-pix-beneficiario" className="text-xs font-bold text-foreground block mb-1">
                        Nome do Beneficiário / Titular
                      </label>
                      <Input
                        id="config-pix-beneficiario"
                        type="text"
                        maxLength={25}
                        placeholder="Ex: Bar do Marcus"
                        value={pixBeneficiario}
                        onChange={(e) => setPixBeneficiario(e.target.value)}
                        className="bg-background border-input text-foreground text-base sm:text-sm min-h-11 sm:min-h-10"
                      />
                      <span className="text-xs text-muted-foreground">Máximo 25 caracteres (padrão BACEN)</span>
                    </div>

                    <div>
                      <label htmlFor="config-pix-cidade" className="text-xs font-bold text-foreground block mb-1">
                        Cidade do Estabelecimento
                      </label>
                      <Input
                        id="config-pix-cidade"
                        type="text"
                        maxLength={15}
                        placeholder="Ex: Sao Paulo"
                        value={pixCidade}
                        onChange={(e) => setPixCidade(e.target.value)}
                        className="bg-background border-input text-foreground text-base sm:text-sm min-h-11 sm:min-h-10"
                      />
                      <span className="text-xs text-muted-foreground">Máximo 15 caracteres (padrão BACEN)</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* PATROCÍNIO OFICIAL DE MARCAS & ATIVAÇÃO DE VOUCHER B2B (+6 MESES PRO) */}
            <div className="space-y-3 p-4 rounded-xl bg-blue-50/50 border border-blue-200/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#102d4f] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  Patrocínio de Marcas & Voucher Corporativo B2B
                </span>
                {restaurante?.patrocinio?.ativo && (
                  <Badge className="bg-emerald-50 text-emerald-800 border-emerald-300 text-xs font-bold uppercase">
                    PRO Patrocinado Ativo
                  </Badge>
                )}
              </div>

              {restaurante?.patrocinio?.ativo ? (
                <div className="space-y-3">
                  <div className="p-3 bg-white rounded-xl border border-blue-100 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold text-neutral-900">
                        {restaurante.patrocinio.patrocinadorNome}
                      </span>
                      {restaurante.patrocinio.dataExpiracao && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          Validade: {new Date(restaurante.patrocinio.dataExpiracao).toLocaleDateString("pt-BR")}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Sua conta conta com todos os recursos da <strong>Linha PRO</strong> subsidiados por marcas parceiras.
                    </p>
                  </div>

                  {/* Campo para Inserir Patrocinador Complementar (+6 meses adicionais) */}
                  <div className="pt-2 border-t border-blue-100 space-y-2">
                    <label htmlFor="config-voucher-extra" className="text-xs font-bold text-neutral-800 block">
                      Adicionar Novo Patrocinador Não Concorrente (+6 Meses Grátis):
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        id="config-voucher-extra"
                        type="text"
                        placeholder="Ex: NOVOVOUCHER2026"
                        value={voucherPatrocinioInput}
                        onChange={(e) => setVoucherPatrocinioInput(e.target.value.toUpperCase())}
                        className="flex-1 min-w-[160px] bg-white border-blue-200 text-neutral-900 font-mono text-base sm:text-sm min-h-11 sm:min-h-10 uppercase"
                      />
                      <Button
                        type="button"
                        onClick={handleAtivarPatrocinio}
                        disabled={ativandoPatrocinio}
                        className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs min-h-11 sm:min-h-10 px-4 rounded-xl shrink-0"
                      >
                        {ativandoPatrocinio ? "Validando..." : "Somar +6 Meses"}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    Recebeu o MAYaMenu de uma marca parceira (cervejaria, indústria de carnes ou destilados)? Insira o código do voucher para liberar todos os recursos da <strong>Linha PRO</strong> por 6 meses:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="config-voucher-inicial"
                      aria-label="Código do voucher de parceiro"
                      type="text"
                      placeholder="Ex: PARCEIRO2026 ou VOUCHER"
                      value={voucherPatrocinioInput}
                      onChange={(e) => setVoucherPatrocinioInput(e.target.value.toUpperCase())}
                      className="flex-1 min-w-[160px] bg-white border-blue-200 text-neutral-900 font-mono text-base sm:text-sm min-h-11 sm:min-h-10 uppercase"
                    />
                    <Button
                      type="button"
                      onClick={handleAtivarPatrocinio}
                      disabled={ativandoPatrocinio}
                      className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs min-h-11 sm:min-h-10 px-5 rounded-xl shrink-0 shadow-sm"
                    >
                      {ativandoPatrocinio ? "Ativando..." : "Ativar Patrocínio (+6m PRO)"}
                    </Button>
                  </div>
                </div>
              )}

              {erroPatrocinio && (
                <div className="p-2.5 rounded-lg bg-blue-100 border border-blue-300 text-[#123b68] text-xs font-medium">
                  {erroPatrocinio}
                </div>
              )}

              {sucessoPatrocinio && (
                <div className="p-2.5 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-medium">
                  {sucessoPatrocinio}
                </div>
              )}
            </div>

            {/* LINKS JURÍDICOS E CONFORMIDADE */}
            <div className="pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
              <span>Conformidade & Legal</span>
              <div className="flex items-center gap-3">
                <Link
                  href="/termos-de-uso"
                  target="_blank"
                  className="hover:text-primary underline underline-offset-2"
                >
                  Termos de Uso
                </Link>
                <span>•</span>
                <Link
                  href="/politica-de-privacidade"
                  target="_blank"
                  className="hover:text-primary underline underline-offset-2"
                >
                  Privacidade (LGPD)
                </Link>
              </div>
            </div>

            {erroConfig && (
              <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-[#1456a0] text-xs font-medium">
                {erroConfig}
              </div>
            )}
          </div>

          <div className="px-5 sm:px-6 py-4 bg-muted/20 border-t border-border shrink-0 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setErroConfig(null);
                setModalConfigAberto(false);
              }}
              className="text-muted-foreground hover:text-foreground rounded-xl text-xs min-h-11 sm:min-h-10"
            >
              Fechar
            </Button>
            <Button
              type="button"
              onClick={async () => {
                const ok = await handleSalvarConfiguracoes();
                if (ok) setModalConfigAberto(false);
              }}
              disabled={salvandoConfig}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-xs min-h-11 sm:min-h-10 px-5 shadow-xs flex items-center gap-1.5"
            >
              {salvandoConfig ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Salvar Alterações"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <FichaTecnicaEditorModal
        open={Boolean(itemEditandoFicha)}
        onOpenChange={(open) => !open && setItemEditandoFicha(null)}
        restauranteId={restaurante?.id || ""}
        menuItem={itemEditandoFicha}
        fichaAtual={itemEditandoFicha ? fichasPorItem[itemEditandoFicha.id] : null}
      />

      <EspecialistaAssistenteModal
        open={modalEspecialistaAberto}
        onOpenChange={setModalEspecialistaAberto}
        emailInicial={user?.email || ""}
        restauranteId={restaurante?.id || ""}
        restauranteNome={restaurante?.nome || ""}
        origem={`admin_${modo}`}
        rotaAtual={`/admin/${modo}`}
        modulosAtivos={restaurante?.modulos}
      />

      <BibliotecaOpcoesModal
        open={modalBibliotecaAberto}
        onOpenChange={setModalBibliotecaAberto}
        restauranteId={restaurante?.id || ""}
        opcoes={opcoesGlobais}
        especializacao={normalizarEspecializacao(restaurante?.especializacao)}
      />
    </div>
  );
}
