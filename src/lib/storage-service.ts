// src/lib/storage-service.ts
// Gerenciamento e upload de imagens leves no Firebase Storage para o MAYaMenu
// Diretriz: Circular Política de Imagens e Cache (<= 800x800 px, WebP/JPEG comprimido, Cache-Control imutável).

import { b2bStorage, storage } from "@/lib/firebase";
import {
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from "firebase/storage";

export const POLITICA_IMAGEM_OPERACIONAL = {
  maxDimensaoPrato: 800,
  maxDimensaoEquipe: 480,
  qualidadePadrao: 0.78,
  qualidadeCompacta: 0.66,
  tamanhoAlvoBytes: 120 * 1024, // ~120 KB alvo
  tamanhoMaximoSuaveBytes: 145 * 1024, // recompressão leve se ultrapassar ~145 KB
  cacheControlImutavel: "public, max-age=31536000, immutable",
} as const;

/**
 * Garante que apenas URLs hospedadas no Firebase Storage ou na Biblioteca Base
 * local do MAYaMenu sejam aceitas para cardápios (veta links externos frágeis).
 */
export function ehUrlImagemSeguraCardapio(url?: string | null): boolean {
  if (!url) return true;
  const limpa = url.trim();
  if (!limpa) return true;
  if (limpa.startsWith("/images/")) return true;

  try {
    const parsed = new URL(limpa);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "firebasestorage.googleapis.com" ||
        parsed.hostname === "storage.googleapis.com")
    );
  } catch {
    return false;
  }
}

/**
 * Redimensiona e comprime imagens no navegador antes do upload para o Firebase Storage.
 * Garante teto rígido de dimensões (<= maxDimensao px) mesmo quando o arquivo original
 * tem menos de 120 KB, convertendo preferencialmente para WebP/JPEG leve.
 */
async function otimizarImagemParaUpload(
  arquivo: File,
  maxDimensao: number = POLITICA_IMAGEM_OPERACIONAL.maxDimensaoPrato,
  qualidade: number = POLITICA_IMAGEM_OPERACIONAL.qualidadePadrao
): Promise<{ blob: Blob; contentType: string; extensao: string }> {
  const extensaoOriginal = arquivo.name.split(".").pop()?.toLowerCase() || "jpg";
  const extensaoSegura = ["jpg", "jpeg", "png", "webp", "gif", "avif"].includes(
    extensaoOriginal
  )
    ? extensaoOriginal
    : "jpg";

  if (
    typeof window === "undefined" ||
    !arquivo.type.startsWith("image/") ||
    arquivo.type === "image/gif"
  ) {
    return {
      blob: arquivo,
      contentType:
        arquivo.type ||
        `image/${extensaoSegura === "jpg" ? "jpeg" : extensaoSegura}`,
      extensao: extensaoSegura,
    };
  }

  try {
    const objectUrl = URL.createObjectURL(arquivo);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    const maiorLado = Math.max(img.width || 1, img.height || 1);
    const precisaRedimensionar = maiorLado > maxDimensao;

    // Só pula o canvas se já estiver dentro do teto de pixels, leve e em WebP/JPEG
    if (
      !precisaRedimensionar &&
      arquivo.size <= POLITICA_IMAGEM_OPERACIONAL.tamanhoAlvoBytes &&
      (arquivo.type === "image/webp" || arquivo.type === "image/jpeg")
    ) {
      return {
        blob: arquivo,
        contentType: arquivo.type,
        extensao: arquivo.type === "image/webp" ? "webp" : "jpg",
      };
    }

    const escala = Math.min(1, maxDimensao / maiorLado);
    const largura = Math.max(1, Math.round(img.width * escala));
    const altura = Math.max(1, Math.round(img.height * escala));

    const canvas = document.createElement("canvas");
    canvas.width = largura;
    canvas.height = altura;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        blob: arquivo,
        contentType: arquivo.type || "image/jpeg",
        extensao: extensaoSegura,
      };
    }

    ctx.drawImage(img, 0, 0, largura, altura);

    const gerarBlob = (mime: "image/webp" | "image/jpeg", q: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, q));

    let webpBlob = await gerarBlob("image/webp", qualidade);
    if (
      webpBlob &&
      webpBlob.size > POLITICA_IMAGEM_OPERACIONAL.tamanhoMaximoSuaveBytes
    ) {
      const webpCompacto = await gerarBlob(
        "image/webp",
        POLITICA_IMAGEM_OPERACIONAL.qualidadeCompacta
      );
      if (webpCompacto && webpCompacto.size > 0 && webpCompacto.size < webpBlob.size) {
        webpBlob = webpCompacto;
      }
    }

    if (
      webpBlob &&
      webpBlob.size > 0 &&
      (precisaRedimensionar || webpBlob.size <= arquivo.size)
    ) {
      return { blob: webpBlob, contentType: "image/webp", extensao: "webp" };
    }

    let jpegBlob = await gerarBlob("image/jpeg", qualidade);
    if (
      jpegBlob &&
      jpegBlob.size > POLITICA_IMAGEM_OPERACIONAL.tamanhoMaximoSuaveBytes
    ) {
      const jpegCompacto = await gerarBlob(
        "image/jpeg",
        POLITICA_IMAGEM_OPERACIONAL.qualidadeCompacta
      );
      if (jpegCompacto && jpegCompacto.size > 0 && jpegCompacto.size < jpegBlob.size) {
        jpegBlob = jpegCompacto;
      }
    }

    if (
      jpegBlob &&
      jpegBlob.size > 0 &&
      (precisaRedimensionar || jpegBlob.size <= arquivo.size)
    ) {
      return { blob: jpegBlob, contentType: "image/jpeg", extensao: "jpg" };
    }
  } catch {
    // Fallback seguro para o arquivo original se o navegador não suportar canvas
  }

  return {
    blob: arquivo,
    contentType: arquivo.type || "image/jpeg",
    extensao: extensaoSegura,
  };
}

/**
 * Faz upload da foto de perfil de um colaborador da equipe:
 * /restaurantes/{restauranteId}/equipe/{fileName}
 */
export async function uploadFotoEquipe(
  restauranteId: string,
  arquivo: File
): Promise<string> {
  if (!restauranteId) {
    throw new Error("restauranteId é obrigatório para fazer upload de foto de equipe.");
  }

  const otimizada = await otimizarImagemParaUpload(
    arquivo,
    POLITICA_IMAGEM_OPERACIONAL.maxDimensaoEquipe,
    POLITICA_IMAGEM_OPERACIONAL.qualidadePadrao
  );
  const nomeArquivo = `membro-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${otimizada.extensao}`;
  const caminhoStorage = `restaurantes/${restauranteId}/equipe/${nomeArquivo}`;
  const storageRef = ref(storage, caminhoStorage);

  const metadata = {
    contentType: otimizada.contentType,
    cacheControl: POLITICA_IMAGEM_OPERACIONAL.cacheControlImutavel,
    customMetadata: {
      restauranteId,
      uploadEm: new Date().toISOString(),
      politica: "operacional-480",
    },
  };

  const snapshot = await uploadBytes(storageRef, otimizada.blob, metadata);
  return await getDownloadURL(snapshot.ref);
}

/**
 * Faz upload da foto do prato para o Firebase Storage na pasta do restaurante:
 * /restaurantes/{restauranteId}/cardapio/{fileName}
 *
 * Utiliza timestamp + sufixo único + Cache-Control imutável para maximizar
 * o cache HTTP/CDN/PWA e eliminar tráfego repetido (egress).
 */
export async function uploadFotoPrato(
  restauranteId: string,
  arquivo: File
): Promise<string> {
  if (!restauranteId) {
    throw new Error("restauranteId é obrigatório para fazer upload de foto.");
  }

  const otimizada = await otimizarImagemParaUpload(
    arquivo,
    POLITICA_IMAGEM_OPERACIONAL.maxDimensaoPrato,
    POLITICA_IMAGEM_OPERACIONAL.qualidadePadrao
  );
  const nomeArquivo = `item-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${otimizada.extensao}`;
  const caminhoStorage = `restaurantes/${restauranteId}/cardapio/${nomeArquivo}`;
  const storageRef = ref(storage, caminhoStorage);

  const metadata = {
    contentType: otimizada.contentType,
    cacheControl: POLITICA_IMAGEM_OPERACIONAL.cacheControlImutavel,
    customMetadata: {
      restauranteId,
      uploadEm: new Date().toISOString(),
      politica: "operacional-800",
    },
  };

  const snapshot = await uploadBytes(storageRef, otimizada.blob, metadata);
  const downloadUrl = await getDownloadURL(snapshot.ref);

  return downloadUrl;
}

/**
 * Faz upload de foto oficial de produto no Catálogo Master B2B usando a sessão autenticada b2bAuth.
 * Segue estritamente a Circular (<= 800x800 px, WebP/JPEG comprimido, Cache-Control imutável).
 */
export async function uploadFotoCatalogoB2B(
  patrocinadorId: string,
  arquivo: File
): Promise<string> {
  if (!patrocinadorId) {
    throw new Error("patrocinadorId é obrigatório para enviar foto oficial.");
  }

  const otimizada = await otimizarImagemParaUpload(
    arquivo,
    POLITICA_IMAGEM_OPERACIONAL.maxDimensaoPrato,
    POLITICA_IMAGEM_OPERACIONAL.qualidadePadrao
  );
  const nomeArquivo = `item-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${otimizada.extensao}`;
  const caminhoStorage = `restaurantes/${patrocinadorId}/cardapio/${nomeArquivo}`;
  const storageRef = ref(b2bStorage, caminhoStorage);

  const metadata = {
    contentType: otimizada.contentType,
    cacheControl: POLITICA_IMAGEM_OPERACIONAL.cacheControlImutavel,
    customMetadata: {
      patrocinadorId,
      uploadEm: new Date().toISOString(),
      politica: "operacional-800-b2b",
    },
  };

  const snapshot = await uploadBytes(storageRef, otimizada.blob, metadata);
  return await getDownloadURL(snapshot.ref);
}

/**
 * Exclui a foto de um prato do Firebase Storage dada sua URL de download.
 * Não quebra caso a URL seja local (Biblioteca Base /images/...) ou inválida.
 */
export async function excluirFotoPrato(fotoUrl?: string): Promise<void> {
  if (!fotoUrl || !fotoUrl.startsWith("http")) return;

  // Só tenta excluir se for uma URL hospedada no Firebase Storage
  if (
    !fotoUrl.includes("firebasestorage.googleapis.com") &&
    !fotoUrl.includes("storage.googleapis.com")
  ) {
    return;
  }

  try {
    const fileRef = ref(storage, fotoUrl);
    await deleteObject(fileRef);
  } catch (error) {
    console.warn("Aviso ao tentar excluir foto antiga do Storage:", error);
  }
}
