"use client";

import React, { useState, useEffect } from "react";
import { moduloAtivo } from "@/lib/modules";
import { useAuth } from "@/context/auth-context";
import { CARDAPIO_DEMO } from "@/lib/mock-data";
import type { MenuItem, ComandaCliente, HistoricoSessaoMesa, TipoChavePix, FichaTecnicaItem } from "@/types";
import { getLimitesLicenca, getPlanoRestaurante } from "@/lib/licenca-limites";
import { parseDateToMillis } from "@/lib/datas";
import { db } from "@/lib/firebase";
import { collection, collectionGroup, query, where, onSnapshot } from "firebase/firestore";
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
} from "@/lib/restaurante-service";
import {
  registrarMovimentacaoFinanceira,
  paraCentavos,
  gerarIdempotencyKey,
} from "@/lib/financial-ledger";
import { GuidedEmptyCardapio } from "./guided-empty-cardapio";
import { ImportarCardapioModal } from "./importar-cardapio-modal";
import { ImportarCardapioIAModal } from "./importar-cardapio-ia-modal";
import { AdminQrScannerModal } from "./admin-qr-scanner-modal";
import { ModificadorBuilder } from "./modificador-builder";
import { GestaoEquipe } from "./gestao-equipe";
import { SetupMesas } from "./setup-mesas";
import { OnboardingTourCard } from "./onboarding-tour-card";
import { EspecialistaAssistenteModal } from "@/components/suporte/especialista-assistente-modal";
import { FichaTecnicaEditorModal } from "@/components/cozinha/ficha-tecnica-modal";
import { escutarFichasTecnicas } from "@/lib/fichas-tecnicas-service";
import { MAYA_MEDIA_LIBRARY } from "@/lib/maya-media-library";
import { validarVoucherPatrocinio, ativarPatrocinioNoRestaurante } from "@/lib/b2b-service";
import {
  criarPreferenciaMercadoPago,
  confirmarPagamentoProBackend,
} from "@/lib/mercadopago-service";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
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
  DollarSign,
  Check,
  Users,
  Clock,
  Bell,
  Upload,
  Camera,
  Trash2,
  Loader2,
  ImageIcon,
  Lock,
  TrendingUp,
  Sparkles,
  BarChart3,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  Pin,
  Settings,
  ListOrdered,
  Layers,
  Zap,
  Percent,
  BookOpen,
  CreditCard,
  ShieldCheck,
  Globe,
  CheckCircle2,
  Printer,
  SlidersHorizontal,
  Activity,
  HelpCircle,
  FileUp,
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
import { MESAS_INICIAIS, type MesaOperacional, type ComandaGarcom, TEMPO_TOLERANCIA_MINUTOS } from "@/components/garcom/garcom-view";
import { useTotalComanda } from "@/hooks/useTotalComanda";
import { useCacheMidiaOperacional } from "@/hooks/useCacheMidiaOperacional";

function ValorDinamicoMesa({
  restauranteId,
  mesaSelecionada,
  comandaId,
  taxaServicoPercentual,
}: {
  restauranteId?: string;
  mesaSelecionada: string | number;
  comandaId?: string;
  taxaServicoPercentual: number;
}) {
  const { totalCalculado, carregando } = useTotalComanda(
    restauranteId,
    mesaSelecionada,
    comandaId
  );
  const totalComTaxa =
    totalCalculado + totalCalculado * (taxaServicoPercentual / 100);

  if (carregando) {
    return (
      <span className="text-xs text-rose-400/50 block leading-none">
        Calculando...
      </span>
    );
  }

  return (
    <span className="text-sm font-black text-rose-400 block leading-none">
      {totalComTaxa.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      })}
    </span>
  );
}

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
  const [planoCheckoutSelecionado, setPlanoCheckoutSelecionado] = useState<"pro_mensal" | "pro_semestral">("pro_mensal");
  const [iniciandoCheckout, setIniciandoCheckout] = useState(false);
  const [avisoCheckout, setAvisoCheckout] = useState<{ tipo: "sucesso" | "erro" | "info"; msg: string } | null>(null);
  const [itensCardapio, setItensCardapio] = useState<MenuItem[]>([]);
  const [carregandoCardapio, setCarregandoCardapio] = useState(true);
  const [tourForcadoAberto, setTourForcadoAberto] = useState(false);
  const [modalEspecialistaAberto, setModalEspecialistaAberto] = useState(false);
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
            msg: "Pagamento confirmado pelo Mercado Pago. Sua assinatura MAYaMenu PRO está ativa, com 30 mesas e 60 itens de menu.",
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

  // Escuta o histórico de sessões encerradas e métricas agregadas econômicas
  useEffect(() => {
    if (!restaurante?.id) return;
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
  }, [restaurante?.id]);

  // Sincroniza cardápio e fichas técnicas do Chef em tempo real com o Firestore
  useEffect(() => {
    if (!restaurante?.id) return;

    setCarregandoCardapio(true);
    const unsub = escutarCardapio(restaurante.id, (novosItens) => {
      setItensCardapio(novosItens);
      setCarregandoCardapio(false);
    });
    const unsubFichas = escutarFichasTecnicas(restaurante.id, setFichasPorItem);

    return () => {
      unsub();
      unsubFichas();
    };
  }, [restaurante?.id]);

  // Pré-cache operacional leve das fotos otimizadas do cardápio ativo (/admin)
  useCacheMidiaOperacional(
    restaurante?.id,
    [
      restaurante?.configuracoes?.logoUrl,
      restaurante?.configuracoes?.capaUrl,
      ...itensCardapio.map((i) => i.fotoUrl),
      ...Object.values(fichasPorItem).map((f) => f.fotoReferenciaUrl),
    ],
    Boolean(restaurante?.id)
  );

  // Controle de Mesas do Salão (sincronizadas com Firestore conforme o limite do plano)
  const { maxMesas, maxItensMenu } = getLimitesLicenca(restaurante);
  const [mesasKdsAtivas, setMesasKdsAtivas] = useState<number[]>([]);

  useEffect(() => {
    if (!restaurante?.id) return;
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
  }, [restaurante?.id]);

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

  // Escuta comandas reais do restaurante no Firestore para o Salão do Admin com tratamento de remoção em tempo real
  useEffect(() => {
    const idBusca = restaurante?.id || restaurante?.slug;
    if (!idBusca) return;

    const idsParaBuscar = Array.from(
      new Set([restaurante?.id, restaurante?.slug].filter(Boolean) as string[])
    );

    const q = query(
      collectionGroup(db, "comandas_abertas"),
      where("restauranteId", "==", restaurante.id)
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const lista: Array<ComandaCliente & { refPath: string }> = [];
        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data() as ComandaCliente;
          if ((data as any).arquivada === true) return;
          lista.push({
            ...data,
            id: docSnap.id,
            refPath: docSnap.ref.path,
          });
        });

        setComandas(lista);

        // Reconstrói as mesas com base nas comandas ativas e no limite do plano
        const mapa = new Map<number, MesaOperacional>();
        for (let i = 1; i <= maxMesas; i++) {
          mapa.set(i, { numero: i, status: "livre", comandas: [] });
        }

        for (const c of lista) {
          if ((c as any).arquivada === true) continue;
          const numMesa = Number(c.mesa) || 1;
          const mesaAtual = mapa.get(numMesa) || { numero: numMesa, status: "livre", comandas: [] };
          const garcomChamadoAtivo = Boolean(c.chamadoGarcom?.ativo);

          mesaAtual.comandas.push({
            id: c.id,
            nomeCliente: c.nomeCliente,
            subtotal: c.subtotal || 0,
            status: c.status,
            metodoPagamento: c.metodoPagamento,
            itens: [],
            chamadoGarcom: c.chamadoGarcom,
          });

          if (garcomChamadoAtivo) {
            mesaAtual.chamandoGarcom = true;
          }

          if (c.status === "conta_pedida") {
            mesaAtual.status = "conta_pedida";
          } else if (c.status === "pago") {
            const todasPagas = mesaAtual.comandas.every((cmd) => cmd.status === "pago");
            if (todasPagas && mesaAtual.status !== "conta_pedida") {
              mesaAtual.status = "paga_ocupada";

              // Registra o momento em que a conta foi paga a partir de atualizadoEm
              const millisPago = parseDateToMillis(c.atualizadoEm);

              if (millisPago) {
                if (!mesaAtual.pagoEm || millisPago > mesaAtual.pagoEm) {
                  mesaAtual.pagoEm = millisPago;
                }
              }

              // Alerta Proativo de Upsell: verifica se já ultrapassou o tempo de tolerância
              if (mesaAtual.pagoEm) {
                const minutosPassados = (Date.now() - mesaAtual.pagoEm) / (1000 * 60);
                if (minutosPassados >= TEMPO_TOLERANCIA_MINUTOS) {
                  mesaAtual.alertaUpsell = true;
                }
              }
            }
          } else if (mesaAtual.status !== "conta_pedida" && mesaAtual.status !== "paga_ocupada") {
            mesaAtual.status = "ocupada";
          }

          mapa.set(numMesa, mesaAtual);
        }

        const novasMesas = Array.from(mapa.values());
        setMesas(novasMesas);

        // Sincroniza a mesa selecionada se estiver aberta no modal
        setMesaSelecionada((prevSelecionada) => {
          if (!prevSelecionada) return null;
          const mesaAtualizada = mapa.get(prevSelecionada.numero);
          return mesaAtualizada || { numero: prevSelecionada.numero, status: "livre", comandas: [] };
        });
      },
      (err) => {
        console.warn("Listener de comandas do salão no Admin indisponível:", err);
      }
    );

    return () => unsub();
  }, [restaurante?.id, restaurante?.slug, maxMesas]);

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
      // O estado visual só muda depois da confirmação transacional do backend.
      await marcarComandaPagaFirestore(restaurante.id, mesaNumero, clienteId);
      const mesaAlvo = mesas.find((m) => m.numero === mesaNumero);
      const comandaAlvo = mesaAlvo?.comandas.find((c) => c.id === clienteId);
      const valorCentavos = paraCentavos(comandaAlvo?.subtotal || 0);
      await registrarMovimentacaoFinanceira({
        restauranteId: restaurante.id,
        idempotencyKey: gerarIdempotencyKey(`pag_${mesaNumero}_${clienteId}`),
        sessaoMesaId: clienteId,
        mesa: mesaNumero,
        tipo: "pagamento_total",
        valorCentavos,
        operadorUid: user?.uid || "admin",
      }).catch((e) => console.warn("Aviso ledger:", e));
    } catch (err) {
      console.error("Falha ao confirmar pagamento da comanda:", err);
      alert(err instanceof Error ? err.message : "Não foi possível confirmar o pagamento.");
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
      alert("Não há comandas identificadas para liberar esta mesa.");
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
      alert(err instanceof Error ? err.message : "Não foi possível liberar a mesa.");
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
      alert(err instanceof Error ? err.message : "Não foi possível encerrar o chamado.");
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
    observacao?: string
  ) => {
    const precoFinal = item.precoBase * quantidade;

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
                      precoFinal: item.precoBase,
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
                  precoFinal: item.precoBase,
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
                    precoFinal: item.precoBase,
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
                precoFinal: item.precoBase,
              },
            ],
          },
        ],
      };
    });

    // Injeção real no Firestore para o KDS da Cozinha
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
  const [itemEmEdicao, setItemEmEdicao] = useState<Partial<MenuItem> | null>(null);
  const [salvandoPrato, setSalvandoPrato] = useState(false);
  const [arquivoFoto, setArquivoFoto] = useState<File | null>(null);
  const [previewFoto, setPreviewFoto] = useState<string | null>(null);
  const [enviandoFoto, setEnviandoFoto] = useState(false);

  const handleAbrirNovoPrato = () => {
    setArquivoFoto(null);
    setPreviewFoto(null);
    setItemEmEdicao({
      id: `item-${Date.now().toString(36)}`,
      nome: "",
      categoria: "Hambúrgueres",
      descricao: "",
      precoBase: 30,
      tempoPreparoEstimado: 15,
      ativo: true,
      fotoUrl: "",
      grupoModificadores: [],
    });
    setModalPratoAberto(true);
  };

  const handleEditarPrato = (item: MenuItem) => {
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
      alert("A imagem selecionada ultrapassa o limite de 5MB. Escolha uma imagem menor.");
      return;
    }

    setArquivoFoto(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewFoto(objectUrl);
  };

  const handleRemoverFoto = () => {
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
        alert("Não foi possível enviar a foto no momento. O prato será salvo com as informações de texto.");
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
      alert(
        "Este produto faz parte do programa de patrocínio oficial com a marca parceira e não pode ser excluído do cardápio enquanto a concessão patrocinada estiver ativa. Você pode alterar o preço de venda ou desativar temporariamente a disponibilidade se estiver sem estoque."
      );
      return;
    }

    if (!window.confirm("Tem certeza que deseja excluir este prato do cardápio?")) return;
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
          capaUrl: restaurante?.configuracoes?.capaUrl || "/images/capa-padrao.webp",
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
      {/* TARJA BLACK FREEDAY EXIBIDA APENAS EM GERENCIAL E SETUP (NÃO POLUI O CAIXA/OPERAÇÃO) */}
      {modo !== "operacao" && restaurante?.plano !== "pro" && !restaurante?.patrocinio?.ativo && (
        <div className="bg-neutral-950 text-white border-b border-neutral-800 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 shadow-xs z-30">
          <div className="flex items-center gap-2 mx-auto sm:mx-0 flex-wrap justify-center">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500/20 to-rose-500/20 border border-amber-500/40 text-[10px] font-black uppercase tracking-wider text-amber-300">
              🖤 BLACK FREEDAY
            </span>
            <span className="text-neutral-200 font-medium">
              Comece <strong>100% Grátis</strong> no Free ou turbine seu salão com o PRO por <strong>R$ 41,50/mês</strong>!
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setPlanoCheckoutSelecionado("pro_semestral");
              setModalProAberto(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 hover:from-amber-400 hover:to-rose-500 text-white font-black text-[11px] shadow-xs cursor-pointer transition-all active:scale-95 mx-auto sm:mx-0 shrink-0"
          >
            <span>Garantir PRO com 17% OFF</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* BARRA SUPERIOR DO PAINEL SEPARADA POR CONTEXTO DE ROTA */}
      <header className="px-4 sm:px-6 py-3 bg-card border-b border-border flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-600 flex items-center justify-center font-black text-white shadow-md">
            M
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black tracking-tight leading-tight">
                {restaurante?.nome || "Painel MAYaMenu"}
              </h1>
              {restaurante?.patrocinio?.ativo ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1 shrink-0 shadow-2xs">
                  <Sparkles className="w-2.5 h-2.5 text-amber-600" />
                  Patrocinado por {restaurante.patrocinio.patrocinadorNome}
                </span>
              ) : restaurante?.plano === "pro" ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1 shrink-0 shadow-2xs">
                  <Sparkles className="w-2.5 h-2.5 text-emerald-600" />
                  Plano PRO Ativo
                </span>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Plano Free
                  </span>
                  {modo !== "operacao" && (
                    <button
                      type="button"
                      onClick={() => setModalConfigAberto(true)}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                      title="Possui um voucher de patrocinador? Clique para ativar"
                    >
                      <span>Voucher</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {modo === "operacao"
                ? "Operação ao Vivo • Salão & Balcão"
                : modo === "gerencial"
                  ? "Gerencial • Cardápio & Resultados"
                  : "Setup • Mesas, Equipe & Configurações"}
            </p>
          </div>
        </div>

        {/* SELETOR PRINCIPAL DE ROTAS: OPERAÇÃO | GERENCIAL | SETUP */}
        <nav
          aria-label="Alternar área do painel"
          className="order-3 lg:order-none w-full lg:w-auto grid grid-cols-3 lg:flex items-center gap-1 p-1 bg-muted/70 border border-border rounded-2xl shadow-2xs"
        >
          <Link
            href="/admin/operacao"
            className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
              modo === "operacao"
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span>Operação</span>
            {mesas.filter((m) => m.status !== "livre").length > 0 && (
              <Badge className="bg-amber-500 text-neutral-950 text-[10px] font-black px-1.5 py-0 h-4">
                {mesas.filter((m) => m.status !== "livre").length}
              </Badge>
            )}
          </Link>

          <Link
            href="/admin/gerencial"
            className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
              modo === "gerencial"
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>Gerencial</span>
          </Link>

          <Link
            href="/admin/setup"
            className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
              modo === "setup"
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Setup</span>
          </Link>
        </nav>

        {/* AÇÕES CONTEXTUAIS DA ROTA ATUAL */}
        <div className="flex flex-wrap items-center gap-1.5">
          {modo === "operacao" && (
            <>
              <Button
                type="button"
                onClick={() => setScannerBalcaoAberto(true)}
                className="bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs h-9 px-3 rounded-xl flex items-center gap-1.5 shadow-xs transition-all active:scale-95"
                title="Escanear comanda do cliente no balcão para baixa imediata"
              >
                <QrCode className="w-3.5 h-3.5 text-neutral-950" />
                <span className="hidden sm:inline">Escanear Comanda</span>
              </Button>

              <Link href={restaurante?.id ? `/cozinha?r=${encodeURIComponent(restaurante.id)}` : "/cozinha"} target="_blank">
                <Button
                  variant="outline"
                  className="bg-card border-border hover:bg-muted text-amber-600 dark:text-amber-400 font-bold text-xs h-9 px-3 rounded-xl flex items-center gap-1.5"
                >
                  <ChefHat className="w-3.5 h-3.5" />
                  <span>KDS Cozinha</span>
                  <ExternalLink className="w-3 h-3 opacity-60" />
                </Button>
              </Link>

              <Link href={restaurante?.id ? `/garcom?r=${encodeURIComponent(restaurante.id)}` : "/garcom"} target="_blank" className="relative group">
                <Button
                  variant="outline"
                  className="bg-card border-border hover:bg-muted text-emerald-600 dark:text-emerald-400 font-bold text-xs h-9 px-3 rounded-xl flex items-center gap-1.5 shadow-2xs hover:border-emerald-300 transition-all"
                  title={!moduloAtivo("mod.garcom_salao") ? "Disponível na versão Pro" : "Abrir o Terminal de Pedidos e Atendimento do Garçom em nova aba"}
                >
                  <UtensilsCrossed className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>App Garçom</span>
                  {!moduloAtivo("mod.garcom_salao") && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[9px] font-black uppercase text-amber-600">
                      Pro
                    </span>
                  )}
                  <ExternalLink className="w-3 h-3 opacity-60" />
                </Button>
                {!moduloAtivo("mod.garcom_salao") && (
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 py-1 text-[10px] font-bold text-white shadow-lg">
                    Disponível na versão Pro
                  </span>
                )}
              </Link>

              <Link href={`${urlPublica}?mesa=1`} target="_blank">
                <Button
                  variant="outline"
                  className="bg-card border-border hover:bg-muted text-foreground font-bold text-xs h-9 px-3 rounded-xl flex items-center gap-1.5"
                  title="Visualizar o cardápio digital como cliente"
                >
                  <Smartphone className="w-3.5 h-3.5 text-rose-500" />
                  <span className="hidden md:inline">Cardápio PWA</span>
                  <ExternalLink className="w-3 h-3 opacity-60" />
                </Button>
              </Link>

              <Button
                type="button"
                variant="ghost"
                onClick={() => setTourForcadoAberto((v) => !v)}
                className="text-muted-foreground hover:text-foreground hover:bg-muted rounded-xl text-xs h-9 px-2.5 flex items-center gap-1"
                title="Abrir Guia Rápido (Tour de 4 passos)"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Guia</span>
              </Button>
            </>
          )}

          {modo === "gerencial" && (
            <Link href={`${urlPublica}?mesa=1`} target="_blank">
              <Button
                variant="outline"
                className="bg-card border-border hover:bg-muted text-foreground font-bold text-xs h-9 px-3 rounded-xl flex items-center gap-1.5"
                title="Visualizar o cardápio publicado para os clientes"
              >
                <Smartphone className="w-3.5 h-3.5 text-rose-500" />
                <span>Ver Cardápio PWA</span>
                <ExternalLink className="w-3 h-3 opacity-60" />
              </Button>
            </Link>
          )}

          {modo === "setup" && (
            <div className="flex items-center gap-1 p-1 bg-muted/60 border border-border/80 rounded-xl">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModalConfigAberto(true)}
                className="text-foreground hover:bg-card font-bold text-xs h-7 px-2.5 rounded-lg flex items-center gap-1.5"
                title="Ajustes da Loja, Pix, Taxa e Aparência"
              >
                <Settings className="w-3.5 h-3.5 text-primary" />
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
                className="text-muted-foreground hover:text-foreground hover:bg-card font-semibold text-xs h-7 px-2.5 rounded-lg flex items-center gap-1.5"
                title="Simulador de Impressora Térmica (PDF 80mm)"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Teste 80mm</span>
              </Button>

              <Link href="/manual" target="_blank">
                <Button
                  variant="ghost"
                  className="text-muted-foreground hover:text-foreground hover:bg-card font-semibold text-xs h-7 px-2.5 rounded-lg flex items-center gap-1.5"
                  title="Abrir Manual Completo"
                >
                  <BookOpen className="w-3.5 h-3.5 text-rose-500" />
                  <span className="hidden sm:inline">Manual</span>
                </Button>
              </Link>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => setModalEspecialistaAberto(true)}
            className="bg-card border-border hover:bg-muted text-foreground font-bold text-xs h-9 px-3 rounded-xl flex items-center gap-1.5"
            title="Abrir Central de Ajuda Contextual com IA"
          >
            <HelpCircle className="w-3.5 h-3.5 text-rose-500" />
            <span className="hidden sm:inline">Ajuda IA</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            onClick={logout}
            className="text-muted-foreground hover:text-rose-600 hover:bg-muted rounded-xl text-xs h-9 px-2.5 transition-colors"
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
              : "bg-rose-50 border-rose-200 text-rose-900"
            }`}
        >
          <div className="flex items-center justify-center gap-2 mx-auto">
            {avisoCheckout.tipo === "sucesso" ? (
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : avisoCheckout.tipo === "info" ? (
              <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-rose-600 shrink-0" />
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

      {/* SUB-NAVEGAÇÃO ESPECÍFICA DE GERENCIAL OU SETUP (OPERAÇÃO VAI DIRETO AO SALÃO) */}
      {modo !== "operacao" && (
        <div className="border-b border-border px-4 sm:px-6 bg-card/60">
          <div className="flex items-center justify-between gap-2 max-w-5xl mx-auto overflow-x-auto py-1.5">
            {modo === "gerencial" ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAbaAtiva("cardapio")}
                  className={`py-2 px-3.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
                    abaAtiva === "cardapio"
                      ? "bg-primary/10 text-primary border border-primary/25 shadow-2xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  <UtensilsCrossed className="w-4 h-4" />
                  <span>Cardápio &amp; Itens ({itensCardapio.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAbaAtiva("analytics")}
                  className={`py-2 px-3.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 relative group whitespace-nowrap ${
                    abaAtiva === "analytics"
                      ? "bg-primary/10 text-primary border border-primary/25 shadow-2xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  <BarChart3 className="w-4 h-4 text-amber-500" />
                  <span className="flex items-center gap-1.5">
                    MAYa Inteligência
                    <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[9px] font-black uppercase px-1.5 py-0">
                      PRO 🚀
                    </Badge>
                  </span>
                  {!moduloAtivo("mod.analytics_historico") && getPlanoRestaurante(restaurante) === "free" && (
                    <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 top-full mt-1 z-50 whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 py-1 text-[10px] font-bold text-white shadow-lg">
                      Disponível na versão Pro
                    </span>
                  )}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAbaAtiva("mesas_setup")}
                  className={`py-2 px-3.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
                    abaAtiva === "mesas_setup"
                      ? "bg-primary/10 text-primary border border-primary/25 shadow-2xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  <span>Mesas, Praças &amp; QR Codes</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAbaAtiva("equipe")}
                  className={`py-2 px-3.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
                    abaAtiva === "equipe"
                      ? "bg-primary/10 text-primary border border-primary/25 shadow-2xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Equipe, PINs &amp; QRs de Setor</span>
                  {moduloAtivo("core.chef") && (
                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-[9px] font-black uppercase px-1.5 py-0">
                      Chef Free
                    </Badge>
                  )}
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
            <div className="mb-4 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm font-bold text-rose-900">
                Comunicações de Mesa:{" "}
                {alertasComunicacao
                  .map((a) => `Mesa ${a.mesa} (${a.tipo})`)
                  .join(" • ")}
              </div>
              {abaAtiva !== "monitor" && (
                <Link
                  href="/admin/operacao"
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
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
                <Loader2 className="w-8 h-8 text-rose-500 animate-spin" />
                <p className="text-xs font-bold text-neutral-400">Carregando cardápio...</p>
              </div>
            ) : itensCardapio.length === 0 ? (
              /* GUIDED EMPTY STATE: CONVITE AO ESPAÇO DO CHEF OU WIZARD LOCAL */
              <div className="space-y-4">
                <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <ChefHat className="w-5 h-5 text-amber-600 shrink-0" />
                    <div>
                      <p className="text-xs font-black text-foreground">
                        Prefere criar os pratos junto com a Cozinha e já salvar a Ficha Técnica?
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        O Admin entra direto no Espaço do Chef (`/cozinha/receitas`) sem precisar digitar PIN.
                      </p>
                    </div>
                  </div>
                  <Link
                    href={
                      restaurante?.id
                        ? `/cozinha/receitas?r=${encodeURIComponent(restaurante.id)}`
                        : "/cozinha/receitas"
                    }
                  >
                    <Button
                      type="button"
                      className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs"
                    >
                      Criar 1º Item no Espaço do Chef
                    </Button>
                  </Link>
                  <Button
                    type="button"
                    onClick={() => setModalImportarIAAberto(true)}
                    className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1.5 shadow-md shadow-rose-600/20"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Importar Cardápio com IA (Foto ou PDF)</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setModalImportarCardapioAberto(true)}
                    className="h-9 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <FileUp className="w-3.5 h-3.5 text-rose-600" />
                    <span>Importar JSON</span>
                  </Button>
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
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-neutral-950">Gestão & Ordenação de Pratos</h2>
                    <p className="text-xs text-neutral-500">
                      Organize a ordem dos seus pratos de forma tátil, ajuste preços ou pause esgotados.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={
                        restaurante?.id
                          ? `/cozinha/receitas?r=${encodeURIComponent(restaurante.id)}`
                          : "/cozinha/receitas"
                      }
                      target="_blank"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        className="h-9 px-3.5 rounded-xl text-xs font-bold border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 flex items-center gap-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Livro do Chef</span>
                        <ExternalLink className="w-3 h-3 opacity-60" />
                      </Button>
                    </Link>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setModalImportarIAAberto(true)}
                      className="h-9 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-rose-600" />
                      <span>Importar IA (Foto/PDF)</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setModalImportarCardapioAberto(true)}
                      className="h-9 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
                    >
                      <FileUp className="w-3.5 h-3.5 text-rose-600" />
                      <span>Importar JSON</span>
                    </Button>

                    <Button
                      type="button"
                      onClick={handleAbrirNovoPrato}
                      className="bg-rose-600 hover:bg-rose-500 text-white font-black text-xs h-9 px-4 rounded-xl flex items-center gap-1.5 shadow-md shadow-rose-600/20"
                    >
                      <Plus className="w-4 h-4" />
                      <span>+ Adicionar Novo Item</span>
                    </Button>
                  </div>
                </div>

                {/* AGRUPAMENTO POR CATEGORIAS COM ORDENAÇÃO TÁTIL (Patrocinadas em 1º lugar) */}
                {(() => {
                  const todasCats = Array.from(new Set(itensCardapio.map((i) => i.categoria || "Geral")));
                  const catsComPatrocinio = todasCats.filter((cat) =>
                    itensCardapio.some(
                      (i) =>
                        (i.categoria || "Geral") === cat &&
                        Boolean(i.origemPatrocinadorId || i.seloPatrocinador || (i as any).posicaoFixaTopo)
                    )
                  );
                  const outrasCats = todasCats.filter((cat) => !catsComPatrocinio.includes(cat));
                  const categoriasOrdenadas = [...catsComPatrocinio, ...outrasCats];

                  return categoriasOrdenadas.map((catNome) => {
                    const itensDaCat = itensCardapio
                      .filter((i) => (i.categoria || "Geral") === catNome)
                      .sort((a, b) => {
                        const aPat = Boolean(a.origemPatrocinadorId || a.seloPatrocinador || (a as any).posicaoFixaTopo);
                        const bPat = Boolean(b.origemPatrocinadorId || b.seloPatrocinador || (b as any).posicaoFixaTopo);
                        if (aPat && !bPat) return -1;
                        if (!aPat && bPat) return 1;
                        return (a.ordem ?? 0) - (b.ordem ?? 0);
                      });

                    const temPatrocinadoNestaCat = itensDaCat.some(
                      (i) => Boolean(i.origemPatrocinadorId || i.seloPatrocinador || (i as any).posicaoFixaTopo)
                    );

                    return (
                      <div key={catNome} className="space-y-2.5">
                        <div className="flex items-center gap-2 px-1">
                          <span className={`w-2 h-2 rounded-full ${temPatrocinadoNestaCat ? "bg-amber-500" : "bg-rose-600"}`} />
                          <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
                            <span>{catNome} ({itensDaCat.length})</span>
                            {temPatrocinadoNestaCat && (
                              <span className="text-[9px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold uppercase">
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
                                      <Image src={item.fotoUrl} alt={item.nome} fill className="object-cover" />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <h4 className="text-sm font-black text-neutral-950 truncate">{item.nome}</h4>
                                      {precoPendente && (
                                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1 shrink-0">
                                          Preço pendente
                                        </span>
                                      )}
                                      {!item.ativo && (
                                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-neutral-200 text-neutral-700 border border-neutral-300 shrink-0">
                                          Indisponível
                                        </span>
                                      )}
                                      {ehPatrocinado && (
                                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1 shrink-0 shadow-2xs">
                                          <Sparkles className="w-2.5 h-2.5 text-amber-600" />
                                          {item.seloPatrocinador || "Parceiro Oficial"} • Fixado no Topo
                                        </span>
                                      )}
                                      {fichasPorItem[item.id] && (
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 shrink-0">
                                          <BookOpen className="w-2.5 h-2.5 text-emerald-600" />
                                          Ficha Técnica
                                        </span>
                                      )}
                                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 border border-neutral-200 font-bold">
                                        #{idx + 1}
                                      </span>
                                    </div>
                                    <p className="text-xs text-neutral-500 truncate max-w-md mt-0.5">
                                      {item.descricao}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 mt-1">
                                      <span
                                        className={`text-xs font-black ${
                                          precoPendente ? "text-amber-800" : "text-rose-600"
                                        }`}
                                      >
                                        {(Number.isFinite(item.precoBase) ? item.precoBase : 0).toLocaleString("pt-BR", {
                                          style: "currency",
                                          currency: "BRL",
                                        })}
                                      </span>
                                      {precoPendente && (
                                        <button
                                          type="button"
                                          onClick={() => handleEditarPrato(item)}
                                          className="text-[11px] font-bold text-amber-900 underline underline-offset-2 hover:text-amber-700"
                                        >
                                          Definir preço
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between sm:justify-end gap-2.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-border">
                                  {/* CONTROLES TÁTEIS DE ORDENAÇÃO */}
                                  <div className="flex items-center gap-1 bg-muted/60 border border-border p-1 rounded-xl">
                                    <button
                                      type="button"
                                      onClick={() => handleMoverItem(item, "cima")}
                                      disabled={ehPrimeiro || ehPatrocinado}
                                      title={ehPatrocinado ? "Item patrocinado com posição contratual fixa no topo" : "Mover para cima"}
                                      className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none transition-all active:scale-90"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleMoverItem(item, "baixo")}
                                      disabled={ehUltimo || ehPatrocinado}
                                      title={ehPatrocinado ? "Item patrocinado com posição contratual fixa no topo" : "Mover para baixo"}
                                      className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none transition-all active:scale-90"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleFixarTopo(item)}
                                      disabled={ehPrimeiro || ehPatrocinado}
                                      title={ehPatrocinado ? "Item já está no topo por patrocínio" : "Destacar no Topo desta categoria"}
                                      className="px-2 py-1 rounded-lg text-[10px] font-black uppercase text-amber-500 hover:bg-amber-500/10 disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center gap-1"
                                    >
                                      <Pin className="w-3 h-3" />
                                      <span>Topo</span>
                                    </button>
                                  </div>

                                  {/* AÇÕES DE EDIÇÃO & DISPONIBILIDADE */}
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setItemEditandoFicha(item)}
                                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors border flex items-center gap-1 ${
                                        fichasPorItem[item.id]
                                          ? "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                                          : "bg-card hover:bg-muted text-muted-foreground border-border"
                                      }`}
                                      title="Cadastrar ou editar receita, gramatura e modo de preparo deste prato"
                                    >
                                      <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                                      <span>Ficha</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleEditarPrato(item)}
                                      className="px-2.5 py-1.5 bg-muted hover:bg-muted/80 text-foreground rounded-lg text-xs font-semibold transition-colors border border-border"
                                    >
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleExcluirPrato(item.id, item.fotoUrl)}
                                      className={`p-1.5 rounded-lg text-xs transition-colors border ${item.bloqueadoParaExclusao
                                        ? "bg-amber-50 text-amber-700 hover:bg-amber-100 hover:text-amber-800 border-amber-200 cursor-help"
                                        : "bg-red-500/10 hover:bg-red-500/20 text-red-500 border-red-500/20"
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
                  });
                })()}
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
                {/* Legenda de Status */}
                <div className="flex items-center gap-3 text-xs font-semibold">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span className="w-2.5 h-2.5 rounded-full bg-neutral-400 dark:bg-neutral-600" />
                    Livre
                  </span>
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    Ocupada
                  </span>
                  {(() => {
                    const qtdContaPedida = mesas.filter(
                      (m) => m.status === "conta_pedida"
                    ).length;
                    const temContaPedida = qtdContaPedida > 0;
                    return (
                      <span
                        className={`flex items-center gap-1.5 ${
                          temContaPedida
                            ? "text-rose-600 dark:text-rose-400 font-bold"
                            : "text-muted-foreground"
                        }`}
                      >
                        <span className="relative flex w-2.5 h-2.5">
                          {temContaPedida && (
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                          )}
                          <span className="relative inline-flex rounded-full w-2.5 h-2.5 bg-rose-500" />
                        </span>
                        Pediu Conta{temContaPedida ? ` (${qtdContaPedida})` : ""}
                      </span>
                    );
                  })()}
                </div>

                <Link href="/admin/setup">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-3 rounded-xl text-xs font-bold border-border text-muted-foreground hover:text-foreground flex items-center gap-1.5"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Setup de Mesas</span>
                  </Button>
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
                      <div
                        key={num}
                        onClick={() => handleAbrirMesa(num)}
                        className={`p-3.5 sm:p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between min-h-[140px] group relative overflow-hidden cursor-pointer select-none active:scale-[0.98] ${ehChamado
                          ? "bg-amber-50 border-amber-500 ring-2 ring-amber-400/50 shadow-md shadow-amber-500/10 animate-pulse"
                          : mesa.status === "conta_pedida"
                            ? "bg-rose-50/90 border-rose-500 ring-2 ring-rose-400/50 hover:border-rose-600 shadow-md shadow-rose-600/10"
                            : mesa.status === "paga_ocupada"
                              ? "bg-emerald-50/90 border-emerald-500 shadow-md shadow-emerald-600/10"
                              : mesa.status === "ocupada"
                                ? "bg-amber-50/70 border-amber-400 hover:border-amber-500 shadow-sm"
                                : "bg-white border-neutral-200/90 hover:border-neutral-400 shadow-sm hover:shadow-md"
                          }`}
                      >
                        {/* Indicador de Status Superior */}
                        <div className="flex items-start justify-between w-full">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm transition-transform group-hover:scale-105 ${ehChamado
                              ? "bg-amber-400 text-neutral-950 font-black shadow-md shadow-amber-400/50 animate-bounce"
                              : mesa.status === "conta_pedida"
                                ? "bg-rose-600 text-white shadow-md shadow-rose-600/40 animate-pulse"
                                : mesa.status === "paga_ocupada"
                                  ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/40"
                                  : mesa.status === "ocupada"
                                    ? "bg-amber-500 text-neutral-950 font-black shadow-md"
                                    : "bg-neutral-100 text-neutral-900 border border-neutral-200 group-hover:bg-neutral-200/70"
                              }`}
                          >
                            {num}
                          </div>

                          <div className="flex flex-col items-end gap-1">
                            {ehChamado && (
                              <Badge className="bg-amber-400 text-neutral-950 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 flex items-center gap-1 shadow-md">
                                <Bell className="w-2.5 h-2.5 fill-neutral-950" />
                                Garçom!
                              </Badge>
                            )}

                            <Badge
                              variant="outline"
                              className={`text-[9px] uppercase font-black tracking-wider px-2 py-0.5 rounded-full ${mesa.status === "conta_pedida"
                                ? mesa.comandas.some((cmd) => cmd.metodoPagamento === "pix")
                                  ? "bg-teal-100 text-teal-800 border-teal-300 font-black flex items-center gap-1"
                                  : "bg-rose-100 text-rose-700 border-rose-300 font-black"
                                : mesa.status === "paga_ocupada"
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-300 font-black"
                                  : mesa.status === "ocupada"
                                    ? "bg-amber-100 text-amber-900 border-amber-300 font-black"
                                    : "bg-neutral-100 text-neutral-600 border-neutral-200 font-bold"
                                }`}
                            >
                              {mesa.status === "conta_pedida" ? (
                                mesa.comandas.some((cmd) => cmd.metodoPagamento === "pix") ? (
                                  <>
                                    <QrCode className="w-2.5 h-2.5" />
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
                              <Badge className="bg-purple-100 text-purple-900 border border-purple-300 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 shadow-xs flex items-center gap-1 animate-pulse">
                                ⏳ +15m parada
                              </Badge>
                            )}
                          </div>
                        </div>

                        {/* Resumo da Mesa */}
                        <div className="mt-3">
                          <span className="text-xs font-black text-neutral-950 block">Mesa {num}</span>
                          {mesa.status !== "livre" ? (
                            <div className="mt-1">
                              {mesa.comandas.length === 1 ? (
                                <ValorDinamicoMesa
                                  restauranteId={restaurante?.id}
                                  mesaSelecionada={num}
                                  comandaId={mesa.comandas[0].id}
                                  taxaServicoPercentual={restaurante?.configuracoes?.taxaServico ?? 10}
                                />
                              ) : (
                                <span className="text-sm font-black text-rose-600 block leading-none">
                                  {(() => {
                                    const subTotal = mesa.comandas.reduce((acc, c) => acc + (c.subtotal || 0), 0);
                                    const taxaPct = restaurante?.configuracoes?.taxaServico ?? 10;
                                    return (subTotal + subTotal * (taxaPct / 100)).toLocaleString("pt-BR", {
                                      style: "currency",
                                      currency: "BRL",
                                    });
                                  })()}
                                </span>
                              )}
                              <span className="text-[10px] text-neutral-500 flex items-center gap-1 mt-1 font-semibold">
                                <Users className="w-3 h-3 text-neutral-500" />
                                {qtdClientes} {qtdClientes === 1 ? "pessoa" : "pessoas"}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[10px] text-emerald-600 font-bold block mt-1">● Disponível</span>
                          )}
                        </div>
                      </div>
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

              <Link href="/admin/operacao">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-3 rounded-xl text-xs font-bold border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-1.5"
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Voltar ao Salão ao Vivo</span>
                </Button>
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
            {/* CONTEÚDO DOS RELATÓRIOS (Desfocado apenas se for plano Free) */}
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
                            : "text-muted-foreground hover:text-purple-600 dark:hover:text-purple-300"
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
                        const totalFaturado = sessoesHistorico.reduce((acc, s) => acc + (Number(s.subtotalTotal) || 0), 0);
                        const totalSessoes = sessoesHistorico.length;
                        const ticketMedio = totalSessoes > 0 ? totalFaturado / totalSessoes : 0;
                        const totalClientes = sessoesHistorico.reduce((acc, s) => acc + (Number(s.quantidadePagantes) || 1), 0);

                        return (
                          <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              {/* 1. Faturamento Total Histórico */}
                              <div className="bg-white border-2 border-neutral-200/90 p-5 rounded-2xl space-y-2 shadow-sm hover:shadow-md transition-all">
                                <div className="flex justify-between items-start">
                                  <span className="text-xs font-black text-neutral-600 uppercase tracking-wider">Faturamento Concluído</span>
                                  <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-black">Real</Badge>
                                </div>
                                <div className="text-3xl font-black text-neutral-950">
                                  {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(totalFaturado)}
                                </div>
                                <p className="text-[11px] text-neutral-500 font-medium">{totalSessoes} comandas encerradas no total</p>
                              </div>

                              {/* 2. Ticket Médio Real */}
                              <div className="bg-white border-2 border-neutral-200/90 p-5 rounded-2xl space-y-2 shadow-sm hover:shadow-md transition-all">
                                <div className="flex justify-between items-start">
                                  <span className="text-xs font-black text-neutral-600 uppercase tracking-wider">Ticket Médio por Mesa</span>
                                  <Badge className="bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-black">Média</Badge>
                                </div>
                                <div className="text-3xl font-black text-rose-600">
                                  {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(ticketMedio)}
                                </div>
                                <p className="text-[11px] text-neutral-500 font-medium">{totalClientes} pagantes registrados</p>
                              </div>

                              {/* 3. Giro das Mesas */}
                              <div className="bg-white border-2 border-neutral-200/90 p-5 rounded-2xl space-y-2 shadow-sm hover:shadow-md transition-all">
                                <div className="flex justify-between items-start">
                                  <span className="text-xs font-black text-neutral-600 uppercase tracking-wider">Atendimentos Concluídos</span>
                                  <Badge className="bg-blue-100 text-blue-800 border border-blue-300 text-[10px] font-black">Salão</Badge>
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
                        // Agrupa faturamento e frequência por mesa
                        const mapaMesas = new Map<number, { faturamento: number; vezesOcupada: number }>();
                        for (let i = 1; i <= maxMesas; i++) {
                          mapaMesas.set(i, { faturamento: 0, vezesOcupada: 0 });
                        }

                        sessoesHistorico.forEach((s) => {
                          const num = Number(s.mesa);
                          if (num && mapaMesas.has(num)) {
                            const atual = mapaMesas.get(num)!;
                            atual.faturamento += Number(s.subtotalTotal) || 0;
                            atual.vezesOcupada += 1;
                          }
                        });

                        const arrayMesas = Array.from(mapaMesas.entries()).map(([numero, dados]) => ({
                          numero,
                          faturamento: dados.faturamento,
                          vezesOcupada: dados.vezesOcupada,
                        }));

                        const maxFaturamento = Math.max(...arrayMesas.map((m) => m.faturamento), 1);
                        const maisOcupada = [...arrayMesas].sort((a, b) => b.vezesOcupada - a.vezesOcupada)[0];
                        const menosOcupada = [...arrayMesas].sort((a, b) => a.vezesOcupada - b.vezesOcupada)[0];

                        return (
                          <div className="space-y-4">
                            {/* Diagnóstico dos Extremos */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="p-4 bg-emerald-50 border-2 border-emerald-200/90 rounded-2xl space-y-1 shadow-xs">
                                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                                  🔥 Ponto Quente (Mais Procurada)
                                </span>
                                <div className="text-base font-black text-neutral-950">
                                  Mesa {maisOcupada?.numero || 1} • {maisOcupada?.vezesOcupada || 0} rotações
                                </div>
                                <p className="text-[11px] text-neutral-600 leading-relaxed">
                                  Esta mesa atrai o maior fluxo de clientes do salão, faturando {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(maisOcupada?.faturamento || 0)}.
                                </p>
                              </div>

                              <div className="p-4 bg-purple-50 border-2 border-purple-200/90 rounded-2xl space-y-1 shadow-xs">
                                <span className="text-[10px] font-black uppercase tracking-wider text-purple-800 flex items-center gap-1">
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
                                        ? "bg-rose-600 text-white border-2 border-rose-600 shadow-md shadow-rose-600/30"
                                        : proporcao > 0.3
                                          ? "bg-amber-100 text-amber-950 border-2 border-amber-300 font-bold"
                                          : "bg-neutral-100 text-neutral-800 border-2 border-neutral-200";

                                  return (
                                    <div
                                      key={m.numero}
                                      className={`p-3 rounded-xl border-2 text-center transition-all ${corCalor}`}
                                    >
                                      <div className="text-xs font-black">Mesa {m.numero}</div>
                                      <div className="text-[10px] font-mono mt-0.5 opacity-90">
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

                  {/* Só mostra o cadeado e o overlay se for plano 'free' (ou undefined) */}
                  {isFree && (() => {
                    const faturadoAcumulado = metricasConsolidadas?.totalFaturado || sessoesHistorico.reduce((acc, s) => acc + (Number(s.subtotalTotal) || 0), 0);
                    const clientesAcumulados = metricasConsolidadas?.totalClientes || sessoesHistorico.reduce((acc, s) => acc + (Number(s.quantidadePagantes) || 1), 0);
                    const sessoesAcumuladas = metricasConsolidadas?.totalSessoes || sessoesHistorico.length;

                    return (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-card/90 backdrop-blur-md z-20 animate-in fade-in">
                        <div className="w-16 h-16 rounded-3xl bg-rose-500/10 border-2 border-rose-500/20 text-rose-600 flex items-center justify-center mb-4 shadow-lg shadow-rose-600/10 animate-pulse">
                          <Lock className="w-8 h-8" />
                        </div>

                        <Badge className="bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[10px] font-black uppercase tracking-widest px-3 py-1 mb-3 shadow-xs">
                          Módulo Exclusivo MAYaMenu PRO
                        </Badge>

                        <h2 className="text-2xl sm:text-3xl font-black text-foreground max-w-xl tracking-tight leading-tight">
                          Descubra onde o seu restaurante <span className="text-rose-600">ganha e perde dinheiro</span>.
                        </h2>

                        {/* TEASER PERSUASIVO COM NÚMEROS REAIS ACUMULADOS */}
                        {sessoesAcumuladas > 0 ? (
                          <div className="my-4 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 max-w-lg w-full text-left space-y-2">
                            <span className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              Métricas capturadas na sua operação este mês:
                            </span>
                            <div className="grid grid-cols-2 gap-3 pt-1">
                              <div>
                                <span className="text-[10px] text-muted-foreground uppercase font-bold block">Faturamento Rastreado</span>
                                <span className="text-base font-black text-foreground">
                                  {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(faturadoAcumulado)}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-muted-foreground uppercase font-bold block">Pessoas Atendidas</span>
                                <span className="text-base font-black text-foreground">{clientesAcumulados} clientes</span>
                              </div>
                            </div>
                            <p className="text-[11px] text-muted-foreground pt-1 border-t border-amber-500/20">
                              🔒 No plano Free, este histórico expira a cada 30 dias. Migre para o PRO para ter histórico vitalício, Curva ABC de pratos e mapa de calor do salão!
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
                            className="h-11 px-6 bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider rounded-2xl shadow-lg shadow-rose-600/25 flex items-center gap-2 transform active:scale-95 transition-all"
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
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rose-500 via-rose-600 to-amber-500 mx-auto flex items-center justify-center mb-2.5 shadow-lg shadow-rose-600/20">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 text-[10px] font-black uppercase tracking-wider mx-auto mb-1 border border-rose-200 dark:border-rose-800">
              ⚡ Ativação Instantânea via Mercado Pago
            </div>
            <DialogTitle className="text-2xl font-black text-foreground tracking-tight">
              Evolua para o MAYaMenu PRO
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              Desbloqueie todo o potencial do seu salão com mais mesas, cardápio estendido, KDS Cozinha e garçom digital ilimitados.
            </DialogDescription>
          </DialogHeader>

          {/* MENSAGEM DE AVISO / RETORNO SE HOUVER */}
          {avisoCheckout && (
            <div
              className={`p-3 rounded-2xl text-xs font-semibold border flex items-start gap-2.5 ${avisoCheckout.tipo === "sucesso"
                ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 text-emerald-800 dark:text-emerald-300"
                : avisoCheckout.tipo === "info"
                  ? "bg-blue-50 dark:bg-blue-950/30 border-blue-200 text-blue-800 dark:text-blue-300"
                  : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 text-rose-800 dark:text-rose-300"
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

          {/* DESTAQUE PIX INSTANTÂNEO */}
          <div className="p-3 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-emerald-500/5 border border-emerald-500/30 flex items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-xs shadow-md shadow-emerald-600/20 shrink-0">
                PIX
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-foreground">Pagamento Instantâneo via PIX</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                    ⚡ Libera na Hora
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                  Gere o QR Code ou Copia & Cola e tenha seu plano PRO liberado em segundos na tela.
                </p>
              </div>
            </div>
            <div className="hidden sm:flex flex-col items-end shrink-0">
              <span className="text-[11px] font-extrabold text-emerald-600 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> 100% Automático
              </span>
              <span className="text-[10px] text-muted-foreground">Sem espera bancária</span>
            </div>
          </div>

          {/* SELEÇÃO DO PLANO: MENSAL VS SEMESTRAL */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-2">
            {/* PLANO MENSAL */}
            <div
              onClick={() => setPlanoCheckoutSelecionado("pro_mensal")}
              className={`relative cursor-pointer rounded-2xl p-4 border-2 transition-all flex flex-col justify-between ${planoCheckoutSelecionado === "pro_mensal"
                ? "border-rose-600 bg-rose-50/40 dark:bg-rose-950/20 shadow-md ring-2 ring-rose-600/20"
                : "border-border bg-card hover:border-slate-300 dark:hover:border-slate-700"
                }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-foreground">Mensal Flexível</span>
                  <input
                    type="radio"
                    name="plano"
                    checked={planoCheckoutSelecionado === "pro_mensal"}
                    onChange={() => setPlanoCheckoutSelecionado("pro_mensal")}
                    className="accent-rose-600"
                  />
                </div>
                <div className="flex items-baseline gap-1 my-1">
                  <span className="text-2xl font-black text-rose-600 tracking-tight">R$ 49,90</span>
                  <span className="text-[11px] text-muted-foreground">/mês</span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  Pagamento pré-pago de 1 mês, sem renovação automática.
                </p>
              </div>
              <div className="mt-3 pt-2 border-t border-border/60 text-[10px] font-semibold text-muted-foreground">
                Ideal para testar o ritmo
              </div>
            </div>

            {/* PLANO SEMESTRAL */}
            <div
              onClick={() => setPlanoCheckoutSelecionado("pro_semestral")}
              className={`relative cursor-pointer rounded-2xl p-4 border-2 transition-all flex flex-col justify-between ${planoCheckoutSelecionado === "pro_semestral"
                ? "border-rose-600 bg-rose-50/40 dark:bg-rose-950/20 shadow-md ring-2 ring-rose-600/20"
                : "border-border bg-card hover:border-slate-300 dark:hover:border-slate-700"
                }`}
            >
              <div className="absolute -top-2.5 right-3 bg-neutral-950 border border-amber-500/50 text-amber-300 text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1">
                <span>🖤 BLACK FREEDAY • 17% OFF</span>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-foreground">Semestral (6 meses)</span>
                  <input
                    type="radio"
                    name="plano"
                    checked={planoCheckoutSelecionado === "pro_semestral"}
                    onChange={() => setPlanoCheckoutSelecionado("pro_semestral")}
                    className="accent-rose-600"
                  />
                </div>
                <div className="flex items-baseline gap-1 my-1">
                  <span className="text-2xl font-black text-rose-600 tracking-tight">R$ 249,00</span>
                  <span className="text-[11px] text-muted-foreground">/6 meses</span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  Apenas <strong>R$ 41,50/mês</strong>. Até 12x no cartão de crédito ou Pix.
                </p>
              </div>
              <div className="mt-3 pt-2 border-t border-border/60 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                ⭐ Mais vantajoso
              </div>
            </div>
          </div>

          {/* BENEFÍCIOS INCLUSOS */}
          <div className="space-y-2 py-3 border-y border-border my-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground block">
              Tudo o que está incluso no seu plano:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 stroke-[3] shrink-0" />
                <span><strong>Até 30 Mesas</strong> no Salão</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 stroke-[3] shrink-0" />
                <span><strong>Até 60 Itens</strong> no Menu</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 stroke-[3] shrink-0" />
                <span>KDS Cozinha em Tempo Real</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 stroke-[3] shrink-0" />
                <span>App do Garçom com Chamados</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 stroke-[3] shrink-0" />
                <span>Relatórios de Giro & Vendas</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 stroke-[3] shrink-0" />
                <span>Suporte Prioritário</span>
              </div>
            </div>
          </div>

          {/* BANDEIRAS HONESTAS DE SEGURANÇA E CONFIANÇA */}
          <div className="space-y-2 my-2 bg-slate-50 dark:bg-slate-900/50 p-3 rounded-2xl border border-border">
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-muted-foreground mb-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Ambiente de Pagamento Certificado & Seguro</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-card border border-border">
                <div className="w-6 h-6 rounded-md bg-[#009EE3] text-white flex items-center justify-center font-black text-[9px] shrink-0 shadow-2xs">
                  MP
                </div>
                <div>
                  <span className="font-bold text-foreground block leading-tight">Mercado Pago</span>
                  <span className="text-[10px] text-muted-foreground">Checkout Oficial</span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-card border border-border">
                <div className="w-6 h-6 rounded-md bg-emerald-600 text-white flex items-center justify-center font-black text-[9px] shrink-0 shadow-2xs">
                  SSL
                </div>
                <div>
                  <span className="font-bold text-foreground block leading-tight">Site Seguro</span>
                  <span className="text-[10px] text-muted-foreground">Criptografia 256-Bit</span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-card border border-border">
                <div className="w-6 h-6 rounded-md bg-rose-600 text-white flex items-center justify-center font-black text-[9px] shrink-0 shadow-2xs">
                  ⚡
                </div>
                <div>
                  <span className="font-bold text-foreground block leading-tight">Pix ou Cartão</span>
                  <span className="text-[10px] text-muted-foreground">Até 12x no Crédito</span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-card border border-border">
                <div className="w-6 h-6 rounded-md bg-blue-600 text-white flex items-center justify-center font-black text-[9px] shrink-0 shadow-2xs">
                  LGPD
                </div>
                <div>
                  <span className="font-bold text-foreground block leading-tight">Privacidade</span>
                  <span className="text-[10px] text-muted-foreground">Dados Protegidos</span>
                </div>
              </div>
            </div>

            {/* AVISO SOBRE CONDIÇÕES INSTITUCIONAIS */}
            <div className="mt-2 pt-2 border-t border-border flex items-start gap-2 text-[10px] text-muted-foreground">
              <div className="w-4 h-4 rounded bg-muted text-muted-foreground flex items-center justify-center font-black text-[8px] shrink-0 mt-0.5">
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
              className="w-full h-12 bg-rose-600 hover:bg-rose-500 text-white font-black rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-600/25 active:scale-98 transition-all cursor-pointer"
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
                    {planoCheckoutSelecionado === "pro_mensal" ? "R$ 49,90" : "R$ 249,00"}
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
        taxaServicoPercentual={restaurante?.configuracoes?.taxaServico}
        permitirPagamentoAntecipado={Boolean((restaurante?.configuracoes as any)?.permitirPagamentoAntecipado)}
        modoSomenteLeitura={false}
        onMarcarPago={handleMarcarComoPago}
        onLiberarMesa={handleLiberarMesa}
        onAtenderGarcom={handleAtenderGarcom}
        onLancarItem={handleLancarItemManual}
      />

      {/* MODAL DE ADICIONAR / EDITAR PRATO DO CARDÁPIO */}
      <Dialog open={modalPratoAberto} onOpenChange={(open) => !open && setModalPratoAberto(false)}>
        <DialogContent className="max-w-xl bg-card border-border text-card-foreground rounded-3xl p-0 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 shrink-0 border-b border-border">
            <DialogTitle className="text-lg font-black text-foreground flex items-center gap-2">
              <UtensilsCrossed className="w-5 h-5 text-primary" />
              <span>{itemEmEdicao?.nome ? "Editar Prato" : "Novo Prato no Cardápio"}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Preencha os detalhes do prato. As alterações são sincronizadas em tempo real com todos os clientes.
            </DialogDescription>
          </DialogHeader>

          {itemEmEdicao && (
            <form onSubmit={handleSalvarPrato} className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Nome do Prato *
                  </label>
                  <Input
                    required
                    placeholder="Ex: Smash Burger Duplo"
                    value={itemEmEdicao.nome || ""}
                    onChange={(e) => setItemEmEdicao({ ...itemEmEdicao, nome: e.target.value })}
                    className="bg-background border-input text-foreground placeholder:text-muted-foreground rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* 1. Categoria (Digitação livre + Sugestões) */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Categoria *
                    </label>
                    <Input
                      list="lista-categorias"
                      placeholder="Ex: Combos Promocionais"
                      value={itemEmEdicao.categoria || ""}
                      onChange={(e) => setItemEmEdicao({ ...itemEmEdicao, categoria: e.target.value })}
                      className="bg-background border-input text-foreground placeholder:text-muted-foreground rounded-xl text-sm h-9 w-full"
                    />
                    <datalist id="lista-categorias">
                      <option value="Hambúrgueres" />
                      <option value="Pizzas" />
                      <option value="Bebidas" />
                      <option value="Sobremesas" />
                      <option value="Entradas" />
                    </datalist>
                  </div>

                  {/* 2. Preço Base (Aceita qualquer valor com centavos) */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Preço Base (R$) *
                    </label>
                    <Input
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
                      className="bg-background border-input text-foreground placeholder:text-muted-foreground rounded-xl font-mono text-sm h-9"
                    />
                  </div>

                  {/* 3. Tempo de Preparo Estimado (Mantido do Agrupamento Ágil) */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-500" />
                      Preparo (min)
                    </label>
                    <Input
                      type="number"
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
                      className="bg-background border-input text-foreground placeholder:text-muted-foreground rounded-xl font-mono text-sm h-9"
                    />
                  </div>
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

                {/* CONSTRUTOR DE MODIFICADORES (COMPLEMENTOS E VARIAÇÕES) */}
                <div className="pt-2 border-t border-border mt-4 mb-4">
                  <ModificadorBuilder
                    grupos={itemEmEdicao.grupoModificadores || []}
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
                    <span className="text-[10px] text-muted-foreground font-normal">Máx 5MB (JPG, PNG, WebP)</span>
                  </label>

                  {/* PREVIEW DA IMAGEM SE HOUVER */}
                  {previewFoto ? (
                    <div className="relative w-full h-44 rounded-2xl overflow-hidden bg-muted border border-border group">
                      <Image
                        src={previewFoto}
                        alt="Prévia do prato"
                        fill
                        className="object-cover"
                      />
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
                          Remover
                        </Button>
                      </div>
                    </div>
                  ) : (
                    /* DROPZONE / SELETOR DE ARQUIVO */
                    <label className="flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-border hover:border-primary rounded-2xl cursor-pointer bg-muted/20 hover:bg-muted/40 transition-all p-3 text-center">
                      <div className="flex flex-col items-center justify-center">
                        <div className="p-2 bg-primary/10 rounded-xl text-primary mb-1.5">
                          <Upload className="w-4 h-4" />
                        </div>
                        <p className="text-xs font-bold text-foreground">
                          Clique para enviar ou tirar foto real do prato
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Otimizada automaticamente até 800×800 px (WebP/JPEG leve) no Firebase Storage
                        </p>
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFotoSelecionada}
                        className="hidden"
                      />
                    </label>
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
                            <Image src={foto.thumbnail} alt={foto.titulo} fill className="object-cover" />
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
        <DialogContent className="bg-card border-border text-card-foreground max-w-lg w-[95vw] rounded-2xl p-6 max-h-[90vh] overflow-y-auto shadow-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-2 rounded-xl bg-primary/10 text-primary">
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

          <div className="space-y-6 pt-2">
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
                  <span className="text-[10px] text-muted-foreground block mt-1 leading-snug">
                    O pedido vai direto para a cozinha. O garçom atende chamados e fecha contas.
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
                  <span className="text-[10px] text-muted-foreground block mt-1 leading-snug">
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
                  <span className="text-[10px] text-muted-foreground block mt-1 leading-snug">
                    O cliente pede na mesa e retira diretamente no balcão/caixa.
                  </span>
                </button>
              </div>
            </div>

            {/* MODO DE OPERAÇÃO DO KDS (COZINHA) */}
            <div className="space-y-4 pt-4 border-t border-border">
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-500" />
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
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Pedidos entram na fila por ordem de chegada (First-In, First-Out). Ideal para dias de movimento tranquilo ou cozinhas lineares.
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
                  <div className="absolute top-3 right-3 bg-muted px-2 py-0.5 rounded text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    Pro
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className={`p-1.5 rounded-lg ${modoFilaKds === "agrupamento"
                        ? "bg-emerald-600 text-white"
                        : "bg-muted text-muted-foreground"
                        }`}
                    >
                      <Layers className="w-4 h-4" />
                    </div>
                    <span
                      className={`text-sm font-bold ${modoFilaKds === "agrupamento" ? "text-emerald-600 dark:text-emerald-400" : "text-foreground"
                        }`}
                    >
                      Agrupamento Ágil
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Consolida tickets da mesma mesa e prioriza pratos com base no tempo de preparo. Essencial para não travar o salão nos horários de pico.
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
                  <p className="text-[11px] text-muted-foreground">
                    Libera o botão Cobrar mesmo com itens ainda não entregues na mesa.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={permitirPagamentoAntecipado}
                  onClick={() => setPermitirPagamentoAntecipado((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${permitirPagamentoAntecipado ? "bg-emerald-600" : "bg-muted"
                    }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${permitirPagamentoAntecipado ? "translate-x-5" : "translate-x-0"
                      }`}
                  />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <Input
                  type="number"
                  min="0"
                  max="30"
                  step="1"
                  value={taxaServicoConfig}
                  onChange={(e) => setTaxaServicoConfig(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="bg-background border-input text-foreground font-mono text-xs h-10 w-28"
                />
                <div className="flex items-center gap-1.5">
                  {[0, 10, 12, 13, 15].map((sugestao) => (
                    <button
                      key={sugestao}
                      type="button"
                      onClick={() => setTaxaServicoConfig(sugestao)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${taxaServicoConfig === sugestao
                        ? "bg-primary text-primary-foreground shadow-xs"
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
              <label className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-primary" />
                Localização do Estabelecimento
              </label>
              <p className="text-xs text-muted-foreground">
                Informe estado (UF) e município padronizados do estabelecimento.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-foreground block mb-1">
                    UF
                  </label>
                  <select
                    value={ufRestaurante}
                    onChange={(e) => setUfRestaurante(e.target.value)}
                    className="w-full h-10 px-3 bg-background border border-input rounded-xl text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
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
                  <label className="text-[11px] font-bold text-foreground block mb-1">
                    Município
                  </label>
                  <Input
                    type="text"
                    maxLength={80}
                    placeholder="Ex: São Paulo"
                    value={municipioRestaurante}
                    onChange={(e) => setMunicipioRestaurante(e.target.value)}
                    className="bg-background border-input text-foreground text-xs h-10"
                  />
                </div>
              </div>
            </div>

            {/* CONFIGURAÇÃO DE PIX DO ESTABELECIMENTO (BACEN) */}
            <div className="space-y-3 p-4 rounded-xl bg-muted/30 border border-border">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                  Recebimento Instantâneo via Pix
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-muted-foreground">
                    {pixAtivo ? "Ativado" : "Desativado"}
                  </span>
                  <input
                    type="checkbox"
                    checked={pixAtivo}
                    onChange={(e) => setPixAtivo(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 accent-emerald-600 cursor-pointer"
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
                      <label className="text-[11px] font-bold text-foreground block mb-1">
                        Tipo de Chave Pix
                      </label>
                      <select
                        value={pixTipoChave}
                        onChange={(e) => setPixTipoChave(e.target.value as TipoChavePix)}
                        className="w-full h-10 px-3 bg-background border border-input rounded-xl text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      >
                        <option value="cpf">CPF</option>
                        <option value="cnpj">CNPJ</option>
                        <option value="telefone">Celular / WhatsApp</option>
                        <option value="email">E-mail</option>
                        <option value="aleatoria">Chave Aleatória (EVP)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-foreground block mb-1">
                        Chave Pix
                      </label>
                      <Input
                        type="text"
                        placeholder="Ex: 12345678909 ou chave@pix.com"
                        value={pixChave}
                        onChange={(e) => setPixChave(e.target.value)}
                        className="bg-background border-input text-foreground text-xs h-10"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-foreground block mb-1">
                        Nome do Beneficiário / Titular
                      </label>
                      <Input
                        type="text"
                        maxLength={25}
                        placeholder="Ex: Bar do Marcus"
                        value={pixBeneficiario}
                        onChange={(e) => setPixBeneficiario(e.target.value)}
                        className="bg-background border-input text-foreground text-xs h-10"
                      />
                      <span className="text-[10px] text-muted-foreground">Máximo 25 caracteres (padrão BACEN)</span>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-foreground block mb-1">
                        Cidade do Estabelecimento
                      </label>
                      <Input
                        type="text"
                        maxLength={15}
                        placeholder="Ex: Sao Paulo"
                        value={pixCidade}
                        onChange={(e) => setPixCidade(e.target.value)}
                        className="bg-background border-input text-foreground text-xs h-10"
                      />
                      <span className="text-[10px] text-muted-foreground">Máximo 15 caracteres (padrão BACEN)</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* PATROCÍNIO OFICIAL DE MARCAS & ATIVAÇÃO DE VOUCHER B2B (+6 MESES PRO) */}
            <div className="space-y-3 p-4 rounded-xl bg-rose-50/40 border border-rose-200/80">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black uppercase tracking-wider text-rose-950 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-rose-600" />
                  Patrocínio de Marcas & Voucher Corporativo B2B
                </label>
                {restaurante?.patrocinio?.ativo && (
                  <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px] font-bold uppercase">
                    PRO Patrocinado Ativo
                  </Badge>
                )}
              </div>

              {restaurante?.patrocinio?.ativo ? (
                <div className="space-y-3">
                  <div className="p-3 bg-white rounded-xl border border-rose-100 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-neutral-900">
                        {restaurante.patrocinio.patrocinadorNome}
                      </span>
                      {restaurante.patrocinio.dataExpiracao && (
                        <span className="text-[11px] text-muted-foreground font-mono">
                          Validade: {new Date(restaurante.patrocinio.dataExpiracao).toLocaleDateString("pt-BR")}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      Sua conta conta com todos os recursos da <strong>Linha PRO</strong> subsidiados por marcas parceiras.
                    </p>
                  </div>

                  {/* Campo para Inserir Patrocinador Complementar (+6 meses adicionais) */}
                  <div className="pt-2 border-t border-rose-100 space-y-2">
                    <label className="text-[11px] font-bold text-neutral-800 block">
                      Adicionar Novo Patrocinador Não Concorrente (+6 Meses Grátis):
                    </label>
                    <div className="flex gap-2">
                      <Input
                        type="text"
                        placeholder="Ex: NOVOVOUCHER2026"
                        value={voucherPatrocinioInput}
                        onChange={(e) => setVoucherPatrocinioInput(e.target.value.toUpperCase())}
                        className="bg-white border-rose-200 text-neutral-900 font-mono text-xs h-9 uppercase"
                      />
                      <Button
                        type="button"
                        onClick={handleAtivarPatrocinio}
                        disabled={ativandoPatrocinio}
                        className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs h-9 px-4 rounded-xl shrink-0"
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
                  <div className="flex gap-2">
                    <Input
                      type="text"
                      placeholder="Ex: BIGULA2026 ou VOUCHER"
                      value={voucherPatrocinioInput}
                      onChange={(e) => setVoucherPatrocinioInput(e.target.value.toUpperCase())}
                      className="bg-white border-rose-200 text-neutral-900 font-mono text-xs h-10 uppercase"
                    />
                    <Button
                      type="button"
                      onClick={handleAtivarPatrocinio}
                      disabled={ativandoPatrocinio}
                      className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs h-10 px-5 rounded-xl shrink-0 shadow-sm"
                    >
                      {ativandoPatrocinio ? "Ativando..." : "Ativar Patrocínio (+6m PRO)"}
                    </Button>
                  </div>
                </div>
              )}

              {erroPatrocinio && (
                <div className="p-2.5 rounded-lg bg-rose-100 border border-rose-300 text-rose-800 text-xs font-medium">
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
            <div className="pt-3 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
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
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium">
                {erroConfig}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setErroConfig(null);
                  setModalConfigAberto(false);
                }}
                className="text-muted-foreground hover:text-foreground rounded-xl text-xs"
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
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-xs h-10 px-5 shadow-xs flex items-center gap-1.5"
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
    </div>
  );
}
