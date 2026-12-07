"use client";

import { useState, useRef, useEffect } from "react";
import { useCart } from "@/context/cart-context";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QRCodeSVG } from "qrcode.react";
import { buildTicketPayload, encodeTicket } from "@/lib/ticket";
import { ensureClienteAnonimo, auth, functions } from "@/lib/firebase";
import { httpsCallable } from "firebase/functions";
import {
  Trash2,
  Plus,
  Minus,
  QrCode,
  CheckCircle2,
  Sparkles,
  WifiOff,
  AlertTriangle,
  MessageCircle,
} from "lucide-react";
import confetti from "canvas-confetti";
import { salvarVisitaLocal, gerarComprovanteHash } from "@/lib/historico-cliente";
import { enfileirarPedidoOffline } from "@/lib/offline-queue";
import { resolverContrasteCorPrimaria } from "@/lib/cor-contraste";
import { normalizarEspecializacao } from "@/lib/especializacoes";
import type { EspecializacaoId } from "@/types";
import { traduzirErroUsuario } from "@/lib/formatadores";
import { notificarToast } from "@/lib/feedback-ui";
import cartStorage from "@/lib/cart-storage.cjs";

const { fingerprintQrCredencial, isMesaTokenCacheValido } = cartStorage;

function gerarIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ped-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}


interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  restauranteId: string;
  slug?: string;
  restauranteNome?: string;
  corPrimaria?: string;
  especializacao?: EspecializacaoId;
  taxaServicoPercentual?: number;
  qrCredencial?: string;
  modoVitrine?: boolean;
  whatsappUrl?: string | null;
}

export function CartDrawer({
  isOpen,
  onClose,
  restauranteId,
  slug = "demo",
  restauranteNome = "MAYaMenu",
  corPrimaria = "#087A35",
  especializacao = "padrao",
  taxaServicoPercentual,
  qrCredencial,
  modoVitrine = false,
  whatsappUrl = null,
}: CartDrawerProps) {
  const {
    itens,
    nomeCliente,
    setNomeCliente,
    mesa,
    subtotal,
    atualizarQuantidade,
    removerItem,
    limparCarrinho,
  } = useCart();

  const [enviando, setEnviando] = useState(false);
  const [pedidoConcluido, setPedidoConcluido] = useState(false);
  const [ticketPayloadRaw, setTicketPayloadRaw] = useState<string | null>(null);
  const [usouOffline, setUsouOffline] = useState(false);
  const [fluxoUltimoPedido, setFluxoUltimoPedido] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Usamos useRef para guardar o ID do pedido. Ele sobrevive a re-renderizações 
  // e garante que retentativas/cliques repetidos usem exatamente o mesmo ID.
  const idempotencyKey = useRef<string>("");

  useEffect(() => {
    if (!idempotencyKey.current) {
      idempotencyKey.current = gerarIdempotencyKey();
    }
  }, []);

  const temNome = nomeCliente.trim().length >= 2;
  const podeFinalizar = itens.length > 0 && temNome && !enviando;

  const handleFinalizarPedido = async () => {
    // 1. Trava dupla contra cliques simultâneos
    if (!podeFinalizar || enviando) return;

    setEnviando(true);
    setErro(null);

    // Usa o ID fixo gerado para esta intenção de compra (Garante Idempotência)
    if (!idempotencyKey.current) {
      idempotencyKey.current = gerarIdempotencyKey();
    }
    const pedidoId = idempotencyKey.current;

    try {
      // 1. Obtém a Sessão Offline (O UUID gerado no localStorage se o Auth falhar)
      let uid = "fallback-uid";
      try {
        const user = await ensureClienteAnonimo();
        uid = (user as any)?.uid || String(user);
      } catch (authErr) {
        console.warn("Auth falhou, usando uid do fallback", authErr);
        uid = `offline-${Date.now()}`;
      }

      // 2. Prepara o Payload do QR Code (Contingência Visual com MAYa Sync-QR)
      const ticket = buildTicketPayload({
        pedidoId,
        mesa,
        clienteId: uid,
        nomeCliente,
        total: subtotal,
        itens: itens.map((it) => ({
          menuItemId: it.menuItemId,
          quantidade: it.quantidade,
          modificadores: it.modificadores.map((m) => ({
            grupo: m.grupo,
            opcao: m.opcao,
            ...(m.quantidade && m.quantidade > 1 ? { quantidade: m.quantidade } : {}),
          })),
          observacoes: it.observacoes,
        })),
      });

      const qrString = encodeTicket(ticket);
      setTicketPayloadRaw(qrString);

      // 3. Monta os Payloads e garante token de sessão da mesa
      const idRestauranteFinal = (restauranteId || slug || "demo").trim();

      const obterOuEmitirMesaToken = async (): Promise<string | undefined> => {
        const cacheKey = `mayamenu_mesa_token_${idRestauranteFinal}_${String(mesa)}_${uid}`;
        const qrFingerprint = fingerprintQrCredencial(qrCredencial);
        try {
          const cached = sessionStorage.getItem(cacheKey);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (isMesaTokenCacheValido(parsed, qrCredencial)) {
              return parsed.token;
            }
            // Token emitido com outro QR (por exemplo, antes de uma rotação) não pode ser reutilizado.
            sessionStorage.removeItem(cacheKey);
          }
        } catch {
          // Ignora
        }

        if (typeof navigator !== "undefined" && !navigator.onLine) {
          return undefined;
        }
        if (!auth.currentUser) {
          return undefined;
        }

        if (!qrCredencial) {
          throw new Error("Sessão da mesa não autenticada. Escaneie o QR Code físico da mesa novamente.");
        }

        const emitirFn = httpsCallable(functions, "emitirSessaoMesa");
        const resp = (await emitirFn({ restauranteId: idRestauranteFinal, mesa, qrCredencial })) as {
          data?: { mesaToken?: string; expiraEm?: number };
        };
        const token = resp?.data?.mesaToken;
        if (token) {
          try {
            sessionStorage.setItem(
              cacheKey,
              JSON.stringify({
                token,
                expiraEm: resp?.data?.expiraEm || Date.now() + 3600_000,
                qrFingerprint,
              })
            );
          } catch {
            // Ignora
          }
        }
        return token;
      };

      // Mapeamento limpo dos itens para a cozinha
      const itensMapeados = itens.map((it) => ({
        menuItemId: it.menuItemId,
        nome: it.nome,
        quantidade: it.quantidade,
        precoFinal: it.precoFinal,
        precoUnitarioEsperadoCentavos: Math.round(it.precoFinal * 100),
        tempoPreparoEstimado: it.tempoPreparoEstimado, // Mantido para o KDS Agrupamento Ágil
        modificadores: it.modificadores.map((m) => ({
          grupo: m.grupo,
          opcao: m.opcao,
          ...(m.quantidade && m.quantidade > 1 ? { quantidade: m.quantidade } : {}),
        })),
        observacoes: it.observacoes || "",
      }));

      const enfileirarContingenciaOffline = async (tokenMesa?: string): Promise<boolean> => {
        return enfileirarPedidoOffline({
          id: pedidoId,
          restauranteId: idRestauranteFinal,
          slug: slug || idRestauranteFinal,
          mesaNumero: Number(mesa) || mesa,
          clienteNome: nomeCliente.trim(),
          clienteId: uid,
          itens: itensMapeados,
          subtotal,
          criadoEmMillis: Date.now(),
          tentativas: 0,
          status: "pendente",
          origem: "cliente",
          mesaToken: tokenMesa,
          qrCredencial,
        });
      };

      const estaSemRede = typeof navigator !== "undefined" && !navigator.onLine;
      const semAuthReal = !auth.currentUser;

      let mesaTokenAtual: string | undefined;
      if (!estaSemRede && !semAuthReal) {
        try {
          mesaTokenAtual = await obterOuEmitirMesaToken();
        } catch (sessErr: any) {
          console.warn("Aviso ao emitir sessão da mesa:", sessErr);
        }
      }

      if (!mesaTokenAtual && !estaSemRede && !semAuthReal) {
        setErro("Escaneie o QR Code da mesa para validar sua sessão antes de enviar o pedido.");
        setEnviando(false);
        return;
      }

      if (estaSemRede || semAuthReal) {
        if (!qrCredencial) {
          setErro("Sem conexão e sem credencial QR da mesa nesta sessão. Escaneie o QR Code da mesa para enviar pedidos.");
          setEnviando(false);
          return;
        }
        const salvoNaFila = await enfileirarContingenciaOffline(mesaTokenAtual);
        if (!salvoNaFila) {
          setErro("Sem conexão com a internet e não foi possível salvar o pedido na fila local. Tente novamente.");
          setEnviando(false);
          return;
        }
        setUsouOffline(true);
      } else {
        try {
          // 4. Envia via Cloud Function autorizada (grava comanda, pedido e kds_ticket atomicamente e com idempotência)
          const criarPedidoFn = httpsCallable(functions, "criarPedidoCliente");
          const respPedido = (await criarPedidoFn({
            restauranteId: idRestauranteFinal,
            slug: slug || idRestauranteFinal,
            pedidoId,
            mesa,
            mesaToken: mesaTokenAtual,
            nomeCliente: nomeCliente.trim(),
            itens: itensMapeados,
            subtotal,
            subtotalEsperadoCentavos: Math.round(subtotal * 100),
          })) as { data?: { fluxoOperacional?: string } };
          setFluxoUltimoPedido(respPedido?.data?.fluxoOperacional || null);
          setUsouOffline(false);
        } catch (backendErr: any) {
          const code = String(backendErr?.code || "");
          if (code.includes("permission-denied") || code.includes("failed-precondition")) {
            notificarToast(
              traduzirErroUsuario(
                backendErr,
                "Não foi possível enviar o pedido para esta mesa. Escaneie o QR Code novamente ou consulte o atendimento."
              ),
              "erro"
            );
            setEnviando(false);
            return;
          }

          const erroDeRede =
            code.includes("unavailable") ||
            code.includes("deadline-exceeded") ||
            (typeof navigator !== "undefined" && !navigator.onLine);

          if (erroDeRede) {
            const salvoNaFila = await enfileirarContingenciaOffline(mesaTokenAtual);
            if (salvoNaFila) {
              setUsouOffline(true);
            } else {
              console.error("Falha ao enfileirar pedido offline:", backendErr);
              setErro("Conexão instável e falha ao salvar no aparelho. Tente enviar novamente.");
              setEnviando(false);
              return;
            }
          } else {
            console.error("Falha ao registrar pedido no backend:", backendErr);
            setErro("Não foi possível enviar seu pedido agora. Seus itens continuam na sacola — tente novamente.");
            setEnviando(false);
            return;
          }
        }
      }

      // 5. Salva Visita Local (Histórico do Cliente)
      try {
        salvarVisitaLocal({
          id: `vis-${Date.now()}-${mesa}`,
          restaurante: { nome: restauranteNome, slug },
          mesa,
          clienteNome: nomeCliente.trim(),
          clienteId: uid,
          dataHora: new Date().toISOString(),
          itens: itens.map((it) => ({
            nome: it.nome,
            quantidade: it.quantidade,
            precoFinal: it.precoFinal,
            modificadores: it.modificadores.map((m) => ({ grupo: m.grupo, opcao: m.opcao })),
            observacoes: it.observacoes,
          })),
          subtotal,
          totalPago: subtotal,
          status: "ativo",
          comprovanteHash: gerarComprovanteHash(slug, mesa),
        });
      } catch (histErr) {
        console.warn("Erro ao salvar visita no histórico local:", histErr);
      }

      // Dispara celebração visual
      try {
        if (typeof window !== "undefined") {
          confetti({
            particleCount: 80,
            spread: 60,
            origin: { y: 0.7 },
          });
        }
      } catch {
        // Ignora
      }

      // SUCESSO: Renova a chave de idempotência para uma futura NOVA rodada de pedidos
      idempotencyKey.current = gerarIdempotencyKey();
      setPedidoConcluido(true);
      limparCarrinho();
    } catch (error) {
      console.error("Falha ao gravar pedido:", error);
      // EM CASO DE ERRO (ex: timeout), NÃO renovamos a idempotencyKey e NÃO fingimos conclusão.
      // Se o cliente clicar em enviar de novo, o Firestore usará o mesmo `pedidoId` (Idempotente).
      setErro("Não foi possível confirmar o envio do pedido. Seus itens foram mantidos no carrinho para tentar novamente.");
    } finally {
      setEnviando(false);
    }
  };

  const handleReset = () => {
    idempotencyKey.current = gerarIdempotencyKey();
    setPedidoConcluido(false);
    setTicketPayloadRaw(null);
    setFluxoUltimoPedido(null);
    setErro(null);
    onClose();
  };

  const ctaTema = resolverContrasteCorPrimaria(corPrimaria);

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        className="max-h-[92dvh] h-[92dvh] p-0 flex flex-col rounded-t-3xl border-none shadow-2xl bg-white"
      >
        {pedidoConcluido && ticketPayloadRaw ? (
          /* TELA DE SUCESSO / TICKET DIGITAL QR CODE */
          <div className="flex-1 p-6 pb-safe-bottom overflow-y-auto flex flex-col items-center text-center">
            <div className="my-auto w-full flex flex-col items-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shadow-inner">
              <CheckCircle2 className="w-9 h-9 stroke-[2.5]" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl font-bold text-neutral-900 tracking-tight">
                Pedido Registrado!
              </h2>
              <p className="text-sm text-neutral-600">
                Mesa <span className="font-bold text-neutral-900 tabular-nums">{mesa}</span> • Cliente:{" "}
                <span className="font-bold text-neutral-900">{nomeCliente}</span>
              </p>
            </div>

            {/* Alerta explicativo do ticket offline */}
            <div
              className={`p-4 rounded-2xl text-left border flex items-start gap-3 max-w-sm w-full ${
                usouOffline
                  ? "bg-amber-50 border-amber-300 text-amber-950"
                  : "bg-emerald-50 border-emerald-300 text-emerald-950"
              }`}
            >
              {usouOffline ? (
                <WifiOff className="w-5 h-5 text-amber-800 flex-shrink-0 mt-0.5" />
              ) : (
                <QrCode className="w-5 h-5 text-emerald-800 flex-shrink-0 mt-0.5" />
              )}
              <div className="text-xs leading-relaxed">
                {usouOffline ? (
                  <>
                    <strong className="block font-bold mb-0.5">Pedido salvo sem internet</strong>
                    Seu pedido foi salvo no QR Code abaixo. Apresente este código ao garçom para
                    enviar o pedido à cozinha.
                  </>
                ) : (
                  <>
                    <strong className="block font-bold mb-0.5">Comprovante Digital</strong>
                    {fluxoUltimoPedido === "entrega_direta"
                      ? "Pedido confirmado para entrega direta! A equipe já foi notificada e o QR Code abaixo é seu comprovante digital."
                      : normalizarEspecializacao(especializacao) === "acaiteria"
                        ? "Pedido enviado para a Estação de Montagem! Acompanhe na sua comanda ou guarde o comprovante abaixo."
                        : "Seu pedido já foi enviado ao sistema. O QR Code abaixo é seu comprovante digital."}
                  </>
                )}
              </div>
            </div>

            {/* Container do QR Code */}
            <div className="p-4 bg-white rounded-2xl border-2 border-dashed border-neutral-300 shadow-md flex flex-col items-center">
              <QRCodeSVG
                value={ticketPayloadRaw}
                size={220}
                level="M"
                includeMargin={true}
                className="rounded-lg"
              />
              <span className="mt-2 text-xs uppercase font-bold tracking-wider text-muted-foreground">
                Comprovante Digital • MAYaMenu
              </span>
            </div>

            <Button
              type="button"
              onClick={handleReset}
              className="w-full max-w-xs h-12 rounded-xl text-base font-bold bg-neutral-900 hover:bg-neutral-800 text-white shadow-lg"
            >
              Concluir e Voltar ao Cardápio
            </Button>
            </div>
          </div>
        ) : (
          /* TELA DE REVISÃO DO CARRINHO */
          <>
            <SheetHeader className="p-5 pb-3 pr-14 border-b border-neutral-100">
              <div className="flex items-center justify-between gap-2">
                <SheetTitle className="text-xl font-bold text-neutral-900">
                  Sua Comanda (Mesa {mesa})
                </SheetTitle>
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider shrink-0 tabular-nums">
                   {itens.length} {itens.length === 1 ? "item" : "itens"}
                 {/* Corrigir pluralização para pt-BR natural  */}
                </span>
              </div>
            </SheetHeader>

            <div className="flex-1 p-5 overflow-y-auto space-y-4">
              {/* Identificação do Cliente */}
              <div className="p-4 bg-neutral-50 rounded-2xl border border-neutral-200 space-y-2">
                <label
                  htmlFor="cart-nome-cliente"
                  className="text-xs font-bold uppercase tracking-wider text-neutral-700 flex flex-wrap items-center justify-between gap-1"
                >
                  <span>Seu Nome na Mesa *</span>
                  <span className="text-xs text-muted-foreground font-normal normal-case tracking-normal">
                    Sem cadastro — apenas para identificar quem pediu
                  </span>
                </label>
                <Input
                  id="cart-nome-cliente"
                  autoComplete="given-name"
                  value={nomeCliente}
                  onChange={(e) => setNomeCliente(e.target.value)}
                  placeholder="Ex: Marcus, Mayara, Pedro..."
                  maxLength={40}
                  className="bg-white min-h-11 text-base font-medium rounded-xl border-neutral-300 focus:ring-neutral-900"
                />
              </div>

              {erro && (
                <div className="p-3 bg-red-50 border border-red-300 text-red-800 text-xs rounded-xl flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>{erro}</span>
                </div>
              )}

              {/* Lista de Itens */}
              {itens.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground space-y-2">
                  <p className="text-sm font-semibold text-foreground">Sua comanda está vazia.</p>
                  <p className="text-xs">Escolha pratos e bebidas no cardápio para adicionar.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {itens.map((it) => (
                    <div
                      key={it.idUnico}
                      className="p-3.5 bg-white rounded-2xl border border-neutral-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <h4 className="text-sm font-bold text-neutral-900 line-clamp-2 leading-snug">
                          {it.nome}
                        </h4>
                        {it.modificadores.length > 0 && (
                          <p className="text-xs text-neutral-600 break-words leading-snug">
                            {it.modificadores
                              .map((m) =>
                                m.quantidade && m.quantidade > 1
                                  ? `${m.quantidade}x ${m.opcao}`
                                  : m.opcao
                              )
                              .join(", ")}
                          </p>
                        )}
                        {it.observacoes && (
                          <p className="text-xs text-amber-800 italic break-words leading-snug">
                            Obs: {it.observacoes}
                          </p>
                        )}
                        <span className="text-xs font-bold text-neutral-900 tabular-nums block pt-0.5">
                          {(it.precoFinal * it.quantidade).toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        {/* Controles de Quantidade (>= 44x44px) */}
                        <div className="flex items-center gap-1 bg-neutral-100 rounded-xl p-0.5 border border-neutral-200">
                          <button
                            type="button"
                            onClick={() => atualizarQuantidade(it.idUnico, -1)}
                            aria-label={`Diminuir quantidade de ${it.nome}`}
                            className="size-11 flex items-center justify-center text-neutral-700 rounded-lg hover:bg-white transition-colors"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="w-7 text-center text-sm font-bold text-neutral-900 tabular-nums">
                            {it.quantidade}
                          </span>
                          <button
                            type="button"
                            onClick={() => atualizarQuantidade(it.idUnico, 1)}
                            aria-label={`Aumentar quantidade de ${it.nome}`}
                            className="size-11 flex items-center justify-center text-neutral-700 rounded-lg hover:bg-white transition-colors"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => removerItem(it.idUnico)}
                          aria-label={`Remover ${it.nome}`}
                          className="size-11 flex items-center justify-center rounded-xl text-muted-foreground hover:text-destructive hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Rodapé de Fechamento */}
            {itens.length > 0 && (
              <div className="p-4 pb-safe-bottom bg-neutral-50 border-t border-neutral-200 space-y-3">
                <div className="space-y-1.5 px-1 mb-3">
                  <div className="flex justify-between items-center text-sm font-medium text-neutral-600">
                    <span>Subtotal</span>
                    <span className="tabular-nums">{subtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
                  </div>
                  {!modoVitrine && typeof taxaServicoPercentual === "number" && taxaServicoPercentual > 0 && (
                    <div className="flex justify-between items-center text-sm font-medium text-neutral-600">
                      <span>Taxa de Serviço ({taxaServicoPercentual}%)</span>
                      <span className="tabular-nums">
                        {(subtotal * (taxaServicoPercentual / 100)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-end pt-2 border-t border-neutral-200 mt-2">
                    <span className="text-xs font-bold uppercase text-neutral-900">Total</span>
                    <span className="text-2xl font-bold text-neutral-900 tracking-tight tabular-nums">
                      {(
                        modoVitrine
                          ? subtotal
                          : subtotal + subtotal * ((taxaServicoPercentual || 0) / 100)
                      ).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                    </span>
                  </div>
                </div>

                {modoVitrine ? (
                  whatsappUrl ? (
                    <Button
                      type="button"
                      onClick={() => {
                        const linhas = [
                          `Olá, *${restauranteNome}*! Gostaria de fazer o seguinte pedido:`,
                          "",
                          ...itens.map((it) => {
                            const mods =
                              it.modificadores.length > 0
                                ? ` (${it.modificadores.map((m) => m.opcao).join(", ")})`
                                : "";
                            const obs = it.observacoes?.trim() ? ` — Obs: ${it.observacoes.trim()}` : "";
                            return `• ${it.quantidade}x ${it.nome}${mods}${obs} — ${(it.precoFinal * it.quantidade).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`;
                          }),
                          "",
                          `*Total estimado:* ${subtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
                          ...(nomeCliente.trim() ? [`*Nome:* ${nomeCliente.trim()}`] : []),
                        ];
                        const destino = `${whatsappUrl}?text=${encodeURIComponent(linhas.join("\n"))}`;
                        window.open(destino, "_blank", "noopener,noreferrer");
                      }}
                      className="w-full h-14 text-base font-bold rounded-2xl bg-[#087A35] hover:bg-[#06652D] text-white shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2"
                    >
                      <MessageCircle className="w-5 h-5 shrink-0" />
                      <span>Enviar Pedido no WhatsApp</span>
                    </Button>
                  ) : (
                    <div className="space-y-2.5 text-center">
                      <p className="text-xs font-medium text-neutral-600 bg-white border border-neutral-200 rounded-xl p-3">
                        Mostre este resumo ao atendente no balcão ou na mesa para fazer seu pedido.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={onClose}
                        className="w-full h-12 text-sm font-bold rounded-2xl"
                      >
                        Continuar vendo o cardápio
                      </Button>
                    </div>
                  )
                ) : (
                  <Button
                    type="button"
                    disabled={!podeFinalizar}
                    onClick={handleFinalizarPedido}
                    style={
                      podeFinalizar
                        ? { backgroundColor: ctaTema.bg, color: ctaTema.text }
                        : undefined
                    }
                    className={`w-full h-14 text-base font-bold rounded-2xl shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2 ${
                      !podeFinalizar ? "bg-neutral-200 text-neutral-700 disabled:opacity-100" : ""
                    }`}
                  >
                    {enviando ? (
                      <span>Registrando Pedido...</span>
                    ) : !temNome ? (
                      <span>Digite seu nome acima para pedir</span>
                    ) : (
                      <>
                        <span>Enviar Pedido para a Cozinha</span>
                        <Sparkles className="w-4 h-4" />
                      </>
                    )}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
