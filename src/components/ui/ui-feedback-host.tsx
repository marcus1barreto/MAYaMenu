"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import {
  assinarConfirmacoes,
  assinarToasts,
  type PedidoConfirmacao,
  type ToastItem,
} from "@/lib/feedback-ui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const ESTILOS_TOAST: Record<
  ToastItem["tipo"],
  { container: string; icone: React.ReactNode }
> = {
  sucesso: {
    container: "bg-emerald-50 border-emerald-300 text-emerald-900",
    icone: <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />,
  },
  erro: {
    container: "bg-red-50 border-red-300 text-red-900",
    icone: <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />,
  },
  aviso: {
    container: "bg-amber-50 border-amber-300 text-amber-950",
    icone: <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />,
  },
  info: {
    container: "bg-card border-border text-foreground",
    icone: <Info className="w-4 h-4 text-neutral-700 shrink-0 mt-0.5" />,
  },
};

export function UiFeedbackHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [filaConfirmacoes, setFilaConfirmacoes] = useState<PedidoConfirmacao[]>([]);

  useEffect(() => {
    const unsubToast = assinarToasts((novo) => {
      setToasts((prev) => [...prev.slice(-3), novo]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== novo.id));
      }, novo.duracaoMs);
    });

    const unsubConfirm = assinarConfirmacoes((pedido) => {
      setFilaConfirmacoes((prev) => [...prev, pedido]);
    });

    return () => {
      unsubToast();
      unsubConfirm();
    };
  }, []);

  const confirmacaoAtual = filaConfirmacoes[0] || null;

  const responderConfirmacao = (valor: boolean) => {
    if (!confirmacaoAtual) return;
    const atual = confirmacaoAtual;
    setFilaConfirmacoes((prev) => prev.slice(1));
    atual.resolver(valor);
  };

  return (
    <>
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-4 right-4 left-4 sm:left-auto sm:w-full sm:max-w-sm z-[120] flex flex-col gap-2 pointer-events-none"
        >
          {toasts.map((toast) => {
            const estilo = ESTILOS_TOAST[toast.tipo];
            return (
              <div
                key={toast.id}
                role={toast.tipo === "erro" ? "alert" : "status"}
                className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 shadow-lg text-sm font-medium leading-snug ${estilo.container}`}
              >
                {estilo.icone}
                <p className="flex-1 min-w-0 break-words">{toast.mensagem}</p>
                <button
                  type="button"
                  onClick={() =>
                    setToasts((prev) => prev.filter((t) => t.id !== toast.id))
                  }
                  aria-label="Fechar aviso"
                  className="-m-1.5 p-2 rounded-lg text-current/70 hover:text-current hover:bg-black/5 shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <AlertDialog
        open={Boolean(confirmacaoAtual)}
        onOpenChange={(open) => {
          if (!open && confirmacaoAtual) {
            responderConfirmacao(false);
          }
        }}
      >
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmacaoAtual?.titulo || "Confirmar ação"}
            </AlertDialogTitle>
            {confirmacaoAtual?.descricao && (
              <AlertDialogDescription className="whitespace-pre-line">
                {confirmacaoAtual.descricao}
              </AlertDialogDescription>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => responderConfirmacao(false)}>
              {confirmacaoAtual?.textoCancelar || "Cancelar"}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => responderConfirmacao(true)}
              className={
                confirmacaoAtual?.destrutivo
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              }
            >
              {confirmacaoAtual?.textoConfirmar || "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
