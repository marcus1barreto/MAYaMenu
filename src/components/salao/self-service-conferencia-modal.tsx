"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Camera,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  QrCode,
  Scale,
  AlertTriangle,
} from "lucide-react";
import type {
  ConfigSelfService,
  ModalidadeSelfService,
} from "@/types";
import type { MesaOperacional } from "@/components/garcom/garcom-view";
import {
  calcularPreviewSelfService,
  decodificarPrefixoComandaQr,
} from "@/lib/self-service-engine";
import { lancarConsumoSelfServiceFirestore } from "@/lib/restaurante-service";
import { notificarToast } from "@/lib/feedback-ui";
import { traduzirErroUsuario } from "@/lib/formatadores";

export interface DestinoConferenciaSelfService {
  mesa: number;
  clienteId?: string;
  nomeCliente?: string;
  comandaStatus?: string;
}

export interface CorrecaoConferenciaSelfService {
  pedidoId: string;
  modalidade: ModalidadeSelfService;
  pesoBrutoG?: number;
  taraG?: number;
  quantidade?: number;
  observacao?: string;
}

interface SelfServiceConferenciaModalProps {
  isOpen: boolean;
  onClose: () => void;
  restauranteId: string;
  configSelfService: ConfigSelfService;
  mesas: MesaOperacional[];
  operadorNome?: string;
  destinoInicial?: DestinoConferenciaSelfService | null;
  correcaoInicial?: CorrecaoConferenciaSelfService | null;
}

function gerarNovoPedidoIdSs(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `ss_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  }
  return `ss_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function SelfServiceConferenciaModal(props: SelfServiceConferenciaModalProps) {
  if (!props.isOpen) return null;
  const chave = `${props.destinoInicial?.mesa ?? "none"}-${props.destinoInicial?.clienteId ?? "none"}-${props.correcaoInicial?.pedidoId ?? "new"}`;
  return <SelfServiceConferenciaInterno key={chave} {...props} />;
}

function SelfServiceConferenciaInterno({
  isOpen,
  onClose,
  restauranteId,
  configSelfService,
  mesas,
  operadorNome,
  destinoInicial,
  correcaoInicial,
}: SelfServiceConferenciaModalProps) {
  const [modoIdentificacao, setModoIdentificacao] = useState<"qr" | "manual">("manual");
  const [scannerAtivo, setScannerAtivo] = useState(false);
  const [erroScanner, setErroScanner] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const leitorQrId = "html5-qr-selfservice-conferente";

  const [qrComandaLido, setQrComandaLido] = useState<{
    codigo: string;
    mesa: number;
    clienteId: string;
  } | null>(null);

  const [mesaSelecionadaNum, setMesaSelecionadaNum] = useState<number>(
    () => destinoInicial?.mesa || mesas.find((m) => m.status !== "livre")?.numero || mesas[0]?.numero || 1
  );
  const [clienteIdSel, setClienteIdSel] = useState<string>(
    () => destinoInicial?.clienteId || ""
  );
  const [novoClienteNome, setNovoClienteNome] = useState<string>(
    () => destinoInicial?.nomeCliente || ""
  );

  const modalidadeDefault: ModalidadeSelfService =
    correcaoInicial?.modalidade && configSelfService.modalidadesAtivas.includes(correcaoInicial.modalidade)
      ? correcaoInicial.modalidade
      : configSelfService.modalidadesAtivas[0] || "peso";

  const [modalidade, setModalidade] = useState<ModalidadeSelfService>(modalidadeDefault);
  const [pesoBrutoInput, setPesoBrutoInput] = useState<string>(
    () => (correcaoInicial?.pesoBrutoG ? String(correcaoInicial.pesoBrutoG) : "")
  );
  const [taraRecipienteId, setTaraRecipienteId] = useState<string>("");
  const [taraManualInput, setTaraManualInput] = useState<string>(
    () => (correcaoInicial?.taraG !== undefined ? String(correcaoInicial.taraG) : "0")
  );
  const [quantidade, setQuantidade] = useState<number>(
    () => correcaoInicial?.quantidade || 1
  );
  const [observacao, setObservacao] = useState<string>(
    () => correcaoInicial?.observacao || ""
  );
  const [motivoCorrecao, setMotivoCorrecao] = useState<string>("");
  const [reabrirContaPedida, setReabrirContaPedida] = useState<boolean>(false);
  const [enviando, setEnviando] = useState<boolean>(false);

  const pedidoIdRef = useRef<string>(gerarNovoPedidoIdSs());

  useEffect(() => {
    if (!isOpen || !scannerAtivo) {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => {
            scannerRef.current?.clear();
            scannerRef.current = null;
          })
          .catch(() => {});
      }
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const qr = new Html5Qrcode(leitorQrId, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        scannerRef.current = qr;
        await qr.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 }, aspectRatio: 1.0 },
          (decoded) => {
            const parsed = decodificarPrefixoComandaQr(decoded);
            if (!parsed.valido || !parsed.restauranteId || !parsed.mesa || !parsed.clienteId) {
              setErroScanner("QR inválido. Leia o QR da Comanda Self-Service no celular do cliente.");
              return;
            }
            if (parsed.restauranteId !== restauranteId) {
              setErroScanner("Este QR Code pertence a outro estabelecimento.");
              return;
            }
            setQrComandaLido({
              codigo: decoded.trim(),
              mesa: parsed.mesa,
              clienteId: parsed.clienteId,
            });
            setMesaSelecionadaNum(parsed.mesa);
            setClienteIdSel(parsed.clienteId);
            setErroScanner(null);
            setScannerAtivo(false);
          },
          () => {}
        );
      } catch (err) {
        setErroScanner(err instanceof Error ? err.message : "Não foi possível abrir a câmera.");
        setScannerAtivo(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => {
            scannerRef.current?.clear();
            scannerRef.current = null;
          })
          .catch(() => {});
      }
    };
  }, [isOpen, scannerAtivo, restauranteId]);

  const mesaAtual = useMemo(
    () => mesas.find((m) => m.numero === mesaSelecionadaNum) || null,
    [mesas, mesaSelecionadaNum]
  );

  const comandaSelecionada = useMemo(() => {
    const alvoCid = qrComandaLido?.clienteId || clienteIdSel;
    if (!mesaAtual || !alvoCid) return null;
    return mesaAtual.comandas.find((c) => c.id === alvoCid) || null;
  }, [mesaAtual, qrComandaLido, clienteIdSel]);

  const statusComandaDestino =
    comandaSelecionada?.status || destinoInicial?.comandaStatus || undefined;
  const comandaEmContaPedida = statusComandaDestino === "conta_pedida";

  const preview = useMemo(() => {
    const pesoBrutoNum = Math.round(Number(pesoBrutoInput) || 0);
    const taraManualNum = Math.round(Number(taraManualInput) || 0);
    return calcularPreviewSelfService(configSelfService, {
      modalidade,
      pesoBrutoG: pesoBrutoNum,
      taraG: taraRecipienteId ? undefined : taraManualNum,
      taraRecipienteId: taraRecipienteId || undefined,
      quantidade,
    });
  }, [configSelfService, modalidade, pesoBrutoInput, taraRecipienteId, taraManualInput, quantidade]);

  const clienteDestinoValido = Boolean(
    qrComandaLido?.codigo ||
      clienteIdSel ||
      novoClienteNome.trim().length >= 2
  );
  const motivoCorrecaoValido = !correcaoInicial || motivoCorrecao.trim().length >= 3;
  const podeEnviar =
    preview.valido &&
    clienteDestinoValido &&
    motivoCorrecaoValido &&
    (!comandaEmContaPedida || reabrirContaPedida) &&
    !enviando;

  const confirmarLancamento = async (manterAbertoParaOutro: boolean) => {
    if (!podeEnviar) return;

    const cidFinal =
      qrComandaLido?.clienteId ||
      clienteIdSel ||
      `sscli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

    setEnviando(true);
    try {
      const resp = await lancarConsumoSelfServiceFirestore({
        restauranteId,
        pedidoId: pedidoIdRef.current,
        comandaQrCodigo: qrComandaLido?.codigo,
        mesa: qrComandaLido?.mesa || mesaSelecionadaNum,
        clienteId: cidFinal,
        nomeCliente: comandaSelecionada?.nomeCliente || novoClienteNome.trim() || "Cliente",
        modalidade,
        ...(modalidade === "peso"
          ? {
              pesoBrutoG: Math.round(Number(pesoBrutoInput) || 0),
              ...(taraRecipienteId
                ? { taraRecipienteId }
                : { taraG: Math.round(Number(taraManualInput) || 0) }),
            }
          : { quantidade }),
        valorEsperadoCentavos: preview.valorCentavos,
        observacao: observacao.trim() || undefined,
        operadorNome,
        ...(correcaoInicial
          ? {
              corrigindoPedidoId: correcaoInicial.pedidoId,
              motivoCorrecao: motivoCorrecao.trim(),
            }
          : {}),
        reabrirSeContaPedida: comandaEmContaPedida ? reabrirContaPedida : undefined,
      });

      notificarToast(
        `${correcaoInicial ? "Correção registrada" : "Consumo lançado"}: ${resp.valorLancado.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })} (Comanda: ${resp.subtotalComanda.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })})`,
        "sucesso"
      );

      pedidoIdRef.current = gerarNovoPedidoIdSs();
      setReabrirContaPedida(false);
      if (manterAbertoParaOutro && !correcaoInicial) {
        if (!qrComandaLido && !clienteIdSel) {
          setClienteIdSel(cidFinal);
        }
        setPesoBrutoInput("");
        setQuantidade(1);
        setObservacao("");
      } else {
        onClose();
      }
    } catch (err) {
      notificarToast(
        traduzirErroUsuario(err, "Não foi possível lançar o consumo self-service."),
        "erro"
      );
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[95vw] max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl bg-card border-border text-card-foreground p-5 sm:p-6 space-y-4 shadow-2xl">
        <DialogHeader className="pr-10 border-b border-border pb-3">
          <DialogTitle className="text-lg font-black text-foreground flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#54236F]" />
            <span>
              {correcaoInicial ? "Corrigir Lançamento Self-Service" : "Conferência Self-Service"}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Leia o QR da comanda do cliente ou selecione a mesa e confirme peso/modalidade em 2 toques.
          </DialogDescription>
        </DialogHeader>

        {/* IDENTIFICAÇÃO DA COMANDA */}
        {!correcaoInicial && (
          <div className="space-y-3 p-3.5 rounded-2xl bg-muted/30 border border-border">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                1. Identificar Comanda
              </span>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={modoIdentificacao === "qr" ? "default" : "outline"}
                  onClick={() => {
                    setModoIdentificacao("qr");
                    setScannerAtivo(true);
                  }}
                  className="h-8 text-xs font-bold rounded-lg"
                >
                  <Camera className="w-3.5 h-3.5 mr-1" />
                  Ler QR Cliente
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={modoIdentificacao === "manual" ? "default" : "outline"}
                  onClick={() => {
                    setModoIdentificacao("manual");
                    setScannerAtivo(false);
                  }}
                  className="h-8 text-xs font-bold rounded-lg"
                >
                  Selecionar Mesa
                </Button>
              </div>
            </div>

            {qrComandaLido ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-950 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    QR validado: Mesa {qrComandaLido.mesa}
                    {comandaSelecionada?.nomeCliente ? ` • ${comandaSelecionada.nomeCliente}` : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setQrComandaLido(null)}
                  className="text-[11px] font-bold text-emerald-900 underline"
                >
                  Trocar
                </button>
              </div>
            ) : modoIdentificacao === "qr" ? (
              <div className="space-y-2">
                <div
                  id={leitorQrId}
                  className="w-full min-h-[200px] rounded-xl overflow-hidden bg-black/5 border border-border"
                />
                {erroScanner && (
                  <p className="text-xs text-destructive font-semibold">{erroScanner}</p>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Mesa
                    </label>
                    <select
                      value={mesaSelecionadaNum}
                      onChange={(e) => {
                        setMesaSelecionadaNum(Number(e.target.value));
                        setClienteIdSel("");
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-input bg-background text-xs font-bold text-foreground"
                    >
                      {mesas.map((m) => (
                        <option key={m.numero} value={m.numero}>
                          Mesa {m.numero} {m.comandas.length > 0 ? `(${m.comandas.length} aberta)` : "(livre)"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Comanda / Cliente
                    </label>
                    <select
                      value={clienteIdSel}
                      onChange={(e) => setClienteIdSel(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-input bg-background text-xs font-bold text-foreground"
                    >
                      <option value="">+ Abrir nova comanda</option>
                      {clienteIdSel && !(mesaAtual?.comandas || []).some((c) => c.id === clienteIdSel) && (
                        <option value={clienteIdSel}>
                          {novoClienteNome.trim() || "Comanda ativa"}
                        </option>
                      )}
                      {(mesaAtual?.comandas || [])
                        .filter((c) => c.status !== "pago")
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nomeCliente} ({c.subtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                {!clienteIdSel && (
                  <Input
                    value={novoClienteNome}
                    onChange={(e) => setNovoClienteNome(e.target.value)}
                    placeholder="Nome do cliente para nova comanda *"
                    className="h-10 rounded-xl text-xs bg-background"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* MODALIDADE E PESAGEM */}
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {configSelfService.modalidadesAtivas.map((mod) => (
              <button
                key={mod}
                type="button"
                onClick={() => setModalidade(mod)}
                className={`min-h-10 px-3.5 rounded-xl text-xs font-bold border transition-all ${
                  modalidade === mod
                    ? "bg-[#54236F] text-white border-[#54236F]"
                    : "bg-card text-foreground border-border hover:bg-muted"
                }`}
              >
                {mod === "peso"
                  ? `Por Peso (${configSelfService.precoKg.toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}/kg)`
                  : mod === "preco_fixo"
                    ? `Preço Fixo (${configSelfService.precoFixo.toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })})`
                    : `Unidade (${configSelfService.precoUnidade.toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })})`}
              </button>
            ))}
          </div>

          {modalidade === "peso" ? (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Peso Bruto na Balança (em gramas) *
                </label>
                <Input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="50000"
                  value={pesoBrutoInput}
                  onChange={(e) => setPesoBrutoInput(e.target.value)}
                  placeholder="Ex.: 450"
                  className="h-12 text-lg font-black rounded-xl tabular-nums"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-bold text-muted-foreground block">
                  Descontar Tara do Recipiente
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTaraRecipienteId("");
                      setTaraManualInput("0");
                    }}
                    className={`min-h-9 px-3 rounded-lg text-xs font-bold border ${
                      !taraRecipienteId && Number(taraManualInput) === 0
                        ? "bg-purple-100 border-[#54236F] text-[#54236F]"
                        : "bg-background border-border text-foreground"
                    }`}
                  >
                    Sem tara (0g)
                  </button>
                  {configSelfService.tarasRecipientes.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTaraRecipienteId(t.id)}
                      className={`min-h-9 px-3 rounded-lg text-xs font-bold border ${
                        taraRecipienteId === t.id
                          ? "bg-purple-100 border-[#54236F] text-[#54236F]"
                          : "bg-background border-border text-foreground"
                      }`}
                    >
                      {t.nome} ({t.taraGramas}g)
                    </button>
                  ))}
                </div>
                {!taraRecipienteId && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-xs text-muted-foreground font-semibold">Tara manual (g):</span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="2000"
                      value={taraManualInput}
                      onChange={(e) => setTaraManualInput(e.target.value)}
                      className="h-9 w-24 rounded-lg text-xs tabular-nums"
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-muted/30 border border-border">
              <span className="text-xs font-bold text-foreground">Quantidade</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                  className="size-10 rounded-xl border border-border bg-card flex items-center justify-center"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center font-black text-base tabular-nums">{quantidade}</span>
                <button
                  type="button"
                  onClick={() =>
                    setQuantidade((q) =>
                      Math.min(modalidade === "preco_fixo" ? 50 : 99, q + 1)
                    )
                  }
                  className="size-10 rounded-xl border border-border bg-card flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* PREVIEW CALCULADO */}
          <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-between gap-2">
            <div className="text-xs">
              {preview.valido ? (
                <>
                  <span className="font-bold text-[#54236F] block">{preview.nomeItem}</span>
                  {preview.taraG !== undefined && preview.taraG > 0 && (
                    <span className="text-purple-900">
                      Tara descontada: {preview.taraG}g{preview.taraRecipienteNome ? ` (${preview.taraRecipienteNome})` : ""}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-amber-900 font-semibold">{preview.erro}</span>
              )}
            </div>
            <span className="text-xl font-black text-[#54236F] tabular-nums">
              {preview.valorReais.toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}
            </span>
          </div>

          {correcaoInicial && (
            <div className="space-y-1 p-3 rounded-xl bg-amber-50 border border-amber-300">
              <label className="text-xs font-bold text-amber-950 block">
                Motivo da correção (obrigatório para auditoria) *
              </label>
              <Input
                value={motivoCorrecao}
                onChange={(e) => setMotivoCorrecao(e.target.value)}
                placeholder="Ex.: Tara errada do copo / re-pesagem"
                className="h-10 rounded-xl bg-white text-xs"
              />
            </div>
          )}

          <Input
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            placeholder="Observação opcional"
            className="h-10 rounded-xl text-xs"
          />

          {comandaEmContaPedida && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={reabrirContaPedida}
                onChange={(e) => setReabrirContaPedida(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-semibold">
                Esta comanda já solicitou fechamento (<AlertTriangle className="inline w-3 h-3" /> conta pedida). Confirmo reabertura controlada para lançar consumo adicional.
              </span>
            </label>
          )}
        </div>

        {/* BOTÕES DE CONFIRMAÇÃO */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
          {!correcaoInicial && (
            <Button
              type="button"
              variant="outline"
              disabled={!podeEnviar}
              onClick={() => void confirmarLancamento(true)}
              className="flex-1 min-h-11 rounded-xl text-xs font-bold"
            >
              Confirmar e Pesar Outro
            </Button>
          )}
          <Button
            type="button"
            disabled={!podeEnviar}
            onClick={() => void confirmarLancamento(false)}
            className="flex-1 min-h-11 rounded-xl bg-[#54236F] hover:bg-[#431b59] text-white font-bold text-xs flex items-center justify-center gap-2"
          >
            {enviando ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Registrando...</span>
              </>
            ) : (
              <>
                <QrCode className="w-4 h-4" />
                <span>{correcaoInicial ? "Confirmar Correção" : "Confirmar Lançamento"}</span>
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
