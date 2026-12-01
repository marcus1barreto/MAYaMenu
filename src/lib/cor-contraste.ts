// src/lib/cor-contraste.ts
// Utilitário WCAG 2.1 para garantir contraste mínimo >= 4.5:1 em CTAs que usam corPrimaria do lojista.

export const COR_PRIMARIA_PADRAO = "#E11D48";

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const BRANCO: Rgb = { r: 255, g: 255, b: 255 };
const ESCURO: Rgb = { r: 17, g: 24, b: 39 }; // #111827

export function parseHexParaRgb(hex?: string | null): Rgb {
  const bruto = (hex || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(bruto)) {
    return {
      r: parseInt(bruto[0] + bruto[0], 16),
      g: parseInt(bruto[1] + bruto[1], 16),
      b: parseInt(bruto[2] + bruto[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(bruto)) {
    return {
      r: parseInt(bruto.slice(0, 2), 16),
      g: parseInt(bruto.slice(2, 4), 16),
      b: parseInt(bruto.slice(4, 6), 16),
    };
  }
  return { r: 225, g: 29, b: 72 }; // #E11D48
}

function rgbParaHex({ r, g, b }: Rgb): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function canalLinear(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminanciaRelativa(rgb: Rgb): number {
  return (
    0.2126 * canalLinear(rgb.r) +
    0.7152 * canalLinear(rgb.g) +
    0.0722 * canalLinear(rgb.b)
  );
}

export function razaoContraste(rgb1: Rgb, rgb2: Rgb): number {
  const l1 = luminanciaRelativa(rgb1);
  const l2 = luminanciaRelativa(rgb2);
  const maior = Math.max(l1, l2);
  const menor = Math.min(l1, l2);
  return (maior + 0.05) / (menor + 0.05);
}

export interface ResultadoCorPrimaria {
  bg: string;
  text: "#FFFFFF" | "#111827";
  contrast: number;
}

/**
 * Resolve o preenchimento e a cor de texto para um botão primário de marca
 * garantindo contraste mínimo WCAG AA (>= 4.5:1) para qualquer hex arbitrário.
 */
export function resolverContrasteCorPrimaria(
  hex?: string | null
): ResultadoCorPrimaria {
  const baseRgb = parseHexParaRgb(hex);
  const contrasteBranco = razaoContraste(baseRgb, BRANCO);

  if (contrasteBranco >= 4.5) {
    return {
      bg: rgbParaHex(baseRgb),
      text: "#FFFFFF",
      contrast: Number(contrasteBranco.toFixed(2)),
    };
  }

  const contrasteEscuro = razaoContraste(baseRgb, ESCURO);
  if (contrasteEscuro >= 4.5) {
    return {
      bg: rgbParaHex(baseRgb),
      text: "#111827",
      contrast: Number(contrasteEscuro.toFixed(2)),
    };
  }

  // Faixa intermediária rara onde tanto branco quanto #111827 ficam entre 4.2 e 4.49:
  // escurece levemente até atingir >= 4.5:1 com texto branco preservando o matiz.
  let fator = 0.94;
  let ajustado = baseRgb;
  let contrasteAtual = contrasteBranco;
  while (contrasteAtual < 4.5 && fator >= 0.4) {
    ajustado = {
      r: baseRgb.r * fator,
      g: baseRgb.g * fator,
      b: baseRgb.b * fator,
    };
    contrasteAtual = razaoContraste(ajustado, BRANCO);
    fator -= 0.04;
  }

  return {
    bg: rgbParaHex(ajustado),
    text: "#FFFFFF",
    contrast: Number(contrasteAtual.toFixed(2)),
  };
}
