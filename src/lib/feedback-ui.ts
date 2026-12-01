// src/lib/feedback-ui.ts
// Barramento leve (zero dependências) para notificações toast e diálogos de confirmação acessíveis,
// substituindo window.alert() e window.confirm() bloqueantes em PWAs.

export type TipoToast = "info" | "sucesso" | "aviso" | "erro";

export interface ToastItem {
  id: string;
  mensagem: string;
  tipo: TipoToast;
  duracaoMs: number;
}

export interface OpcoesConfirmacao {
  titulo: string;
  descricao?: string;
  textoConfirmar?: string;
  textoCancelar?: string;
  destrutivo?: boolean;
}

export interface PedidoConfirmacao extends OpcoesConfirmacao {
  id: string;
  resolver: (confirmado: boolean) => void;
}

type ToastListener = (toast: ToastItem) => void;
type ConfirmListener = (pedido: PedidoConfirmacao) => void;

const toastListeners = new Set<ToastListener>();
const confirmListeners = new Set<ConfirmListener>();

export function assinarToasts(listener: ToastListener): () => void {
  toastListeners.add(listener);
  return () => {
    toastListeners.delete(listener);
  };
}

export function assinarConfirmacoes(listener: ConfirmListener): () => void {
  confirmListeners.add(listener);
  return () => {
    confirmListeners.delete(listener);
  };
}

export function notificarToast(
  mensagem: string,
  tipo: TipoToast = "info",
  duracaoMs = 4800
): void {
  const texto = String(mensagem || "").trim();
  if (!texto) return;

  if (toastListeners.size === 0) {
    if (typeof console !== "undefined") {
      console.warn("[MAYaMenu Toast]", texto);
    }
    return;
  }

  const item: ToastItem = {
    id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mensagem: texto,
    tipo,
    duracaoMs,
  };
  toastListeners.forEach((fn) => fn(item));
}

export function confirmarAcao(
  opcoes: string | OpcoesConfirmacao
): Promise<boolean> {
  const normalizado: OpcoesConfirmacao =
    typeof opcoes === "string"
      ? {
          titulo: "Confirmar ação",
          descricao: opcoes,
          textoConfirmar: "Confirmar",
          textoCancelar: "Cancelar",
        }
      : {
          textoConfirmar: "Confirmar",
          textoCancelar: "Cancelar",
          ...opcoes,
        };

  if (confirmListeners.size === 0) {
    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      return Promise.resolve(
        window.confirm(normalizado.descricao || normalizado.titulo)
      );
    }
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    const pedido: PedidoConfirmacao = {
      ...normalizado,
      id: `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      resolver: resolve,
    };
    const [primeiro] = Array.from(confirmListeners);
    primeiro(pedido);
  });
}
