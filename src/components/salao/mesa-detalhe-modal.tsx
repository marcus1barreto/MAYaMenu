"use client";

import { useState, useEffect, useMemo } from "react";
import { moduloAtivo } from "@/lib/modules";
import type { MesaOperacional, ComandaGarcom, ItemComandaGarcom } from "@/components/garcom/garcom-view";
import type {
  ConfigSelfService,
  EspecializacaoId,
  GrupoModificador,
  MenuItem,
  ModificadorSelecionadoPedido,
  OpcaoComposicaoGlobal,
  PedidoComRef,
} from "@/types";
import type {
  CorrecaoConferenciaSelfService,
  DestinoConferenciaSelfService,
} from "@/components/salao/self-service-conferencia-modal";
import { normalizarEspecializacao } from "@/lib/especializacoes";
import {
  calcularComposicaoCliente,
  coletarChavesSelecionadas,
  construirMapaOpcoesGlobais,
  contarTotalGrupo,
  obterLimitesEfetivosGrupo,
  resolverOpcaoComBiblioteca,
  resolverTamanhoSelecionado,
  type SelecoesComposicao,
  verificarBloqueioOpcao,
} from "@/lib/composicao-engine";
import { CARDAPIO_DEMO } from "@/lib/mock-data";
import {
  escutarPedidosMesa,
  atualizarStatusPedido,
  definirTaxaServicoMesa,
  liberarMesaFirestore,
  cancelarPedidoFirestore,
} from "@/lib/restaurante-service";
import { calcularTotais } from "@/lib/calculo-conta";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Users,
  DollarSign,
  Plus,
  Minus,
  QrCode,
  ExternalLink,
  Clock,
  FileText,
  CheckCircle2,
  Coffee,
  CreditCard,
  Bell,
  Loader2,
  Check,
  WifiOff,
  UserCheck,
  ArrowRightLeft,
  Scale,
  Pencil,
  Ban,
} from "lucide-react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import type { PedidoFilaOffline } from "@/lib/offline-queue";
import { BotaoImprimirCaixa } from "@/components/caixa/botao-imprimir-caixa";
import { functions } from "@/lib/firebase";
import { httpsCallable } from "firebase/functions";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import { traduzirErroUsuario } from "@/lib/formatadores";

interface MesaDetalheModalProps {
  mesa: MesaOperacional | null;
  isOpen: boolean;
  onClose: () => void;
  slug: string;
  restauranteId?: string;
  nomeRestaurante?: string;
  cardapio?: MenuItem[];
  especializacao?: EspecializacaoId;
  opcoesGlobais?: OpcaoComposicaoGlobal[];
  configSelfService?: ConfigSelfService;
  onAbrirConferenciaSelfService?: (opts: {
    destino: DestinoConferenciaSelfService;
    correcao?: CorrecaoConferenciaSelfService;
  }) => void;
  modoSomenteLeitura?: boolean; // Se true, esconde ações operacionais
  pedidosOffline?: PedidoFilaOffline[];
  onMarcarPago: (mesaNumero: number, clienteId: string) => Promise<boolean>;
  onLiberarMesa: (mesaNumero: number) => Promise<boolean>;
  onAtenderGarcom?: (mesaNumero: number, clienteId: string) => void;
  onLancarItem: (
    mesaNumero: number,
    clienteNome: string,
    item: MenuItem,
    quantidade: number,
    observacao?: string,
    composicao?: {
      modificadores: ModificadorSelecionadoPedido[];
      precoUnitarioFinal: number;
    }
  ) => void;
  onSalvarObservacao?: (mesaNumero: number, observacao: string) => void;
  observacaoInicial?: string;
  taxaServicoPercentual?: number;
  permitirPagamentoAntecipado?: boolean;
  garcomLogado?: { uid?: string; nome?: string; fotoUrl?: string };
  garconsDisponiveis?: Array<{ uid: string; nome: string; fotoUrl?: string }>;
  onAssumirMesa?: (mesaNumero: number) => void;
  onTransferirMesa?: (mesaNumero: number, novoGarcom: { uid: string; nome: string; fotoUrl?: string }) => void;
}

export function MesaDetalheModal({
  mesa,
  isOpen,
  onClose,
  slug,
  restauranteId,
  nomeRestaurante,
  cardapio,
  especializacao = "padrao",
  opcoesGlobais,
  configSelfService,
  onAbrirConferenciaSelfService,
  modoSomenteLeitura = false,
  pedidosOffline,
  onMarcarPago,
  onLiberarMesa,
  onAtenderGarcom,
  onLancarItem,
  onSalvarObservacao,
  observacaoInicial = "",
  taxaServicoPercentual,
  permitirPagamentoAntecipado = false,
  garcomLogado,
  garconsDisponiveis,
  onAssumirMesa,
  onTransferirMesa,
}: MesaDetalheModalProps) {
  // ✅ 1. TODOS OS HOOKS NO TOPO ABSOLUTO (Regra dos Hooks do React - Sem early return antes)
  const [abaInterna, setAbaInterna] = useState<"comandas" | "lancar" | "qrcode">("comandas");
  const [observacao, setObservacao] = useState(observacaoInicial);
  const [taxaServicoAtiva, setTaxaServicoAtiva] = useState(true);
  const [encerrando, setEncerrando] = useState(false);
  const [forcarEncerramentoAberto, setForcarEncerramentoAberto] = useState(false);
  const [motivoForcar, setMotivoForcar] = useState("");
  const [obsForcar, setObsForcar] = useState("");
  const [atualizandoEntregaId, setAtualizandoEntregaId] = useState<string | null>(null);
  const [modalTransferirAberto, setModalTransferirAberto] = useState(false);
  const [garcomDestinoId, setGarcomDestinoId] = useState<string>("");
  const [salvandoAtribuicao, setSalvandoAtribuicao] = useState(false);
  const [qrCredencialMesa, setQrCredencialMesa] = useState<string | null>(null);
  const [qrJaConfigurada, setQrJaConfigurada] = useState(false);
  const [rotacionandoQr, setRotacionandoQr] = useState(false);
  const [cancelamentoAlvo, setCancelamentoAlvo] = useState<{
    clienteId: string;
    pedidoId: string;
    nomeItem: string;
  } | null>(null);
  const [motivoCancelamentoInput, setMotivoCancelamentoInput] = useState("");
  const [cancelandoPedido, setCancelandoPedido] = useState(false);

  const solicitarQrMesa = async (rotacionar: boolean) => {
    const restTarget = (restauranteId || slug || "").trim();
    if (!mesa?.numero || !restTarget) return;
    if (rotacionar) setRotacionandoQr(true);
    try {
      const fn = httpsCallable(functions, "garantirCredencialMesa");
      const resp = (await fn({ restauranteId: restTarget, mesa: mesa.numero, rotacionar })) as {
        data?: { qrCredencial?: string; jaConfigurada?: boolean };
      };
      const storageKey = `mayamenu_qr_emitida_${restTarget}_${mesa.numero}`;
      if (resp?.data?.qrCredencial) {
        setQrCredencialMesa(resp.data.qrCredencial);
        setQrJaConfigurada(false);
        try {
          sessionStorage.setItem(storageKey, resp.data.qrCredencial);
        } catch {
          // Ignora
        }
      } else if (resp?.data?.jaConfigurada) {
        setQrJaConfigurada(true);
      }
    } catch (err) {
      console.warn("Aviso ao obter credencial QR da mesa:", err);
    } finally {
      if (rotacionar) setRotacionandoQr(false);
    }
  };

  useEffect(() => {
    setObservacao(observacaoInicial || "");
  }, [mesa?.numero, observacaoInicial]);

  useEffect(() => {
    const restTarget = (restauranteId || slug || "").trim();
    if (!isOpen || !mesa?.numero || !restTarget) {
      setQrCredencialMesa(null);
      setQrJaConfigurada(false);
      return;
    }
    try {
      const cached = sessionStorage.getItem(`mayamenu_qr_emitida_${restTarget}_${mesa.numero}`);
      if (cached) {
        setQrCredencialMesa(cached);
        setQrJaConfigurada(false);
        return;
      }
    } catch {
      // Ignora
    }
    solicitarQrMesa(false);
  }, [isOpen, mesa?.numero, restauranteId, slug]);

  const handleMarcarEntregue = async (refPath?: string) => {
    if (!refPath) {
      notificarToast("Não foi possível localizar o identificador do pedido no sistema.", "erro");
      return;
    }
    setAtualizandoEntregaId(refPath);
    try {
      await atualizarStatusPedido(refPath, "entregue");
    } catch (err) {
      console.error("Erro ao marcar pedido como entregue:", err);
      notificarToast("Falha ao atualizar o status do pedido no sistema. Tente novamente.", "erro");
    } finally {
      setAtualizandoEntregaId(null);
    }
  };

  const handleAlternarTaxa = () => {
    const nova = !taxaServicoAtiva;
    setTaxaServicoAtiva(nova);
    const idRest = restauranteId || slug;
    if (idRest && mesa) {
      definirTaxaServicoMesa(idRest, mesa.numero, mesa.comandas.map((c) => c.id), nova);
    }
  };

  // Estados para lançamento manual
  const [clienteDestino, setClienteDestino] = useState("");
  const [itemSelecionado, setItemSelecionado] = useState<MenuItem | null>(null);
  const [selecoesComposicao, setSelecoesComposicao] = useState<SelecoesComposicao>({});
  const [quantidade, setQuantidade] = useState(1);
  const [obsItem, setObsItem] = useState("");

  const ehAcaiteria = normalizarEspecializacao(especializacao) === "acaiteria";
  const mapaGlobais = useMemo(
    () => (opcoesGlobais ? construirMapaOpcoesGlobais(opcoesGlobais) : undefined),
    [opcoesGlobais]
  );
  const gruposItemSelecionado = useMemo(() => {
    if (!itemSelecionado?.grupoModificadores?.length) return [] as GrupoModificador[];
    return itemSelecionado.grupoModificadores
      .slice()
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  }, [itemSelecionado]);
  const tamanhoSel = useMemo(
    () => resolverTamanhoSelecionado(gruposItemSelecionado, selecoesComposicao),
    [gruposItemSelecionado, selecoesComposicao]
  );
  const chavesSelecionadas = useMemo(
    () => coletarChavesSelecionadas(gruposItemSelecionado, selecoesComposicao, mapaGlobais),
    [gruposItemSelecionado, selecoesComposicao, mapaGlobais]
  );
  const calculoComposicao = useMemo(() => {
    if (!itemSelecionado) return null;
    return calcularComposicaoCliente(
      itemSelecionado.precoBase,
      gruposItemSelecionado,
      selecoesComposicao,
      mapaGlobais
    );
  }, [itemSelecionado, gruposItemSelecionado, selecoesComposicao, mapaGlobais]);

  const handleSelecionarItemManual = (item: MenuItem) => {
    const iniciais: SelecoesComposicao = {};
    if (item.grupoModificadores) {
      item.grupoModificadores.forEach((grupo) => {
        const ativas = grupo.opcoes.filter(
          (o) => resolverOpcaoComBiblioteca(o, mapaGlobais).ativoEfetivo
        );
        if (grupo.obrigatorio && grupo.maximo === 1 && ativas.length === 1) {
          iniciais[grupo.nome] = { [ativas[0].nome]: 1 };
        } else {
          iniciais[grupo.nome] = {};
        }
      });
    }
    setItemSelecionado(item);
    setSelecoesComposicao(iniciais);
    setQuantidade(1);
    setObsItem("");
  };

  const handleToggleOpcaoManual = (grupo: GrupoModificador, nomeOp: string, isRadio: boolean) => {
    setSelecoesComposicao((prev) => {
      const atualGrupo = prev[grupo.nome] || {};
      const { maximo } = obterLimitesEfetivosGrupo(grupo, tamanhoSel);
      let next: SelecoesComposicao;

      if (isRadio) {
        const jaMarcada = (atualGrupo[nomeOp] || 0) > 0;
        const novoGrupo = jaMarcada && !grupo.obrigatorio ? {} : { [nomeOp]: 1 };
        next = { ...prev, [grupo.nome]: novoGrupo };
      } else {
        const qtdAtual = atualGrupo[nomeOp] || 0;
        const totalGrupo = contarTotalGrupo(atualGrupo);
        if (qtdAtual > 0) {
          const clone = { ...atualGrupo };
          delete clone[nomeOp];
          next = { ...prev, [grupo.nome]: clone };
        } else if (totalGrupo < maximo) {
          next = { ...prev, [grupo.nome]: { ...atualGrupo, [nomeOp]: 1 } };
        } else {
          return prev;
        }
      }

      if (grupo.papel === "tamanho") {
        const novoTam = resolverTamanhoSelecionado(gruposItemSelecionado, next);
        for (const g of gruposItemSelecionado) {
          if (g.papel === "tamanho") continue;
          const lim = obterLimitesEfetivosGrupo(g, novoTam);
          const m = { ...(next[g.nome] || {}) };
          let tot = contarTotalGrupo(m);
          if (tot > lim.maximo) {
            for (const ch of Object.keys(m).reverse()) {
              if (tot <= lim.maximo) break;
              const rem = Math.min(m[ch] || 0, tot - lim.maximo);
              const rest = (m[ch] || 0) - rem;
              if (rest <= 0) delete m[ch];
              else m[ch] = rest;
              tot -= rem;
            }
            next = { ...next, [g.nome]: m };
          }
        }
      }
      return next;
    });
  };

  const handleStepperOpcaoManual = (
    grupo: GrupoModificador,
    nomeOp: string,
    delta: number,
    maxOpcao?: number
  ) => {
    setSelecoesComposicao((prev) => {
      const atualGrupo = { ...(prev[grupo.nome] || {}) };
      const qtdAtual = atualGrupo[nomeOp] || 0;
      const proxima = Math.max(0, qtdAtual + delta);
      if (maxOpcao !== undefined && proxima > maxOpcao) return prev;
      const { maximo } = obterLimitesEfetivosGrupo(grupo, tamanhoSel);
      const totalGrupo = contarTotalGrupo(atualGrupo);
      if (delta > 0 && totalGrupo + delta > maximo) return prev;
      if (proxima === 0) delete atualGrupo[nomeOp];
      else atualGrupo[nomeOp] = proxima;
      return { ...prev, [grupo.nome]: atualGrupo };
    });
  };

  // Escuta os pedidos/pratos reais da mesa no Firestore quando o modal está aberto
  const [pedidosMesa, setPedidosMesa] = useState<PedidoComRef[]>([]);
  const comandasIdsKey = (mesa?.comandas || [])
    .map((c) => c.id)
    .filter(Boolean)
    .sort()
    .join(",");

  useEffect(() => {
    if (!isOpen || !mesa || (!restauranteId && !slug)) {
      setPedidosMesa([]);
      return;
    }

    const comandasIds = comandasIdsKey ? comandasIdsKey.split(",") : [];
    setPedidosMesa([]);
    const unsub = escutarPedidosMesa(
      restauranteId || slug!,
      mesa.numero,
      (lista) => {
        setPedidosMesa(lista);
      },
      slug,
      comandasIds
    );

    return () => {
      unsub();
      setPedidosMesa([]);
    };
  }, [isOpen, mesa?.numero, restauranteId, slug, comandasIdsKey]);

  // ✅ 2. EARLY RETURN SOMENTE DEPOIS DE TODOS OS HOOKS
  if (!isOpen || !mesa) return null;

  // 3. Cálculos e Lógica de Negócio
  // Mescla itens dos pedidos reais nas comandas correspondentes
  const comandasComItens = mesa.comandas.map((c) => {
    if (c.itens && c.itens.length > 0) return c; // Já possui itens lançados

    const pedidosDesteCliente = pedidosMesa.filter(
      (p) => p.clienteId === c.id
    );

    const todosItens: ItemComandaGarcom[] = [];
    let subtotalCalculado = 0;

    pedidosDesteCliente.forEach((p) => {
      // Ignora pedidos cancelados, estornados ou já pagos
      if (["cancelado", "estornado", "pago"].includes(String(p.status))) return;

      if (Array.isArray(p.itens)) {
        p.itens.forEach((it) => {
          const valorLinha = (it.precoFinal || 0) * (it.quantidade || 1);
          subtotalCalculado += valorLinha;
          todosItens.push({
            nome: it.nome,
            quantidade: it.quantidade || 1,
            precoFinal: it.precoFinal || 0,
            modificadores: it.modificadores || [],
            perfilOperacional: it.perfilOperacional,
            composicaoSnapshot: it.composicaoSnapshot,
            requerProducao: p.requerProducao,
            pedidoId: p.id,
            origem: p.origem,
            selfServiceSnapshot: p.selfServiceSnapshot,
            lancadoPorNome: p.lancadoPorNome,
            refPath: p.refPath,
            statusPedido: p.status,
          });
        });
      }
    });

    return {
      ...c,
      subtotal: c.status === "pago" ? 0 : (subtotalCalculado > 0 ? subtotalCalculado : c.subtotal),
      itens: todosItens,
    };
  });

  const canceladosPorComanda = new Map<string, PedidoComRef[]>();
  pedidosMesa.forEach((p) => {
    if (p.status === "cancelado" || p.status === "estornado") {
      const arr = canceladosPorComanda.get(p.clienteId) || [];
      arr.push(p);
      canceladosPorComanda.set(p.clienteId, arr);
    }
  });

  const handleConfirmarCancelamentoSelfService = async () => {
    if (!cancelamentoAlvo || !mesa) return;
    const idRest = restauranteId || slug;
    if (!idRest) return;
    const motivo = motivoCancelamentoInput.trim();
    if (motivo.length < 3) {
      notificarToast("Informe o motivo do cancelamento (mínimo 3 caracteres).", "aviso");
      return;
    }
    setCancelandoPedido(true);
    try {
      await cancelarPedidoFirestore(
        idRest,
        mesa.numero,
        cancelamentoAlvo.clienteId,
        cancelamentoAlvo.pedidoId,
        motivo
      );
      notificarToast("Lançamento cancelado e registrado na auditoria.", "sucesso");
      setCancelamentoAlvo(null);
      setMotivoCancelamentoInput("");
    } catch (err) {
      notificarToast(traduzirErroUsuario(err, "Não foi possível cancelar o lançamento."), "erro");
    } finally {
      setCancelandoPedido(false);
    }
  };

  // 1. Lê o percentual configurado (se não fornecido, assume 10% por padrão)
  const percentualGorjeta = typeof taxaServicoPercentual === "number" ? taxaServicoPercentual : 10;

  // 2. Cálculo central (ignora cancelados e arredonda em centavos)
  const totalMesa = comandasComItens.reduce((acc, c) => acc + c.subtotal, 0);
  const totaisMesa = calcularTotais(totalMesa, percentualGorjeta, taxaServicoAtiva);
  const taxaServico = totaisMesa.taxa;
  const totalComTaxa = totaisMesa.total;
  const totalPessoas = comandasComItens.length;
  const rateioIgualitario = totalPessoas > 0 ? totalComTaxa / totalPessoas : 0;

  const todasPagas =
    comandasComItens.length > 0 && comandasComItens.every((c) => c.status === "pago");

  const urlMesa = qrCredencialMesa
    ? `/r/${slug}?mesa=${mesa.numero}#qr=${encodeURIComponent(qrCredencialMesa)}`
    : `/r/${slug}?mesa=${mesa.numero}`;
  const urlCompleta = typeof window !== "undefined" ? `${window.location.origin}${urlMesa}` : urlMesa;

  const handleEncerrarComandaMesa = async (clienteId: string, nomeCliente?: string) => {
    const idRestauranteFinal = restauranteId || slug;
    if (!idRestauranteFinal || !mesa?.numero || !clienteId) return;

    const confirmou = await confirmarAcao({
      titulo: "Confirmar pagamento da comanda",
      descricao: `Confirmar o pagamento da comanda de ${nomeCliente || "Cliente"}?`,
      textoConfirmar: "Confirmar pagamento",
    });
    if (!confirmou) {
      return;
    }

    try {
      setEncerrando(true);
      const pagamentoConfirmado = await onMarcarPago(mesa.numero, clienteId);
      if (!pagamentoConfirmado) return;
      notificarToast("Pagamento confirmado! A mesa permanece ocupada até você clicar em 'Encerrar e Liberar Mesa'.", "sucesso");
    } catch (error) {
      console.error("Erro ao fechar conta:", error);
      notificarToast("Erro ao confirmar o pagamento. Tente novamente.", "erro");
    } finally {
      setEncerrando(false);
    }
  };

  const handleEncerrarMesa = async () => {
    if (!mesa?.numero) return;

    const confirmou = await confirmarAcao({
      titulo: `Encerrar e liberar Mesa ${mesa.numero}`,
      descricao: "Tem certeza que deseja fechar esta conta e liberar a mesa?",
      textoConfirmar: "Liberar mesa",
    });
    if (!confirmou) return;

    try {
      setEncerrando(true);
      if (!comandasComItens.length) {
        notificarToast("Não há comandas para liberar nesta mesa.", "aviso");
        return;
      }
      const temComandaComSaldoEmAberto = comandasComItens.some(
        (c) => c.status !== "pago" && (c.subtotal || 0) > 0
      );
      if (temComandaComSaldoEmAberto) {
        notificarToast("Confirme o pagamento de todas as comandas antes de liberar a mesa.", "aviso");
        return;
      }
      // O backend confirma os estados financeiros e grava o histórico atomicamente.
      const mesaLiberada = await onLiberarMesa(mesa.numero);
      if (!mesaLiberada) return;
      notificarToast("Mesa liberada com sucesso.", "sucesso");
      onClose();
    } catch (error) {
      console.error("Erro ao fechar conta da mesa:", error);
      notificarToast("Erro ao encerrar a mesa. Tente novamente.", "erro");
    } finally {
      setEncerrando(false);
    }
  };

  const handleConfirmarLancamento = () => {
    if (!itemSelecionado) return;
    if (gruposItemSelecionado.length > 0 && calculoComposicao && !calculoComposicao.valido) {
      notificarToast("Complete os itens obrigatórios antes de lançar na mesa.", "aviso");
      return;
    }
    const nomeFinal = clienteDestino.trim() || "Mesa (Geral)";
    const composicaoPayload =
      gruposItemSelecionado.length > 0 && calculoComposicao
        ? {
            modificadores: calculoComposicao.modificadores,
            precoUnitarioFinal: calculoComposicao.valorUnitarioFinal,
          }
        : undefined;
    onLancarItem(
      mesa.numero,
      nomeFinal,
      itemSelecionado,
      quantidade,
      obsItem.trim(),
      composicaoPayload
    );
    setItemSelecionado(null);
    setSelecoesComposicao({});
    setQuantidade(1);
    setObsItem("");
    setAbaInterna("comandas");
  };

  const garcomResponsavel =
    mesa?.comandas?.find((c) => c.garcomResponsavel)?.garcomResponsavel ||
    (mesa as any)?.garcomResponsavel;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[95vw] sm:max-w-4xl max-h-[92dvh] bg-card border-border text-card-foreground p-0 flex flex-col rounded-3xl overflow-hidden shadow-2xl">
        {/* HEADER DA MESA */}
        <DialogHeader className="p-4 sm:p-6 bg-muted/20 border-b border-border flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-12">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-xl tabular-nums shadow-sm shrink-0 ${mesa.status === "conta_pedida"
                    ? "bg-primary text-primary-foreground"
                    : mesa.status === "paga_ocupada"
                      ? "bg-emerald-700 text-white"
                      : mesa.status === "ocupada"
                        ? "bg-sky-700 text-white"
                        : "bg-muted text-neutral-700"
                  }`}
              >
                {mesa.numero}
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-xl sm:text-2xl font-bold tracking-tight flex flex-wrap items-center gap-2 text-foreground tabular-nums">
                  <span>Mesa {mesa.numero}</span>
                  <Badge
                    variant="outline"
                    className={`text-xs uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full ${mesa.status === "conta_pedida"
                        ? "bg-red-50 text-red-800 border-red-300"
                        : mesa.status === "paga_ocupada"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                          : mesa.status === "ocupada"
                            ? "bg-sky-50 text-sky-900 border-sky-300"
                            : "bg-muted text-muted-foreground border-border"
                      }`}
                  >
                    {mesa.status === "conta_pedida"
                      ? "Pediu a Conta"
                      : mesa.status === "paga_ocupada"
                        ? "Paga / Aguardando Saída"
                        : mesa.status === "ocupada"
                          ? "Ocupada / Consumindo"
                          : "Livre"}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-muted-foreground" />
                    {totalPessoas} {totalPessoas === 1 ? "pagante" : "pagantes"}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                    {mesa.status === "paga_ocupada" ? "Conta liquidada" : "Atendimento ativo"}
                  </span>
                </DialogDescription>
              </div>
            </div>

            {/* TOTAL GERAL DA MESA */}
            <div className="text-right ml-auto">
              <span className="text-xs uppercase font-bold text-muted-foreground block tracking-wider">
                Total da Mesa
              </span>
              <span className="text-2xl sm:text-3xl font-bold text-primary tracking-tight tabular-nums">
                {totalComTaxa.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </span>
            </div>
          </div>

          {/* BLOCO DE ATENDENTE RESPONSÁVEL & TRANSFERÊNCIA */}
          {mesa.comandas.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-2xl bg-card border border-border text-xs shadow-2xs">
              <div className="flex items-center gap-2">
                {garcomResponsavel ? (
                  <>
                    {garcomResponsavel.fotoUrl ? (
                      <img
                        src={garcomResponsavel.fotoUrl}
                        alt={garcomResponsavel.nome}
                        className="w-7 h-7 rounded-full object-cover border border-border"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-sky-100 text-sky-800 font-bold text-xs flex items-center justify-center">
                        {garcomResponsavel.nome ? garcomResponsavel.nome[0].toUpperCase() : "G"}
                      </div>
                    )}
                    <div className="flex flex-col text-left">
                      <span className="text-xs uppercase font-semibold text-muted-foreground leading-tight">
                        Garçom da Mesa
                      </span>
                      <span className="font-bold text-foreground">
                        {garcomResponsavel.nome}
                        {garcomResponsavel.transferidoDe && (
                          <span className="text-xs text-muted-foreground font-normal ml-1">
                            (recebeu de {garcomResponsavel.transferidoDe})
                          </span>
                        )}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <UserCheck className="w-4 h-4 text-amber-800" />
                    <span>Sem garçom atribuído (Aguardando atendente)</span>
                  </div>
                )}
              </div>

              {/* Ações de Atendimento */}
              {!modoSomenteLeitura && (
                <div className="flex flex-wrap items-center gap-2">
                  {(!garcomResponsavel || (garcomLogado && garcomResponsavel.uid !== garcomLogado.uid)) && onAssumirMesa && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={salvandoAtribuicao}
                      onClick={async () => {
                        setSalvandoAtribuicao(true);
                        try {
                          await onAssumirMesa(mesa.numero);
                        } finally {
                          setSalvandoAtribuicao(false);
                        }
                      }}
                      className="min-h-11 sm:min-h-10 px-3 text-xs font-bold border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 rounded-xl"
                    >
                      <UserCheck className="w-3.5 h-3.5 mr-1" />
                      Assumir Atendimento
                    </Button>
                  )}

                  {garcomResponsavel && onTransferirMesa && garconsDisponiveis && garconsDisponiveis.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={salvandoAtribuicao}
                      onClick={() => setModalTransferirAberto(true)}
                      className="min-h-11 sm:min-h-10 px-3 text-xs font-bold text-muted-foreground hover:text-foreground rounded-xl"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5 mr-1" />
                      Transferir Mesa
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ABAS INTERNAS — NEUTRAS + TOQUE >= 44px */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={() => setAbaInterna("comandas")}
              className={`min-h-11 px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 tabular-nums ${abaInterna === "comandas"
                  ? "bg-neutral-900 text-white shadow-xs"
                  : "bg-muted/60 text-neutral-700 hover:text-foreground hover:bg-muted"
                }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Comandas & Pedidos ({mesa.comandas.length})</span>
            </button>

            {!modoSomenteLeitura && (
              <button
                type="button"
                onClick={() => setAbaInterna("lancar")}
                className={`min-h-11 px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${abaInterna === "lancar"
                    ? "bg-neutral-900 text-white shadow-xs"
                    : "bg-muted/60 text-neutral-700 hover:text-foreground hover:bg-muted"
                  }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Lançar Item Manual</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAbaInterna("qrcode")}
              className={`min-h-11 px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${abaInterna === "qrcode"
                  ? "bg-neutral-900 text-white shadow-xs"
                  : "bg-muted/60 text-neutral-700 hover:text-foreground hover:bg-muted"
                }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>QR Code da Mesa</span>
            </button>
          </div>
        </DialogHeader>

        {/* CORPO DO MODAL */}
        <div className="flex-1 p-4 sm:p-6 overflow-y-auto overflow-x-hidden space-y-6">
          {/* 1. ABA DE COMANDAS E RATEIO */}
          {abaInterna === "comandas" && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              {/* LISTA DE COMANDAS DOS CLIENTES NA MESA */}
              <div className="md:col-span-7 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-foreground">
                    Comandas na Mesa
                  </h3>
                  <span className="text-xs text-muted-foreground font-medium">
                    Rateio individual por pessoa
                  </span>
                </div>

                {/* ALERTA DE FILA OFFLINE DA MESA */}
                {(() => {
                  const pedidosOfflineMesa = (pedidosOffline || []).filter(
                    (p) => mesa && Number(p.mesaNumero) === mesa.numero
                  );
                  if (pedidosOfflineMesa.length === 0) return null;
                  return (
                    <div className="p-3 bg-amber-50 border border-amber-300 rounded-2xl flex items-center justify-between gap-2 text-xs text-amber-950 shadow-xs">
                      <div className="flex items-center gap-2">
                        <WifiOff className="w-4 h-4 shrink-0 animate-pulse text-amber-800" />
                        <span>
                          {pedidosOfflineMesa.length}{" "}
                          {pedidosOfflineMesa.length === 1 ? "pedido armazenado" : "pedidos armazenados"} localmente (aguardando envio).
                        </span>
                      </div>
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-900 bg-amber-200/70 px-2.5 py-0.5 rounded-full shrink-0">
                        Fila Offline
                      </span>
                    </div>
                  );
                })()}

                {comandasComItens.length === 0 ? (
                  <div className="p-8 text-center bg-muted/20 rounded-2xl border border-dashed border-border">
                    <Coffee className="w-10 h-10 text-muted-foreground mx-auto mb-2" />
                    <p className="text-sm font-bold text-foreground">Nenhum pedido nesta mesa ainda</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      A mesa está livre. O cliente pode escanear o QR Code ou você pode lançar itens manualmente.
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-3">
                      <Button
                        type="button"
                        onClick={() => setAbaInterna("lancar")}
                        className="h-9 px-4 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        Lançar Pedido
                      </Button>
                      <Link
                        href={urlMesa}
                        target="_blank"
                        className={cn(
                          buttonVariants({ variant: "outline" }),
                          "min-h-10 sm:min-h-9 px-4 text-xs font-bold border-border bg-card hover:bg-muted text-primary rounded-xl inline-flex items-center gap-1"
                        )}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir Cardápio</span>
                      </Link>
                    </div>
                  </div>
                ) : (
                  comandasComItens.map((comanda) => {
                    const jaPago = comanda.status === "pago";

                    return (
                      <div
                        key={comanda.id}
                        className={`p-4 rounded-2xl border transition-all ${jaPago
                            ? "bg-muted/30 border-border/70 opacity-60"
                            : "bg-card border-border hover:border-primary/40 shadow-xs"
                          }`}
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-full bg-primary/10 text-primary font-black text-xs flex items-center justify-center">
                              {comanda.nomeCliente.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                                <span>{comanda.nomeCliente}</span>
                                {jaPago && (
                                  <Badge className="bg-emerald-500/15 text-emerald-600 text-xs py-0 border border-emerald-500/20">
                                    Pago
                                  </Badge>
                                )}
                              </h4>
                              <span className="text-xs text-muted-foreground">
                                {comanda.itens.length} {comanda.itens.length === 1 ? "item" : "itens"}
                              </span>
                            </div>
                          </div>

                          <div className="text-right">
                            <span className="text-base font-black text-foreground block">
                              {comanda.subtotal.toLocaleString("pt-BR", {
                                style: "currency",
                                currency: "BRL",
                              })}
                            </span>
                            <span
                              className={`text-xs uppercase font-bold tracking-wider px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${jaPago
                                  ? "bg-emerald-500/15 text-emerald-600"
                                  : comanda.metodoPagamento === "pix"
                                    ? "bg-teal-500/15 text-teal-600 border border-teal-500/30"
                                    : comanda.status === "conta_pedida"
                                      ? "bg-primary/15 text-primary"
                                      : "bg-amber-500/15 text-amber-600"
                                }`}
                            >
                              {jaPago ? (
                                "Pago"
                              ) : comanda.metodoPagamento === "pix" ? (
                                <>
                                  <QrCode className="w-2.5 h-2.5" />
                                  Pix Solicitado
                                </>
                              ) : comanda.status === "conta_pedida" ? (
                                "Pediu Conta"
                              ) : (
                                "Consumindo"
                              )}
                            </span>
                          </div>
                        </div>

                        {/* Itens do Cliente */}
                        <div className="space-y-2 text-xs text-foreground border-t border-border pt-2.5 mb-3">
                          {comanda.itens.map((it, idx) => (
                            <div key={idx} className="flex justify-between items-start gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold text-foreground">
                                    {it.quantidade}x {it.nome}
                                  </span>
                                  {it.origem === "self_service" ? (
                                    <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-purple-50 text-[#54236F] border border-purple-200">
                                      Self-Service
                                    </span>
                                  ) : (
                                    (it.perfilOperacional === "pronto_entrega" ||
                                      it.perfilOperacional === "complementar_direto") && (
                                      <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200">
                                        Entrega direta
                                      </span>
                                    )
                                  )}
                                </div>
                                {it.origem === "self_service" && it.selfServiceSnapshot && (
                                  <div className="text-[11px] text-purple-900 font-medium tabular-nums">
                                    {it.selfServiceSnapshot.modalidade === "peso" &&
                                      it.selfServiceSnapshot.pesoLiquidoG !== undefined && (
                                        <span>
                                          Líquido {it.selfServiceSnapshot.pesoLiquidoG}g
                                          {it.selfServiceSnapshot.taraG
                                            ? ` (Bruto ${it.selfServiceSnapshot.pesoBrutoG}g − Tara ${it.selfServiceSnapshot.taraG}g)`
                                            : ""}
                                          {" • "}
                                        </span>
                                      )}
                                    Conferido por {it.selfServiceSnapshot.conferidoPorNome || it.lancadoPorNome || "Atendente"}
                                  </div>
                                )}
                                {it.modificadores && it.modificadores.length > 0 && (
                                  <div className="text-xs text-[#1456a0] font-medium">
                                    {it.modificadores
                                      .map((m) =>
                                        `${m.grupo}: ${m.quantidade && m.quantidade > 1 ? `${m.quantidade}x ` : ""}${m.opcao}`
                                      )
                                      .join(", ")}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="font-semibold text-muted-foreground tabular-nums">
                                  {(it.precoFinal * it.quantidade).toLocaleString("pt-BR", {
                                    style: "currency",
                                    currency: "BRL",
                                  })}
                                </span>

                                {it.origem === "self_service" && it.pedidoId && !modoSomenteLeitura && !jaPago && (
                                  <div className="flex items-center gap-1">
                                    {configSelfService?.ativo && onAbrirConferenciaSelfService && it.selfServiceSnapshot && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onClose();
                                          onAbrirConferenciaSelfService({
                                            destino: {
                                              mesa: mesa.numero,
                                              clienteId: comanda.id,
                                              nomeCliente: comanda.nomeCliente,
                                              comandaStatus: comanda.status,
                                            },
                                            correcao: {
                                              pedidoId: it.pedidoId!,
                                              modalidade: it.selfServiceSnapshot!.modalidade,
                                              pesoBrutoG: it.selfServiceSnapshot!.pesoBrutoG,
                                              taraG: it.selfServiceSnapshot!.taraG,
                                              quantidade: it.selfServiceSnapshot!.quantidade,
                                              observacao: it.selfServiceSnapshot!.observacao,
                                            },
                                          });
                                        }}
                                        title="Corrigir lançamento self-service com auditoria"
                                        className="h-8 px-2 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-[#54236F] text-[11px] font-bold inline-flex items-center gap-1"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span>Corrigir</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCancelamentoAlvo({
                                          clienteId: comanda.id,
                                          pedidoId: it.pedidoId!,
                                          nomeItem: it.nome,
                                        });
                                        setMotivoCancelamentoInput("");
                                      }}
                                      title="Cancelar lançamento com motivo"
                                      className="h-8 px-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold inline-flex items-center gap-1"
                                    >
                                      <Ban className="w-3 h-3" />
                                      <span>Cancelar</span>
                                    </button>
                                  </div>
                                )}

                                {/* BOTÃO DE MARCAR COMO SERVIDO / ENTREGUE OU BADGE OFFLINE */}
                                {it.origem !== "self_service" && (
                                  !it.refPath ? (
                                    <Badge
                                      variant="outline"
                                      className="text-xs bg-amber-50 text-amber-900 border-amber-300 font-bold flex items-center gap-1 py-0.5 px-2 shadow-xs"
                                    >
                                      <Clock className="w-3 h-3" />
                                      Aguardando envio
                                    </Badge>
                                  ) : it.statusPedido === "entregue" ? (
                                    <span className="text-xs text-emerald-700 font-bold flex items-center gap-1">
                                      <Check className="w-3.5 h-3.5" />
                                      Entregue
                                    </span>
                                  ) : it.statusPedido === "pronto" ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      disabled={atualizandoEntregaId === it.refPath}
                                      className="min-h-11 px-3.5 text-xs bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold disabled:opacity-50"
                                      onClick={() => handleMarcarEntregue(it.refPath)}
                                    >
                                      {atualizandoEntregaId === it.refPath ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        "Entregue"
                                      )}
                                    </Button>
                                  ) : it.statusPedido === "em_preparo" ? (
                                    <span
                                      className={cn(
                                        "text-xs font-bold flex items-center gap-1",
                                        ehAcaiteria ? "text-[#54236F]" : "text-[#1456a0]"
                                      )}
                                    >
                                      <Clock className="w-3.5 h-3.5" />
                                      {ehAcaiteria ? "Em montagem" : "Em preparo"}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-amber-800 font-bold flex items-center gap-1">
                                      <Clock className="w-3.5 h-3.5" />
                                      {ehAcaiteria ? "Na fila de montagem" : "Na cozinha"}
                                    </span>
                                  )
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Alerta de Chamado do Garçom */}
                        {comanda.chamadoGarcom?.ativo && (
                          <div className="mb-3 p-2.5 bg-amber-50 border border-amber-300 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                            <div className="flex items-center gap-1.5 font-bold">
                              <Bell className="w-4 h-4 text-amber-800 shrink-0" />
                              <span>
                                {moduloAtivo("mod.garcom_salao")
                                  ? "Solicitou garçom na mesa"
                                  : "Solicitou atendimento na mesa"}
                              </span>
                            </div>
                            {onAtenderGarcom && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => onAtenderGarcom(mesa.numero, comanda.id)}
                                className="min-h-11 px-3.5 text-xs font-bold bg-amber-400 hover:bg-amber-500 text-neutral-950 rounded-xl shadow-xs"
                              >
                                Marcar Atendido
                              </Button>
                            )}
                          </div>
                        )}

                        {/* Cancelamento Inline Auditado de Self-Service */}
                        {cancelamentoAlvo && cancelamentoAlvo.clienteId === comanda.id && (
                          <div className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 space-y-2 text-xs">
                            <span className="font-bold text-red-900 block">
                              Cancelar "{cancelamentoAlvo.nomeItem}" — Informe o motivo (obrigatório):
                            </span>
                            <Input
                              value={motivoCancelamentoInput}
                              onChange={(e) => setMotivoCancelamentoInput(e.target.value)}
                              placeholder="Ex.: Erro de pesagem / solicitação do cliente"
                              className="h-9 bg-white text-xs rounded-lg"
                            />
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setCancelamentoAlvo(null)}
                                className="h-8 text-xs rounded-lg"
                              >
                                Voltar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                disabled={cancelandoPedido || motivoCancelamentoInput.trim().length < 3}
                                onClick={() => void handleConfirmarCancelamentoSelfService()}
                                className="h-8 text-xs bg-red-700 hover:bg-red-800 text-white font-bold rounded-lg"
                              >
                                {cancelandoPedido ? "Cancelando..." : "Confirmar Cancelamento"}
                              </Button>
                            </div>
                          </div>
                        )}

                        {/* Histórico de Ajustes / Cancelamentos (Auditoria Visível) */}
                        {(() => {
                          const cancelados = canceladosPorComanda.get(comanda.id) || [];
                          if (cancelados.length === 0) return null;
                          return (
                            <div className="mb-3 p-2.5 rounded-xl bg-muted/40 border border-border text-[11px] space-y-1">
                              <span className="font-bold uppercase tracking-wider text-muted-foreground block">
                                Histórico de ajustes / cancelamentos ({cancelados.length})
                              </span>
                              {cancelados.map((cp) => (
                                <div key={cp.id} className="flex justify-between gap-2 text-muted-foreground">
                                  <span className="line-through truncate">
                                    {cp.itens.map((x) => `${x.quantidade}x ${x.nome}`).join(", ")}
                                    {cp.motivoCancelamento ? ` — Motivo: ${cp.motivoCancelamento}` : ""}
                                  </span>
                                  <span className="line-through shrink-0 tabular-nums">
                                    {cp.subtotal.toLocaleString("pt-BR", {
                                      style: "currency",
                                      currency: "BRL",
                                    })}
                                  </span>
                                </div>
                              ))}
                            </div>
                          );
                        })()}

                        {/* Ações da Comanda: Impressão Térmica e Cobrança Individual */}
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          {configSelfService?.ativo &&
                            !modoSomenteLeitura &&
                            !jaPago &&
                            onAbrirConferenciaSelfService && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  onClose();
                                  onAbrirConferenciaSelfService({
                                    destino: {
                                      mesa: mesa.numero,
                                      clienteId: comanda.id,
                                      nomeCliente: comanda.nomeCliente,
                                      comandaStatus: comanda.status,
                                    },
                                  });
                                }}
                                className="min-h-11 px-3 bg-[#54236F] hover:bg-[#431b59] text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
                              >
                                <Scale className="w-3.5 h-3.5" />
                                <span>Pesar / Self-Service</span>
                              </Button>
                            )}
                          <BotaoImprimirCaixa
                            comanda={comanda}
                            mesaNumero={mesa.numero}
                            nomeRestaurante={nomeRestaurante}
                            className="min-h-11 text-xs px-3"
                            label="Imprimir (USB)"
                          />
                          {!jaPago && comanda.subtotal > 0 && (() => {
                            const pedidosDaComanda = pedidosMesa.filter(
                              (p) => p.clienteId === comanda.id && (comanda.status === "pago" || String(p.status) !== "pago")
                            );
                            const temItemNaoServido = pedidosDaComanda.some(
                              (p) =>
                                !["entregue", "pago", "cancelado", "estornado"].includes(
                                  String(p.status || "").toLowerCase()
                                )
                            );
                            if (!permitirPagamentoAntecipado && temItemNaoServido) {
                              return (
                                <span className="flex-1 min-h-11 px-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center justify-center text-center">
                                  Aguardando entrega dos itens
                                </span>
                              );
                            }
                            return (
                              <Button
                                type="button"
                                disabled={encerrando}
                                onClick={() => handleEncerrarComandaMesa(comanda.id, comanda.nomeCliente)}
                                className="flex-1 min-w-[180px] min-h-11 bg-neutral-900 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors tabular-nums"
                              >
                                <DollarSign className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {encerrando
                                    ? "Processando..."
                                    : `Cobrar ${comanda.nomeCliente} (${comanda.subtotal.toLocaleString(
                                      "pt-BR",
                                      { style: "currency", currency: "BRL" }
                                    )})`}
                                </span>
                              </Button>
                            );
                          })()}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* CARD DE RATEIO & FECHAMENTO DA CONTA */}
              <div className="md:col-span-5 space-y-4">
                <div className="p-4 sm:p-5 rounded-2xl bg-card border border-border space-y-4 shadow-xs">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-primary shrink-0" />
                    <span>Fechamento & Rateio</span>
                  </h3>

                  <div className="space-y-2.5 text-xs border-b border-border pb-3">
                    <div className="flex items-center justify-between gap-2 text-foreground">
                      <span className="shrink-0 text-muted-foreground">Subtotal Consumido:</span>
                      <span className="font-bold text-right text-foreground tabular-nums">
                        {totalMesa.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-foreground relative group">
                      <span className="shrink-0 text-muted-foreground flex items-center gap-1.5 tabular-nums">
                        <span>Taxa de Serviço ({percentualGorjeta}%):</span>
                        {!moduloAtivo("mod.taxa_servico") && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-xs font-bold uppercase text-amber-900">
                            Pro
                          </span>
                        )}
                      </span>
                      {!moduloAtivo("mod.taxa_servico") && (
                        <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-0 bottom-full mb-1 z-50 whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 py-1 text-xs font-bold text-white shadow-lg">
                          Disponível na versão Pro
                        </span>
                      )}
                      <div className="flex items-center gap-2 ml-auto">
                        <span className="font-bold text-foreground tabular-nums">
                          {taxaServico.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                        </span>
                        <button
                          type="button"
                          onClick={handleAlternarTaxa}
                          className={`min-h-11 sm:min-h-9 px-3 rounded-lg text-xs font-bold transition-colors ${taxaServicoAtiva
                              ? "bg-primary/15 text-primary border border-primary/30"
                              : "bg-muted text-muted-foreground border border-border"
                            }`}
                        >
                          {taxaServicoAtiva ? "Incluída" : "Isenta"}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-sm font-bold text-foreground pt-2 border-t border-border">
                      <span className="shrink-0">Total da Mesa:</span>
                      <span className="text-primary text-base sm:text-lg text-right font-bold tabular-nums">
                        {totalComTaxa.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                      </span>
                    </div>
                  </div>

                  {/* DIVISÃO IGUALITÁRIA */}
                  {totalPessoas > 1 && (
                    <div className="p-3 bg-muted/30 rounded-xl border border-border text-xs space-y-1">
                      <span className="text-xs uppercase font-bold text-muted-foreground block">
                        Rateio Igualitário ({totalPessoas} pessoas)
                      </span>
                      <div className="text-base font-black text-foreground">
                        {rateioIgualitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                        <span className="text-xs text-muted-foreground font-normal ml-1">/ pessoa</span>
                      </div>
                    </div>
                  )}

                  {/* CAMPO DE OBSERVAÇÕES DA MESA */}
                  <div className="space-y-1.5 pt-1">
                    <label className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1">
                      <FileText className="w-3 h-3 text-muted-foreground" />
                      <span>Observações da Mesa</span>
                    </label>
                    <textarea
                      rows={2}
                      value={observacao}
                      onChange={(e) => {
                        setObservacao(e.target.value);
                        onSalvarObservacao?.(mesa.numero, e.target.value);
                      }}
                      placeholder="Ex: Aniversariante, cliente alérgico a camarão..."
                      className="w-full text-xs p-2.5 rounded-xl bg-background border border-input text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
                    />
                  </div>

                  {/* 🟢 BOTÃO DE IMPRIMIR MESA E ENCERRAR/LIBERAR */}
                  <div className="mt-4 space-y-2">
                    <BotaoImprimirCaixa
                      mesa={{ ...mesa, comandas: comandasComItens }}
                      mesaNumero={mesa.numero}
                      nomeRestaurante={nomeRestaurante}
                      taxaServico={taxaServico}
                      total={totalComTaxa}
                      className="w-full h-11 border-border bg-card hover:bg-muted text-foreground font-bold rounded-xl text-sm"
                      label="Imprimir Conferência da Mesa (USB)"
                    />
                    {(mesa.status !== "livre" || (mesa.comandas?.length ?? 0) > 0) && (
                      <button
                        type="button"
                        onClick={handleEncerrarMesa}
                        disabled={encerrando}
                        className="w-full h-14 bg-emerald-700 hover:bg-emerald-800 disabled:bg-muted disabled:text-muted-foreground text-white font-bold rounded-xl text-base sm:text-lg transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer disabled:cursor-not-allowed"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                        <span>{encerrando ? "Processando..." : "Encerrar e Liberar Mesa"}</span>
                      </button>
                    )}

                    {mesa.comandas.length > 0 && (
                      <div className="pt-2 border-t border-border/60">
                        {!forcarEncerramentoAberto ? (
                          <button
                            type="button"
                            onClick={() => setForcarEncerramentoAberto(true)}
                            disabled={encerrando}
                            className="w-full min-h-11 py-2 text-xs font-bold text-destructive hover:bg-red-50 rounded-xl transition-colors"
                          >
                            Encerrar mesa sem pagamento
                          </button>
                        ) : (
                          <div className="p-3 rounded-xl bg-red-50/80 border border-red-200 space-y-2.5">
                            <p className="text-xs font-bold text-red-900">
                              Encerrar mesa sem pagamento
                            </p>
                            <input
                              type="text"
                              aria-label="Motivo do encerramento"
                              value={motivoForcar}
                              onChange={(e) => setMotivoForcar(e.target.value)}
                              placeholder="Motivo obrigatório (ex: Desistência, Erro de abertura)"
                              className="w-full min-h-11 rounded-xl border border-red-300 bg-white px-3 py-2 text-base sm:text-sm text-neutral-900 focus:outline-none focus:border-destructive"
                            />
                            <textarea
                              aria-label="Observações adicionais do encerramento"
                              value={obsForcar}
                              onChange={(e) => setObsForcar(e.target.value)}
                              placeholder="Observações adicionais (opcional)"
                              rows={2}
                              className="w-full rounded-xl border border-red-300 bg-white px-3 py-2 text-base sm:text-sm text-neutral-900 focus:outline-none focus:border-destructive resize-none"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setForcarEncerramentoAberto(false);
                                  setMotivoForcar("");
                                  setObsForcar("");
                                }}
                                className="flex-1 min-h-11 py-2 rounded-xl border border-neutral-300 bg-white text-xs font-bold text-neutral-700"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={encerrando || !motivoForcar.trim()}
                                onClick={async () => {
                                  if (!motivoForcar.trim() || !restauranteId) return;
                                  setEncerrando(true);
                                  try {
                                    await liberarMesaFirestore(
                                      restauranteId,
                                      mesa.numero,
                                      mesa.comandas.map((c) => c.id),
                                      {
                                        forcar: true,
                                        motivoEncerramento: motivoForcar.trim(),
                                        observacaoEncerramento: obsForcar.trim(),
                                      }
                                    );
                                    setForcarEncerramentoAberto(false);
                                    setMotivoForcar("");
                                    setObsForcar("");
                                    onClose();
                                  } catch (err: unknown) {
                                    notificarToast(
                                      traduzirErroUsuario(err, "Não foi possível encerrar a mesa. Por favor, tente novamente."),
                                      "erro"
                                    );
                                  } finally {
                                    setEncerrando(false);
                                  }
                                }}
                                className="flex-1 min-h-11 py-2 rounded-xl bg-destructive hover:bg-destructive/90 disabled:opacity-50 text-xs font-bold text-destructive-foreground"
                              >
                                Confirmar encerramento
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. ABA: LANÇAR ITEM MANUALMENTE */}
          {abaInterna === "lancar" && (
            <div className="max-w-2xl mx-auto space-y-5">
              <div className="border-b border-border pb-3">
                <h3 className="text-base font-bold text-foreground">Lançar Item pelo Garçom</h3>
                <p className="text-xs text-muted-foreground">
                  Adicione pedidos diretamente para clientes que pedirem verbalmente na mesa.
                </p>
              </div>

              {/* Escolha do Cliente */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-foreground">
                  Nome do Cliente na Mesa
                </label>
                <div className="flex flex-wrap gap-2">
                  {mesa.comandas.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setClienteDestino(c.nomeCliente)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${clienteDestino === c.nomeCliente
                          ? "bg-primary border-primary text-primary-foreground shadow-xs"
                          : "bg-muted/40 border-border text-foreground hover:bg-muted"
                        }`}
                    >
                      {c.nomeCliente}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setClienteDestino("")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${!clienteDestino
                        ? "bg-primary border-primary text-primary-foreground shadow-xs"
                        : "bg-muted/40 border-border text-foreground hover:bg-muted"
                      }`}
                  >
                    + Novo Cliente
                  </button>
                </div>

                {(!clienteDestino || !mesa.comandas.some((c) => c.nomeCliente === clienteDestino)) && (
                  <div className="pt-2">
                    <Input
                      value={clienteDestino}
                      placeholder="Digite o nome do novo cliente (ex: João)"
                      onChange={(e) => setClienteDestino(e.target.value)}
                      className="h-10 bg-background border-input text-foreground rounded-xl text-xs"
                    />
                  </div>
                )}
              </div>

              {/* Seleção do Item do Cardápio */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-foreground">
                  Selecione o Item do Cardápio
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto p-1">
                  {(cardapio && cardapio.length > 0
                    ? cardapio.filter((i) => i.ativo !== false)
                    : CARDAPIO_DEMO
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelecionarItemManual(item)}
                      className={`p-3 rounded-xl border text-left flex justify-between items-center transition-all ${itemSelecionado?.id === item.id
                          ? "bg-primary/10 border-primary text-foreground shadow-xs"
                          : "bg-card border-border text-muted-foreground hover:border-primary/40 hover:bg-muted/40"
                        }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-foreground">{item.nome}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.precoBase.toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </div>
                      </div>
                      {itemSelecionado?.id === item.id && (
                        <CheckCircle2 className="w-4 h-4 text-primary" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {itemSelecionado && (
                <div className="p-4 bg-muted/20 rounded-2xl border border-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-foreground">{itemSelecionado.nome}</span>
                    {/* Controle de Quantidade (>= 44x44px) */}
                    <div className="flex items-center gap-1 bg-background rounded-xl p-1 border border-border">
                      <button
                        type="button"
                        aria-label="Diminuir quantidade"
                        onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                        className="size-11 flex items-center justify-center font-bold text-base hover:bg-muted rounded-lg text-foreground"
                      >
                        -
                      </button>
                      <span className="w-8 text-center text-sm font-bold text-foreground tabular-nums">{quantidade}</span>
                      <button
                        type="button"
                        aria-label="Aumentar quantidade"
                        onClick={() => setQuantidade((q) => q + 1)}
                        className="size-11 flex items-center justify-center font-bold text-base hover:bg-muted rounded-lg text-foreground"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {gruposItemSelecionado.length > 0 && (
                    <div className="space-y-3 pt-1 border-t border-border">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                          Personalização / Montagem
                        </span>
                        {calculoComposicao && !calculoComposicao.valido && (
                          <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded-full">
                            Complete os obrigatórios
                          </span>
                        )}
                      </div>

                      {gruposItemSelecionado.map((grupo) => {
                        const { minimo, maximo, inclusosGratis } = obterLimitesEfetivosGrupo(
                          grupo,
                          tamanhoSel
                        );
                        const selGrupo = selecoesComposicao[grupo.nome] || {};
                        const totalSelGrupo = contarTotalGrupo(selGrupo);
                        const isRadio = maximo === 1;
                        const permiteRepeticao = Boolean(grupo.permiteRepeticao && maximo > 1);

                        return (
                          <div
                            key={grupo.id || grupo.nome}
                            className="p-3 rounded-xl bg-background border border-border space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-foreground">
                                {grupo.nome}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {inclusosGratis > 0 ? (
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
                                    {Math.min(totalSelGrupo, inclusosGratis)}/{inclusosGratis} inclusos
                                    {grupo.precoExcedente
                                      ? ` • +${grupo.precoExcedente.toLocaleString("pt-BR", {
                                          style: "currency",
                                          currency: "BRL",
                                        })}/extra`
                                      : ""}
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                                    {totalSelGrupo}/{maximo}
                                  </span>
                                )}
                                <span
                                  className={cn(
                                    "text-[10px] font-bold uppercase px-2 py-0.5 rounded-full",
                                    minimo > 0
                                      ? "bg-amber-50 text-amber-900 border border-amber-300"
                                      : "bg-muted text-muted-foreground"
                                  )}
                                >
                                  {minimo > 0 ? "Obrigatório" : "Opcional"}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              {grupo.opcoes.map((optBruta) => {
                                const opt = resolverOpcaoComBiblioteca(optBruta, mapaGlobais);
                                const qtdOp = selGrupo[opt.nome] || 0;
                                const selecionada = qtdOp > 0;
                                const bloqueio = verificarBloqueioOpcao(
                                  opt,
                                  selecionada,
                                  chavesSelecionadas
                                );
                                const atingiuTeto = !selecionada && totalSelGrupo >= maximo;

                                if (permiteRepeticao) {
                                  const podeSomar =
                                    !bloqueio &&
                                    totalSelGrupo < maximo &&
                                    (opt.maxQuantidade === undefined || qtdOp < opt.maxQuantidade);
                                  return (
                                    <div
                                      key={opt.id || opt.nome}
                                      className={cn(
                                        "flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs",
                                        selecionada
                                          ? "border-primary bg-primary/5"
                                          : "border-border bg-card",
                                        bloqueio && "opacity-55"
                                      )}
                                    >
                                      <div className="min-w-0">
                                        <span className="font-semibold text-foreground block truncate">
                                          {opt.nome}
                                        </span>
                                        {bloqueio ? (
                                          <span className="text-[11px] text-destructive font-semibold">
                                            {bloqueio}
                                          </span>
                                        ) : opt.precoAdicional > 0 ? (
                                          <span className="text-[11px] text-muted-foreground tabular-nums">
                                            +
                                            {opt.precoAdicional.toLocaleString("pt-BR", {
                                              style: "currency",
                                              currency: "BRL",
                                            })}
                                          </span>
                                        ) : null}
                                      </div>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          disabled={qtdOp <= 0}
                                          onClick={() => handleStepperOpcaoManual(grupo, opt.nome, -1, opt.maxQuantidade)}
                                          aria-label={`Remover ${opt.nome}`}
                                          className="size-8 rounded-lg border border-border bg-background hover:bg-muted disabled:opacity-40 flex items-center justify-center"
                                        >
                                          <Minus className="w-3.5 h-3.5" />
                                        </button>
                                        <span className="w-6 text-center font-bold tabular-nums">
                                          {qtdOp}
                                        </span>
                                        <button
                                          type="button"
                                          disabled={!podeSomar}
                                          onClick={() => handleStepperOpcaoManual(grupo, opt.nome, 1, opt.maxQuantidade)}
                                          aria-label={`Adicionar ${opt.nome}`}
                                          className="size-8 rounded-lg border border-border bg-background hover:bg-muted disabled:opacity-40 flex items-center justify-center"
                                        >
                                          <Plus className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                }

                                return (
                                  <button
                                    key={opt.id || opt.nome}
                                    type="button"
                                    disabled={Boolean(bloqueio) || atingiuTeto}
                                    onClick={() => handleToggleOpcaoManual(grupo, opt.nome, isRadio)}
                                    className={cn(
                                      "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left text-xs transition-all disabled:opacity-50",
                                      selecionada
                                        ? "border-primary bg-primary/10 text-foreground font-bold"
                                        : "border-border bg-card hover:bg-muted/40 text-foreground"
                                    )}
                                  >
                                    <span className="truncate">{opt.nome}</span>
                                    <span className="shrink-0 tabular-nums text-[11px]">
                                      {bloqueio ? (
                                        <span className="text-destructive font-semibold">{bloqueio}</span>
                                      ) : opt.precoAdicional > 0 ? (
                                        `+${opt.precoAdicional.toLocaleString("pt-BR", {
                                          style: "currency",
                                          currency: "BRL",
                                        })}`
                                      ) : selecionada ? (
                                        "Selecionado"
                                      ) : (
                                        "Incluso"
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <Input
                    aria-label="Observação do item"
                    placeholder="Observação (ex: Sem cebola, gelo à parte)"
                    value={obsItem}
                    onChange={(e) => setObsItem(e.target.value)}
                    className="min-h-11 bg-background border-input text-foreground rounded-xl text-base sm:text-sm"
                  />

                  <Button
                    type="button"
                    disabled={
                      gruposItemSelecionado.length > 0 &&
                      Boolean(calculoComposicao && !calculoComposicao.valido)
                    }
                    onClick={handleConfirmarLancamento}
                    className="w-full h-11 bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-xs tabular-nums"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      Adicionar na Mesa (
                      {(
                        (calculoComposicao?.valorUnitarioFinal ?? itemSelecionado.precoBase) *
                        quantidade
                      ).toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                      )
                    </span>
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* 3. ABA: QR CODE E LINK DA MESA FÍSICA */}
          {abaInterna === "qrcode" && (
            <div className="max-w-md mx-auto text-center space-y-4">
              {qrCredencialMesa ? (
                <>
                  <div className="p-6 bg-white rounded-3xl inline-block shadow-lg border border-border">
                    <QRCodeSVG
                      value={urlCompleta}
                      size={200}
                      level="H"
                      includeMargin={true}
                      className="rounded-lg"
                    />
                  </div>

                  <div>
                    <h4 className="text-base font-bold text-foreground">QR Code Físico da Mesa {mesa.numero}</h4>
                    <p className="text-xs text-muted-foreground mt-1">
                      Imprima e cole este código na mesa física. O cliente escaneia com o celular e abre o cardápio automaticamente já vinculado à Mesa {mesa.numero}.
                    </p>
                  </div>

                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <Link
                      href={urlMesa}
                      target="_blank"
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "min-h-11 sm:min-h-10 px-4 text-xs font-bold border-border bg-card hover:bg-muted text-primary rounded-xl inline-flex items-center gap-2 shadow-xs"
                      )}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Testar como Cliente</span>
                    </Link>

                    <Button
                      type="button"
                      onClick={() => {
                        if (typeof window !== "undefined") {
                          window.print();
                        }
                      }}
                      className="h-10 px-4 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl flex items-center gap-2 shadow-xs"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Imprimir QR Code</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={rotacionandoQr}
                      onClick={() => solicitarQrMesa(true)}
                      className="h-10 px-4 text-xs font-bold border-amber-500/40 text-amber-600 hover:bg-amber-500/10 rounded-xl flex items-center gap-2 shadow-xs"
                    >
                      {rotacionandoQr ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <QrCode className="w-3.5 h-3.5" />}
                      <span>Rotacionar Credencial</span>
                    </Button>
                  </div>
                </>
              ) : (
                <div className="p-6 rounded-2xl border border-border bg-muted/30 space-y-4">
                  <QrCode className="w-10 h-10 text-muted-foreground mx-auto" />
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-foreground">
                      {qrJaConfigurada ? "QR Code já emitido com segurança (hash protegido)" : "Emitir QR Code da Mesa"}
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      Por segurança, o servidor armazena apenas o hash da credencial. Para imprimir um novo QR Code para a Mesa {mesa.numero} (revogando o anterior), clique abaixo.
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={rotacionandoQr}
                    onClick={() => solicitarQrMesa(true)}
                    className="h-10 px-4 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl inline-flex items-center gap-2"
                  >
                    {rotacionandoQr ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <QrCode className="w-3.5 h-3.5" />}
                    <span>{qrJaConfigurada ? "Reemitir QR Code da Mesa" : "Gerar QR Code da Mesa"}</span>
                  </Button>
                </div>
              )}
            </div>
          )}
            </div>
      </DialogContent>

      {/* SUB-MODAL DE TRANSFERÊNCIA DE MESA */}
      <Dialog open={modalTransferirAberto} onOpenChange={setModalTransferirAberto}>
        <DialogContent className="max-w-xs p-5 bg-card border border-border rounded-3xl text-card-foreground shadow-2xl">
          <DialogHeader className="pb-2 border-b border-border">
            <DialogTitle className="text-sm font-black flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-blue-500" />
              <span>Transferir Mesa {mesa.numero}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <p className="text-xs text-muted-foreground">
              Selecione o colega que continuará o atendimento desta mesa:
            </p>

            <select
              value={garcomDestinoId}
              onChange={(e) => setGarcomDestinoId(e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs font-semibold text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
            >
              <option value="">Selecione um garçom em serviço...</option>
              {garconsDisponiveis
                ?.filter((g) => g.uid !== garcomResponsavel?.uid)
                .map((g) => (
                  <option key={g.uid} value={g.uid}>
                    👤 {g.nome}
                  </option>
                ))}
            </select>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setModalTransferirAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                disabled={!garcomDestinoId || salvandoAtribuicao}
                onClick={async () => {
                  const colega = garconsDisponiveis?.find((g) => g.uid === garcomDestinoId);
                  if (colega && onTransferirMesa) {
                    setSalvandoAtribuicao(true);
                    try {
                      await onTransferirMesa(mesa.numero, colega);
                      setModalTransferirAberto(false);
                      setGarcomDestinoId("");
                    } finally {
                      setSalvandoAtribuicao(false);
                    }
                  }
                }}
                className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs"
              >
                {salvandoAtribuicao ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Confirmar"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
