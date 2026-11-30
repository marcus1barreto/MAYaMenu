/**
 * Utilitários puros de normalização de texto e geração de slugs.
 * Sem dependências de domínio operacional.
 */

export function normalizarTextoSemAcentos(texto: string): string {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function normalizarTextoBusca(texto: string): string {
  return normalizarTextoSemAcentos(texto).toLowerCase().trim();
}

export function slugifyTexto(texto: string, limite = 80): string {
  return normalizarTextoSemAcentos(texto)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, limite);
}
