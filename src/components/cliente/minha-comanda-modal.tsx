"use client";

import React, { useEffect, useState } from "react";
import type { PedidoRodada, StatusPedido } from "@/types";
import { escutarPedidosCliente } from "@/lib/restaurante-service";
import { ensureClienteAnonimo, db } from "@/lib/firebase";
import { onSnapshot, doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Receipt,
  Clock,
  CheckCircle2,
  ChefHat,
  Sparkles,
  Utensils,
  AlertCircle,
  Users,
  User,
  QrCode,
  Copy,
  Check,
  Zap,
  ArrowLeft,
  CreditCard,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { buildTicketPayload, encodeTicket } from "@/lib/ticket";
import { calcularTotais, somarPedidosAtivos, TAXA_SERVICO_PADRAO } from "@/lib/calculo-conta";
import { gerarPayloadPix } from "@/lib/pix";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import type { PixConfig } from "@/types";

interface MinhaComandaModalProps {
  isOpen: boolean;
  onClose: () => void;
  restauranteId: string;
  mesaNumero: number | string;
  slug: string;
  clienteUid?: string;
  corPrimaria?: string;
  subtotalAcumulado?: number;
  statusComanda?: string | null;
  ehAutoatendimento?: boolean;
  onPedirConta?: (metodo?: "pix" | "cartao_garcom", payloadPix?: string) => void;
  pedindoConta?: boolean;
  contaPedidaSucesso?: boolean;
  taxaServicoPercentual?: number;
  taxaServicoAtivaExterna?: boolean;
  pedidosExternos?: PedidoRodada[];
  pixConfig?: PixConfig;
  restauranteNome?: string;
}

export function MinhaComandaModal({
  isOpen,
  onClose,
  restauranteId,
  mesaNumero,
  clienteUid: clienteUidProp,
  subtotalAcumulado = 0,
  ehAutoatendimento = false,
  onPedirConta,
  pedindoConta = false,
  contaPedidaSucesso = false,
  taxaServicoPercentual,
  taxaServicoAtivaExterna,
  pedidosExternos,
  pixConfig,
  restauranteNome,
}: MinhaComandaModalProps) {
  const [pedidosInternos, setPedidosInternos] = useState<PedidoRodada[]>([]);
  const [totalOutrasComandas, setTotalOutrasComandas] = useState<number>(0);
  const [taxaServicoAtivaInterna, setTaxaServicoAtivaInterna] = useState<boolean>(true);
  const [carregando, setCarregando] = useState(true);
  const [pedindoMesaToda, setPedindoMesaToda] = useState(false);
  const [mesaTodaPedidaSucesso, setMesaTodaPedidaSucesso] = useState(false);
  const [clienteUid, setClienteUid] = useState<string>(clienteUidProp || "");
  const [mostrarSyncQr, setMostrarSyncQr] = useState<boolean>(false);
  const [abaPagamento, setAbaPagamento] = useState<"extrato" | "pix">("extrato");
  const [copiadoPix, setCopiadoPix] = useState(false);

  const usarPedidosExternos = pedidosExternos !== undefined;
  const pedidos = usarPedidosExternos ? pedidosExternos : pedidosInternos;
  const taxaServicoAtiva =
    typeof taxaServicoAtivaExterna === "boolean"
      ? taxaServicoAtivaExterna
      : taxaServicoAtivaInterna;

  useEffect(() => {
    if (!isOpen || !restauranteId) return;

    if (usarPedidosExternos) {
      if (clienteUidProp) setClienteUid(clienteUidProp);
      setCarregando(false);
      return;
    }

    let cancelado = false;
    let unsub: (() => void) | null = null;
    setCarregando(true);

    const obterUid = async () => {
      if (clienteUidProp) return clienteUidProp;
      const user = await ensureClienteAnonimo();
      return (user as { uid?: string })?.uid || String(user);
    };

    obterUid()
      .then((uid) => {
        if (cancelado) return;
        setClienteUid(uid);
        unsub = escutarPedidosCliente(restauranteId, mesaNumero, uid, (lista) => {
          if (cancelado) return;
          setPedidosInternos(lista);
          setCarregando(false);
        });
      })
      .catch((err) => {
        if (cancelado) return;
        console.warn("Erro ao obter identificação para consultar comanda:", err);
        setCarregando(false);
      });

    return () => {
      cancelado = true;
      if (unsub) unsub();
    };
  }, [isOpen, restauranteId, mesaNumero, clienteUidProp, usarPedidosExternos]);

  // Escuta apenas o documento da própria comanda do cliente (alinhado com firestore.rules)
  // quando o componente pai ainda não fornecer taxaServicoAtivaExterna.
  useEffect(() => {
    if (!isOpen || !restauranteId || !clienteUid) return;
    if (typeof taxaServicoAtivaExterna === "boolean") return;

    try {
      const comandaRef = doc(
        db,
        "restaurantes",
        restauranteId,
        "mesas",
        String(mesaNumero),
        "comandas_abertas",
        clienteUid
      );

      const unsubComanda = onSnapshot(
        comandaRef,
        (snap) => {
          const data = snap.exists() ? snap.data() : null;
          setTotalOutrasComandas(0);
          setTaxaServicoAtivaInterna(data?.taxaServicoAtiva !== false);
        },
        (err) => {
          console.warn("Aviso ao escutar status da comanda do cliente:", err);
        }
      );

      return () => unsubComanda();
    } catch (e) {
      console.warn("Falha ao inicializar listener da comanda do cliente:", e);
    }
  }, [isOpen, restauranteId, mesaNumero, clienteUid, taxaServicoAtivaExterna]);

  // Cálculos consolidados via helper central
  const totalConfirmado = somarPedidosAtivos(pedidos);
  const totalCliente = pedidos.length > 0 ? totalConfirmado : subtotalAcumulado;
  const totalGeralMesa = Math.max(totalCliente, 0) + totalOutrasComandas;
  const percentualTaxa = typeof taxaServicoPercentual === "number" ? taxaServicoPercentual : TAXA_SERVICO_PADRAO;
  const taxaCliente = calcularTotais(totalCliente, percentualTaxa, taxaServicoAtiva).taxa;
  const totalClienteComTaxa = totalCliente + taxaCliente;
  const totalGeralMesaComTaxa = calcularTotais(totalGeralMesa, percentualTaxa, taxaServicoAtiva).total;

  const temPix = Boolean(pixConfig?.ativo && pixConfig?.chave);

  const payloadPix = React.useMemo(() => {
    if (!temPix || !pixConfig || totalClienteComTaxa <= 0) return "";
    try {
      return gerarPayloadPix({
        chave: pixConfig.chave,
        tipoChave: pixConfig.tipoChave,
        beneficiario: pixConfig.beneficiario || restauranteNome || "MAYaMenu",
        cidade: pixConfig.cidade || "SAO PAULO",
        valor: totalClienteComTaxa,
        identificador: `M${mesaNumero}C${(clienteUid || "anon").slice(-4)}`,
        descricao: `Mesa ${mesaNumero}`,
      });
    } catch (err) {
      console.warn("Falha ao gerar payload Pix:", err);
      return "";
    }
  }, [temPix, pixConfig, totalClienteComTaxa, mesaNumero, clienteUid, restauranteNome]);

  const handleCopiarPix = async () => {
    if (!payloadPix) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(payloadPix);
        setCopiadoPix(true);
        setTimeout(() => setCopiadoPix(false), 3000);
      }
    } catch (err) {
      console.warn("Falha ao copiar Pix para o clipboard:", err);
    }
  };

  // Solicitar pagamento da mesa completa
  const handlePagarMesaCompleta = async () => {
    if (pedindoMesaToda || mesaTodaPedidaSucesso) return;
    const confirmou = await confirmarAcao({
      titulo: `Fechar mesa completa (${mesaNumero})`,
      descricao: `Deseja solicitar o fechamento da mesa completa (${mesaNumero}) no valor de ${totalGeralMesaComTaxa.toLocaleString(
        "pt-BR",
        { style: "currency", currency: "BRL" }
      )}?`,
      textoConfirmar: "Solicitar fechamento",
    });
    if (!confirmou) return;

    setPedindoMesaToda(true);
    try {
      const user = await ensureClienteAnonimo();
      const comandaRef = doc(
        db,
        "restaurantes",
        restauranteId,
        "mesas",
        String(mesaNumero),
        "comandas_abertas",
        user.uid
      );

      await updateDoc(comandaRef, {
        status: "conta_pedida",
        metodoPagamento: "cartao_garcom",
        solicitacaoPagamentoEm: serverTimestamp(),
        atualizadoEm: serverTimestamp(),
      });
      setMesaTodaPedidaSucesso(true);
    } catch (e) {
      console.warn("Falha ao solicitar fechamento da mesa completa:", e);
      notificarToast("Não foi possível enviar a solicitação de fechamento da mesa. Verifique a conexão e tente novamente.", "erro");
    } finally {
      setPedindoMesaToda(false);
    }
  };

  const getStatusBadge = (status: StatusPedido) => {
    switch (status) {
      case "a_fazer":
        return (
          <Badge className="bg-amber-50 text-amber-900 border border-amber-300 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
            <Clock className="w-3 h-3" />
            Na Cozinha
          </Badge>
        );
      case "pronto":
        return (
          <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
            <ChefHat className="w-3 h-3" />
            {ehAutoatendimento ? "Pronto para retirar" : "Pronto para servir"}
          </Badge>
        );
      case "entregue":
        return (
          <Badge className="bg-neutral-100 text-neutral-700 border border-neutral-300 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-700" />
            {ehAutoatendimento ? "Retirado" : "Entregue na Mesa"}
          </Badge>
        );
      case "cancelado":
      case "estornado":
        return (
          <Badge className="bg-red-50 text-red-800 border border-red-300 text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
            <AlertCircle className="w-3 h-3" />
            {status === "cancelado" ? "Cancelado" : "Estornado"}
          </Badge>
        );
      default:
        return null;
    }
  };

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-md p-0 flex flex-col h-full bg-background text-foreground border-l border-border shadow-2xl"
      >
        {/* CABEÇALHO DO EXTRATO DA CONTA (M3 TITLE & HEADLINE) */}
        <SheetHeader className="p-5 border-b border-border bg-card">
          <div className="flex items-center justify-between gap-3 pr-10">
            <div className="flex items-center gap-3 min-w-0">
              {abaPagamento === "pix" ? (
                <button
                  type="button"
                  onClick={() => setAbaPagamento("extrato")}
                  aria-label="Voltar ao extrato"
                  className="size-11 rounded-xl bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center transition-all shrink-0"
                  title="Voltar ao Extrato"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              ) : (
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                  <Receipt className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <SheetTitle className="text-lg font-bold text-foreground flex flex-wrap items-center gap-2">
                  <span>{abaPagamento === "pix" ? "Pagamento via Pix" : "Comanda da Mesa"}</span>
                  <Badge variant="outline" className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded-full ${
                    abaPagamento === "pix" ? "bg-emerald-50 text-emerald-800 border-emerald-300" : ""
                  }`}>
                    Mesa {mesaNumero}
                  </Badge>
                </SheetTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {abaPagamento === "pix"
                    ? "Instantâneo & direto na conta do lojista"
                    : "Extrato detalhado de despesas"}
                </p>
              </div>
            </div>
          </div>
        </SheetHeader>

        {abaPagamento === "pix" ? (
          /* TELA DE CHECKOUT PIX DINÂMICO */
          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-muted/20 flex flex-col items-center text-center">
            {/* CARD DE VALOR */}
            <div className="w-full p-4 rounded-2xl bg-card border border-border shadow-xs text-center space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Total da sua parte a pagar
              </span>
              <div className="text-2xl sm:text-3xl font-bold text-foreground tabular-nums">
                {totalClienteComTaxa.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </div>
              {taxaCliente > 0 && (
                <p className="text-xs text-muted-foreground">
                  (Inclui {percentualTaxa}% de taxa sugerida)
                </p>
              )}
            </div>

            {/* CONTAINER DO QR CODE PIX */}
            <div className="p-4 bg-white rounded-3xl border-2 border-border shadow-md flex flex-col items-center space-y-3 max-w-[280px] w-full">
              <p className="text-xs font-bold text-neutral-800 uppercase tracking-wider flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                Escaneie no app do banco
              </p>
              <div className="p-2 bg-white rounded-2xl border border-neutral-200">
                {payloadPix ? (
                  <QRCodeSVG
                    value={payloadPix}
                    size={190}
                    level="M"
                    includeMargin={true}
                  />
                ) : (
                  <div className="w-[190px] h-[190px] flex items-center justify-center text-muted-foreground text-xs">
                    Gerando QR Pix...
                  </div>
                )}
              </div>
              <div className="space-y-0.5 text-center w-full">
                <span className="text-xs font-bold text-neutral-800 block break-words">
                  {pixConfig?.beneficiario || restauranteNome || "MAYaMenu"}
                </span>
                <span className="text-xs font-mono text-muted-foreground block break-all">
                  Chave: {pixConfig?.chave}
                </span>
              </div>
            </div>

            {/* BOTÃO COPIAR CÓDIGO PIX COPIA E COLA */}
            <Button
              type="button"
              onClick={handleCopiarPix}
              className={`w-full max-w-sm h-12 rounded-xl text-xs uppercase tracking-wider font-bold transition-all shadow-sm flex items-center justify-center gap-2 ${
                copiadoPix
                  ? "bg-emerald-700 text-white"
                  : "bg-neutral-900 text-white hover:bg-neutral-800 active:scale-95"
              }`}
            >
              {copiadoPix ? (
                <>
                  <Check className="w-4 h-4 text-emerald-100" />
                  <span>Código Pix Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copiar Código Pix (Copia e Cola)</span>
                </>
              )}
            </Button>

            {/* BOTÃO AVISAR QUE JÁ REALIZOU O PIX */}
            <div className="w-full max-w-sm pt-1 space-y-2 pb-safe-bottom">
              <Button
                type="button"
                onClick={() => onPedirConta?.("pix", payloadPix)}
                disabled={pedindoConta || contaPedidaSucesso}
                className="w-full h-12 rounded-xl text-xs uppercase tracking-wider font-bold transition-all shadow-sm flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white active:scale-95"
              >
                {contaPedidaSucesso ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Pagamento Pix Informado!</span>
                  </>
                ) : pedindoConta ? (
                  <>
                    <Clock className="w-4 h-4 animate-spin" />
                    <span>Avisando Salão...</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4 fill-white" />
                    <span>Já fiz o Pix (Avisar Salão)</span>
                  </>
                )}
              </Button>

              <button
                type="button"
                onClick={() => setAbaPagamento("extrato")}
                className="min-h-11 px-3 text-xs text-muted-foreground hover:text-foreground font-semibold transition-colors flex items-center justify-center gap-1.5 mx-auto"
              >
                <CreditCard className="w-3.5 h-3.5" />
                 {ehAutoatendimento
                   ? "Prefiro pagar no balcão/caixa"
                   : "Prefiro pagar ao garçom no cartão ou dinheiro"}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* LISTAGEM DE PEDIDOS / RODADAS + QR CONTINGÊNCIA ROLÁVEL */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-muted/20">
          {carregando ? (
            <div className="p-12 text-center text-xs text-muted-foreground space-y-2">
              <Clock className="w-8 h-8 text-primary animate-spin mx-auto opacity-80" />
              <p className="text-sm font-medium">Consultando seus pratos no sistema...</p>
            </div>
          ) : pedidos.length === 0 ? (
            <div className="p-10 text-center rounded-2xl space-y-3 border-2 border-dashed border-border bg-card text-muted-foreground">
              <Utensils className="w-10 h-10 mx-auto text-muted-foreground" />
              <h4 className="text-sm font-bold text-foreground">
                Nenhum pedido lançado nesta comanda
              </h4>
              <p className="text-xs leading-relaxed max-w-xs mx-auto">
                Peça pratos ou bebidas no cardápio para acompanhar os valores da sua mesa aqui.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {pedidos.map((pedido, idx) => (
                <div
                  key={pedido.id || idx}
                  className="p-4 rounded-2xl space-y-3 bg-card border border-border shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 tabular-nums">
                      <Sparkles className="w-3.5 h-3.5 text-primary" />
                      Rodada #{idx + 1}
                    </span>
                    {getStatusBadge(pedido.status)}
                  </div>

                  {/* ITENS DA RODADA */}
                  <div className="space-y-2 pt-0.5">
                    {pedido.itens.map((it, itemIdx) => (
                      <div key={itemIdx} className="flex items-start justify-between text-sm">
                        <div className="min-w-0 pr-3">
                          <span className="font-bold text-foreground block">
                            {it.quantidade}x {it.nome}
                          </span>
                          {it.observacoes && (
                            <p className="text-xs text-muted-foreground italic mt-0.5">
                              Obs: {it.observacoes}
                            </p>
                          )}
                          {it.modificadores && it.modificadores.length > 0 && (
                            <p className="text-xs text-primary font-medium mt-0.5">
                              + {it.modificadores.map((m) => m.opcao).join(", ")}
                            </p>
                          )}
                        </div>
                        <span className="font-bold text-sm text-foreground shrink-0 tabular-nums">
                          {((it.precoFinal || 0) * it.quantidade).toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2.5 border-t border-border flex justify-between items-center text-xs">
                    <span className="text-muted-foreground font-semibold">Subtotal da rodada</span>
                    <span className="font-bold text-foreground text-sm tabular-nums">
                      {pedido.subtotal.toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* PROTOCOLO MAYA SYNC-QR (dentro da área rolável para nunca empurrar os botões de pagamento para fora da tela) */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setMostrarSyncQr((prev) => !prev)}
              className="w-full min-h-11 py-2 px-3.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold text-foreground flex items-center justify-between gap-2 transition-all"
            >
              <div className="flex items-center gap-2 min-w-0">
                <QrCode className="w-4 h-4 text-primary shrink-0" />
                <span className="truncate">Código QR da Comanda (sem internet)</span>
              </div>
              <span className="text-xs text-muted-foreground shrink-0">
                {mostrarSyncQr ? "Ocultar" : "Mostrar QR"}
              </span>
            </button>

            {mostrarSyncQr && (
              <div className="mt-2.5 p-4 bg-white rounded-2xl border border-border shadow-sm flex flex-col items-center text-center space-y-2">
                <p className="text-xs font-bold text-neutral-800">
                  {ehAutoatendimento
                    ? "Apresente este código no balcão/caixa para fechamento sem internet"
                    : "Apresente este código ao garçom para fechamento sem internet"}
                </p>
                <div className="p-2 border-2 border-dashed border-neutral-300 rounded-xl bg-white">
                  <QRCodeSVG
                    value={encodeTicket(
                      buildTicketPayload({
                        pedidoId: `cmd_${mesaNumero}_${(clienteUid || "anon").slice(-4)}`,
                        mesa: mesaNumero,
                        clienteId: clienteUid || "anon",
                        nomeCliente: "Cliente",
                        total: totalCliente,
                        itens: pedidos.flatMap((p) =>
                          p.itens.map((it) => ({
                            menuItemId: it.menuItemId || "item",
                            quantidade: it.quantidade,
                            modificadores: it.modificadores?.map((m) => ({
                              grupo: m.grupo,
                              opcao: m.opcao,
                            })),
                            observacoes: it.observacoes,
                          }))
                        ),
                      })
                    )}
                    size={180}
                    level="M"
                    includeMargin={true}
                  />
                </div>
                <div className="text-xs text-muted-foreground font-semibold tabular-nums">
                  Total {totalCliente.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RODAPÉ DO EXTRATO (COMPACTO + SAFE AREA) */}
        <div className="p-4 sm:p-5 border-t border-border bg-card space-y-3 shadow-lg">
          {/* PAINEL CONSOLIDADO DE TOTAIS */}
          <div className="space-y-1.5 p-3.5 rounded-2xl bg-muted/40 border border-border">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-primary" />
                Minha Comanda:
              </span>
              <span className="text-base font-bold text-foreground tabular-nums">
                {totalCliente.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </span>
            </div>

            {taxaCliente > 0 && (
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>Taxa de serviço ({percentualTaxa}%)</span>
                <span className="font-bold text-foreground tabular-nums">
                  {taxaCliente.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                </span>
              </div>
            )}

            {taxaCliente > 0 && (
              <div className="flex items-center justify-between text-xs font-bold text-primary border-t border-border pt-1.5">
                <span className="uppercase tracking-wider">Minha parte com taxa</span>
                <span className="text-sm tabular-nums">
                  {totalClienteComTaxa.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-border">
              <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-neutral-600" />
                Total da Mesa:
              </span>
              <span className="text-base sm:text-lg font-bold text-foreground tabular-nums">
                {totalGeralMesaComTaxa.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </span>
            </div>
          </div>

          {/* BOTÕES DE AÇÃO: ALTURA MÍNIMA 44px P/ TOQUE MÓVEL */}
          <div className="flex flex-col w-full gap-2 pt-1 pb-safe-bottom">
            {temPix && totalCliente > 0 ? (
              <>
                {/* BOTÃO 1: PAGAR VIA PIX INSTANTÂNEO */}
                <Button
                  type="button"
                  onClick={() => setAbaPagamento("pix")}
                  className="w-full h-12 rounded-xl text-xs uppercase tracking-wider font-bold transition-all shadow-sm flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white active:scale-95"
                >
                  <Zap className="w-4 h-4 fill-white shrink-0" />
                  <span className="truncate tabular-nums">Pagar com Pix ({totalClienteComTaxa.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})</span>
                </Button>

                <div className="flex flex-col sm:flex-row w-full gap-2">
                  {/* BOTÃO 2: PAGAR AO GARÇOM */}
                  <Button
                    type="button"
                    onClick={() => onPedirConta?.("cartao_garcom")}
                    disabled={pedindoConta || contaPedidaSucesso}
                    variant="outline"
                    className={`w-full sm:flex-1 h-11 rounded-xl text-xs uppercase tracking-wider font-bold transition-all border border-border shadow-xs flex items-center justify-center gap-1.5 ${
                      contaPedidaSucesso
                        ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                        : "bg-card hover:bg-muted text-foreground active:scale-95"
                    }`}
                  >
                    {contaPedidaSucesso ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        <span>{ehAutoatendimento ? "Fechamento Solicitado" : "Garçom Solicitado"}</span>
                      </>
                    ) : pedindoConta ? (
                      <>
                        <Clock className="w-4 h-4 animate-spin text-primary" />
                        <span>{ehAutoatendimento ? "Solicitando..." : "Chamando..."}</span>
                      </>
                    ) : (
                      <>
                        <CreditCard className="w-4 h-4 text-muted-foreground" />
                        <span>{ehAutoatendimento ? "Pagar no Balcão" : "Pagar com Garçom"}</span>
                      </>
                    )}
                  </Button>

                  {/* BOTÃO 3: PAGAR TODA A MESA */}
                  <Button
                    type="button"
                    onClick={handlePagarMesaCompleta}
                    disabled={pedindoMesaToda || mesaTodaPedidaSucesso || totalGeralMesa === 0}
                    variant="outline"
                    className={`w-full sm:flex-1 h-11 rounded-xl text-xs uppercase tracking-wider font-bold transition-all border border-border shadow-xs flex items-center justify-center gap-1.5 ${
                      mesaTodaPedidaSucesso
                        ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                        : "bg-card hover:bg-muted text-foreground active:scale-95"
                    }`}
                  >
                    {mesaTodaPedidaSucesso ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        <span>Mesa Solicitada</span>
                      </>
                    ) : pedindoMesaToda ? (
                      <>
                        <Clock className="w-4 h-4 animate-spin text-primary" />
                        <span>Pedindo...</span>
                      </>
                    ) : (
                      <>
                        <Users className="w-4 h-4 text-foreground" />
                        <span>Pagar Toda a Mesa</span>
                      </>
                    )}
                  </Button>
                </div>
              </>
            ) : (
              /* MANTÉM OS BOTÕES CLÁSSICOS QUANDO NÃO HÁ PIX ATIVO */
              <div className="flex flex-col sm:flex-row w-full gap-2">
                <Button
                  type="button"
                  onClick={() => onPedirConta?.("cartao_garcom")}
                  disabled={pedindoConta || contaPedidaSucesso || totalCliente === 0}
                  className={`w-full sm:flex-1 h-12 rounded-xl text-xs uppercase tracking-wider font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 ${
                    contaPedidaSucesso
                      ? "bg-emerald-700 text-white"
                      : "bg-primary hover:bg-primary/90 text-primary-foreground active:scale-95"
                  }`}
                >
                  {contaPedidaSucesso ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-white" />
                      <span>{ehAutoatendimento ? "Fechamento Solicitado" : "Parte Solicitada"}</span>
                    </>
                  ) : pedindoConta ? (
                    <>
                      <Clock className="w-4 h-4 animate-spin" />
                      <span>Solicitando...</span>
                    </>
                  ) : (
                    <>
                      <Receipt className="w-4 h-4" />
                      <span>{ehAutoatendimento ? "Pagar no Balcão" : "Pagar Minha Parte"}</span>
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  onClick={handlePagarMesaCompleta}
                  disabled={pedindoMesaToda || mesaTodaPedidaSucesso || totalGeralMesa === 0}
                  variant="outline"
                  className={`w-full sm:flex-1 h-12 rounded-xl text-xs uppercase tracking-wider font-bold transition-all border border-border shadow-xs flex items-center justify-center gap-1.5 ${
                    mesaTodaPedidaSucesso
                      ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                      : "bg-card hover:bg-muted text-foreground active:scale-95"
                  }`}
                >
                  {mesaTodaPedidaSucesso ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Mesa Solicitada</span>
                    </>
                  ) : pedindoMesaToda ? (
                    <>
                      <Clock className="w-4 h-4 animate-spin text-primary" />
                      <span>Pedindo...</span>
                    </>
                  ) : (
                    <>
                      <Users className="w-4 h-4 text-foreground" />
                      <span>Pagar Toda a Mesa</span>
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        </div>
      </>
    )}
      </SheetContent>
    </Sheet>
  );
}
