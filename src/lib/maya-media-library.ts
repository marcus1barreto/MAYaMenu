// src/lib/maya-media-library.ts
// Biblioteca Base MAYaMenu — Acervo próprio compartilhado por referência
// Diretriz (Circular de Imagens): imagens leves <= 800x800 px em WebP comprimido,
// hospedadas localmente no domínio MAYaMenu (zero links externos frágeis).
// O upload da foto real do prato continua sendo a opção prioritária.

import {
  inferirCategoriaCanonica,
  type CategoriaCanonica,
} from "@/lib/taxonomia-canonica";

export interface FotoGaleriaMaya {
  id: string;
  titulo: string;
  categoria: string;
  categoriaCanonica: CategoriaCanonica;
  url: string;
  thumbnail: string;
  versao: string;
  tags: string[];
}

export const BIBLIOTECA_BASE_VERSAO = "v2-800";

export const MAYA_MEDIA_LIBRARY: FotoGaleriaMaya[] = [
  {
    id: "maya-burger-artesanal",
    titulo: "Lanche / Burger Artesanal",
    categoria: "Lanches",
    categoriaCanonica: "lanches",
    url: "/images/demo/hamburger.webp",
    thumbnail: "/images/demo/hamburger.webp",
    versao: BIBLIOTECA_BASE_VERSAO,
    tags: ["hambúrguer", "artesanal", "lanche", "carne", "cheddar"],
  },
  {
    id: "maya-pizza-napolitana",
    titulo: "Pizza Artesanal",
    categoria: "Pizzas",
    categoriaCanonica: "pizzas",
    url: "/images/demo/pizza.webp",
    thumbnail: "/images/demo/pizza.webp",
    versao: BIBLIOTECA_BASE_VERSAO,
    tags: ["pizza", "napolitana", "queijo", "manjericão", "italiana"],
  },
  {
    id: "maya-coquetel-tropical",
    titulo: "Bebidas & Drinks",
    categoria: "Bebidas",
    categoriaCanonica: "bebidas_alcoolicas",
    url: "/images/demo/coquetel.webp",
    thumbnail: "/images/demo/coquetel.webp",
    versao: BIBLIOTECA_BASE_VERSAO,
    tags: ["coquetel", "drink", "bebida", "gin", "suco", "refrigerante"],
  },
  {
    id: "maya-gelato-silvestre",
    titulo: "Sobremesas & Gelatos",
    categoria: "Sobremesas",
    categoriaCanonica: "sobremesas",
    url: "/images/demo/sorvete.webp",
    thumbnail: "/images/demo/sorvete.webp",
    versao: BIBLIOTECA_BASE_VERSAO,
    tags: ["sobremesa", "gelato", "sorvete", "doce", "pistache"],
  },
  {
    id: "maya-porcao-petisco",
    titulo: "Porções & Petiscos",
    categoria: "Porções",
    categoriaCanonica: "porcoes_petiscos",
    url: "/images/demo/hamburger.webp",
    thumbnail: "/images/demo/hamburger.webp",
    versao: BIBLIOTECA_BASE_VERSAO,
    tags: ["porção", "batata", "petisco", "bar", "aperitivo"],
  },
];

/**
 * Sugere uma imagem leve da Biblioteca Base MAYaMenu com base na categoria
 * ou nome do item, útil para acelerar o onboarding sem usar links externos.
 */
export function sugerirFotoBibliotecaBase(
  categoria?: string | null,
  nomeItem?: string | null
): FotoGaleriaMaya | null {
  const canonica = inferirCategoriaCanonica(categoria, nomeItem);
  const exata = MAYA_MEDIA_LIBRARY.find((f) => f.categoriaCanonica === canonica);
  if (exata) return exata;

  if (canonica === "bebidas_nao_alcoolicas") {
    return (
      MAYA_MEDIA_LIBRARY.find((f) => f.id === "maya-coquetel-tropical") || null
    );
  }
  return null;
}
