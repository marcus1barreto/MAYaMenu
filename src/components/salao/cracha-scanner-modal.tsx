"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Loader2, QrCode } from "lucide-react";

export interface CrachaPayload {
  tipo?: string;
  restauranteId?: string;
  crachaToken: string;
  membroId?: string;
  nome?: string;
}

interface CrachaScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCrachaLido: (cracha: CrachaPayload) => void;
}

export function CrachaScannerModal({ isOpen, onClose, onCrachaLido }: CrachaScannerModalProps) {
  const [iniciando, setIniciando] = useState(false);
  const [erroCamera, setErroCamera] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const parandoRef = useRef(false);
  const jaLidoRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onCrachaLidoRef = useRef(onCrachaLido);
  const leitorId = "cracha-qr-reader-container";

  useEffect(() => {
    onCloseRef.current = onClose;
    onCrachaLidoRef.current = onCrachaLido;
  }, [onClose, onCrachaLido]);

  const pararScannerComSeguranca = useCallback(async () => {
    if (parandoRef.current) return;
    parandoRef.current = true;
    try {
      const inst = scannerRef.current;
      scannerRef.current = null;
      if (inst) {
        try {
          if (inst.isScanning) {
            await inst.stop();
          }
        } catch {
          // Ignora erro se já estava parado
        }
        try {
          inst.clear();
        } catch {
          // Ignora erro se o nó DOM já foi desmontado
        }
      }

      // Garante liberação imediata das tracks da câmera traseira no Android Chrome
      if (typeof document !== "undefined") {
        const container = document.getElementById(leitorId);
        const videos = container?.querySelectorAll("video") || [];
        videos.forEach((video) => {
          const stream = video.srcObject as MediaStream | null;
          if (stream) {
            stream.getTracks().forEach((track) => {
              try {
                track.stop();
              } catch {
                // Ignora
              }
            });
            video.srcObject = null;
          }
        });
      }
    } finally {
      parandoRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      jaLidoRef.current = false;
      void pararScannerComSeguranca();
      setErroCamera(null);
      return;
    }

    jaLidoRef.current = false;
    setIniciando(true);
    setErroCamera(null);

    let cancelado = false;

    const processarLeitura = async (decodedText: string) => {
      if (jaLidoRef.current || cancelado) return;

      let payload: CrachaPayload | null = null;
      try {
        const textoLimpo = decodedText.trim();
        if (textoLimpo.startsWith("{")) {
          const parsed = JSON.parse(textoLimpo) as Partial<CrachaPayload> & {
            token?: string;
            uid?: string;
          };
          const tokenExtraido =
            typeof parsed.crachaToken === "string" && parsed.crachaToken.trim().length >= 8
              ? parsed.crachaToken.trim()
              : typeof parsed.token === "string" && parsed.token.trim().length >= 8
                ? parsed.token.trim()
                : "";

          if (tokenExtraido) {
            payload = {
              tipo: parsed.tipo,
              restauranteId: parsed.restauranteId,
              crachaToken: tokenExtraido,
              membroId: parsed.membroId || parsed.uid,
              nome: parsed.nome,
            };
          }
        } else if (textoLimpo.startsWith("http://") || textoLimpo.startsWith("https://")) {
          setErroCamera(
            "Este é um link/QR de setor (leia pela câmera normal do celular). Aqui, aponte para o Crachá individual do colaborador."
          );
          return;
        } else if (textoLimpo.length >= 16) {
          payload = { crachaToken: textoLimpo };
        }
      } catch {
        setErroCamera("Formato de QR Code inválido.");
        return;
      }

      if (!payload) {
        setErroCamera("QR Code lido não é um crachá de colaborador válido.");
        return;
      }

      jaLidoRef.current = true;
      // Para e libera 100% a câmera ANTES de desmontar o modal para evitar crash do renderer no Android Chrome
      await pararScannerComSeguranca();
      if (cancelado) return;
      onCloseRef.current();
      onCrachaLidoRef.current(payload);
    };

    const timer = setTimeout(async () => {
      if (cancelado) return;
      try {
        const html5Qr = new Html5Qrcode(leitorId, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        scannerRef.current = html5Qr;

        const configLeitor = {
          fps: 8,
          qrbox: { width: 220, height: 220 },
          aspectRatio: 1.0,
        };

        try {
          await html5Qr.start(
            { facingMode: "environment" },
            configLeitor,
            (decodedText) => {
              void processarLeitura(decodedText);
            },
            () => {}
          );
        } catch {
          if (cancelado || !scannerRef.current) return;
          await html5Qr.start(
            { facingMode: "user" },
            configLeitor,
            (decodedText) => {
              void processarLeitura(decodedText);
            },
            () => {}
          );
        }

        if (!cancelado) {
          setIniciando(false);
        }
      } catch (err: unknown) {
        if (cancelado) return;
        const msg =
          err instanceof Error && err.message.toLowerCase().includes("permission")
            ? "Permissão da câmera negada. Libere o acesso à câmera no navegador e tente novamente."
            : "Não foi possível acessar a câmera deste dispositivo.";
        setErroCamera(msg);
        setIniciando(false);
      }
    }, 300);

    return () => {
      cancelado = true;
      clearTimeout(timer);
      void pararScannerComSeguranca();
    };
  }, [isOpen, tentativa, pararScannerComSeguranca]);

  const handleFechar = async () => {
    await pararScannerComSeguranca();
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && void handleFechar()}>
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto p-6 bg-card text-foreground rounded-3xl border border-border shadow-2xl">
        <DialogHeader className="flex flex-row items-center justify-between pb-3 pr-10 border-b border-border">
          <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <QrCode className="w-5 h-5 text-[#1456a0]" />
            <span>Aponte o Crachá na Câmera</span>
          </DialogTitle>
        </DialogHeader>

        <div className="py-2 space-y-4">
          <p className="text-xs text-muted-foreground text-center">
            Aproxime o QR Code do seu crachá para login instantâneo.
          </p>

          <div className="relative w-full aspect-square bg-neutral-950 rounded-2xl overflow-hidden border border-border flex items-center justify-center">
            <div id={leitorId} className="w-full h-full" />

            {iniciando && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-neutral-950/85 backdrop-blur-xs gap-3">
                <Loader2 className="w-8 h-8 text-[#2874c7] animate-spin" />
                <span className="text-xs font-semibold text-neutral-200">Iniciando câmera...</span>
              </div>
            )}

            {erroCamera && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-5 bg-card/95 text-center gap-3">
                <AlertTriangle className="w-8 h-8 text-amber-700" />
                <p className="text-sm font-medium text-red-700 max-w-xs">{erroCamera}</p>
                <Button
                  type="button"
                  onClick={() => {
                    setErroCamera(null);
                    setIniciando(true);
                    setTentativa((t) => t + 1);
                  }}
                  className="h-11 px-5 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white text-xs font-bold"
                >
                  Tentar Novamente
                </Button>
              </div>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => void handleFechar()}
            className="w-full h-11 rounded-xl text-xs font-bold"
          >
            Cancelar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
