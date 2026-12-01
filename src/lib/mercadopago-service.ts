// Wrappers cliente para as Cloud Functions de pagamento.
// Nenhum Access Token do Mercado Pago ou escrita financeira é executada no navegador.

import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

export interface PreferenciaMercadoPagoResult {
  sucesso: boolean;
  attemptId?: string;
  preferenceId?: string;
  initPoint?: string;
  sandboxInitPoint?: string | null;
}

export interface ConfirmacaoPagamentoProResult {
  sucesso: boolean;
  status: string;
  idempotente?: boolean;
  novaDataExpiracao?: string;
}

export async function criarPreferenciaMercadoPago(params: {
  restauranteId: string;
  planoId: "pro_mensal" | "pro_semestral" | "essencial_mensal_v1" | "pro_mensal_v2";
}): Promise<PreferenciaMercadoPagoResult> {
  const callable = httpsCallable<
    { restauranteId: string; planoId: "pro_mensal" | "pro_semestral" | "essencial_mensal_v1" | "pro_mensal_v2" },
    PreferenciaMercadoPagoResult
  >(functions, "criarPreferenciaProBackend");
  const result = await callable(params);
  return result.data;
}

export async function confirmarPagamentoProBackend(params: {
  attemptId: string;
  paymentId?: string;
}): Promise<ConfirmacaoPagamentoProResult> {
  const callable = httpsCallable<
    { attemptId: string; paymentId?: string },
    ConfirmacaoPagamentoProResult
  >(functions, "confirmarPagamentoProBackend");
  const result = await callable(params);
  return result.data;
}
