const formatadorBRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

/**
 * Formata valores numéricos em Reais (BRL) usando um singleton Intl.NumberFormat.
 */
export function formatarMoedaBRL(valor: number | null | undefined): string {
  const num = Number(valor);
  return formatadorBRL.format(Number.isFinite(num) ? num : 0);
}

/**
 * Sanitiza uma célula de texto para exportação CSV:
 * - Escapa aspas duplas (RFC 4180)
 * - Neutraliza injeção de fórmulas em planilhas (=, +, -, @, tab, CR no início)
 */
export function sanitizarCelulaCSV(valor: unknown): string {
  const texto = String(valor ?? "");
  const seguro = /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
  return `"${seguro.replace(/"/g, '""')}"`;
}

const ROTULOS_PAGAMENTO: Record<string, string> = {
  pix: "Pix",
  cartao_garcom: "Cartão (no salão)",
  dinheiro_garcom: "Dinheiro (no salão)",
  cartao_balcao: "Cartão (no balcão)",
  dinheiro_balcao: "Dinheiro (no balcão)",
  cartao: "Cartão",
  dinheiro: "Dinheiro",
  debito: "Cartão de Débito",
  credito: "Cartão de Crédito",
};

/**
 * Converte identificadores internos de pagamento para rótulos naturais em pt-BR.
 */
export function formatarMetodoPagamento(metodo?: string | null): string {
  const chave = String(metodo || "").trim().toLowerCase();
  if (!chave) return "Confirmado";
  return ROTULOS_PAGAMENTO[chave] || "Confirmado";
}

/**
 * Converte erros técnicos/Firebase/inglês em mensagens claras para o usuário final.
 */
export function traduzirErroUsuario(err: unknown, fallback: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message?: unknown }).message || "")
        : typeof err === "string"
          ? err
          : "";
  const limpo = raw.replace(/\s*\(?(?:functions|auth|firestore|storage)\/[a-z0-9-]+\)?/gi, "").trim();
  if (!limpo) return fallback;
  if (
    /^(firebase|permission[_ -]?denied|missing or insufficient permissions|failed to fetch|networkerror|internal|notallowederror|notfounderror|aborted|unauthenticated)/i.test(
      limpo
    ) ||
    /firebaseerror|firestore|security rules|err_connection/i.test(limpo)
  ) {
    return fallback;
  }
  return limpo;
}
