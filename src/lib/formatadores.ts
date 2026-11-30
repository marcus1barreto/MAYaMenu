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
