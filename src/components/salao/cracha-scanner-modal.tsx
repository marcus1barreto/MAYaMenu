"use client";

import { useEffect, useRef, useState } from "react";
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
  const [crachaSucesso, setCrachaSucesso] = useState<CrachaPayload | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const onCloseRef = useRef(onClose);
  const onCrachaLidoRef = useRef(onCrachaLido);
  const leitorId = "cracha-qr-reader-container";

  useEffect(() => {
    onCloseRef.current = onClose;
    onCrachaLidoRef.current = onCrachaLido;
  }, [onClose, onCrachaLido]);

  useEffect(() => {
    if (!isOpen) {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => {
            scannerRef.current?.clear();
            scannerRef.current = null;
          })
          .catch(() => {});
      }
      setCrachaSucesso(null);
      setErroCamera(null);
      return;
    }

    setIniciando(true);
    setErroCamera(null);
    setCrachaSucesso(null);

    const timer = setTimeout(async () => {
      try {
        const html5Qr = new Html5Qrcode(leitorId, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        scannerRef.current = html5Qr;

        await html5Qr.start(
          { facingMode: "environment" }, // câmera traseira por padrão para escanear crachá
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            try {
              let parsed: any = null;
              if (decodedText.startsWith("{")) {
                parsed = JSON.parse(decodedText);
              }
              if (parsed && parsed.crachaToken) {
                setCrachaSucesso(parsed);
                if (scannerRef.current) {
                  scannerRef.current.stop().catch(() => {});
                }
                onCrachaLidoRef.current(parsed);
                onCloseRef.current();
              } else if (decodedText.length >= 16) {
                // Token puro
                const payload: CrachaPayload = { crachaToken: decodedText };
                setCrachaSucesso(payload);
                if (scannerRef.current) {
                  scannerRef.current.stop().catch(() => {});
                }
                onCrachaLidoRef.current(payload);
                onCloseRef.current();
              } else {
                setErroCamera("QR Code lido não é um crachá de colaborador válido.");
              }
            } catch {
              setErroCamera("Formato de QR Code inválido.");
            }
          },
          () => {}
        );
        setIniciando(false);
      } catch (err: unknown) {
        // Tenta fallback com câmera frontal (ex: notebooks ou tablets sem câmera traseira)
        try {
          if (scannerRef.current) {
            await scannerRef.current.start(
              { facingMode: "user" },
              { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1.0 },
              (decodedText) => {
                try {
                  const parsed = decodedText.startsWith("{") ? JSON.parse(decodedText) : null;
                  const payload = parsed?.crachaToken ? parsed : { crachaToken: decodedText };
                  setCrachaSucesso(payload);
                  scannerRef.current?.stop().catch(() => {});
                  onCrachaLidoRef.current(payload);
                  onCloseRef.current();
                } catch {
                  setErroCamera("Formato inválido.");
                }
              },
              () => {}
            );
            setIniciando(false);
            return;
          }
        } catch {
          const msg =
            err instanceof Error && err.message.toLowerCase().includes("permission")
              ? "Permissão da câmera negada. Libere o acesso à câmera no navegador e tente novamente."
              : "Não foi possível acessar a câmera deste dispositivo.";
          setErroCamera(msg);
          setIniciando(false);
        }
      }
    }, 300);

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
  }, [isOpen, tentativa]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto p-6 bg-card text-foreground rounded-3xl border border-border shadow-2xl">
        <DialogHeader className="flex flex-row items-center justify-between pb-3 pr-10 border-b border-border">
          <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <QrCode className="w-5 h-5 text-primary" />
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
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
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
                  className="h-11 px-5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold"
                >
                  Tentar Novamente
                </Button>
              </div>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="w-full h-11 rounded-xl text-xs font-bold"
          >
            Cancelar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

