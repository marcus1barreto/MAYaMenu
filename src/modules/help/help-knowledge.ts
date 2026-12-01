// src/modules/help/help-knowledge.ts
// Carregamento e ranking leve da base de conhecimento versionada (docs/help/*.md)
// sem banco vetorial pago.
// Regra de ouro: zero dependências de Mesa, Garçom ou Comanda.

import fs from "node:fs";
import path from "node:path";
import type { TenantModulos } from "@/types";
import { normalizarTextoSemAcentos } from "@/lib/text-utils";

export interface ArtigoHelp {
  id: string;
  titulo: string;
  rotas: string[];
  modulos: string[];
  palavrasChave: string[];
  conteudo: string;
}

const STOP_WORDS_PT = new Set([
  "a",
  "o",
  "as",
  "os",
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "no",
  "na",
  "nos",
  "nas",
  "para",
  "por",
  "com",
  "sem",
  "um",
  "uma",
  "uns",
  "umas",
  "que",
  "qual",
  "quais",
  "como",
  "onde",
  "quando",
  "meu",
  "minha",
  "meus",
  "seu",
  "sua",
  "isso",
  "este",
  "esta",
  "esse",
  "essa",
  "tem",
  "posso",
  "consigo",
  "fazer",
  "nao",
  "sim",
  "mais",
  "sobre",
  "entre",
  "pelo",
  "pela",
]);

const ARTIGOS_FALLBACK: ArtigoHelp[] = [
  {
    id: "visao-geral-mayamenu",
    titulo: "Visão Geral MAYaMenu",
    rotas: ["/"],
    modulos: ["cardapioDigital", "pedidosMesaKds", "importadorIa"],
    palavrasChave: ["free", "pro", "cardapio", "ia", "pix", "kds", "pin", "voucher"],
    conteudo:
      "# MAYaMenu\n- Free Trial: 30 dias grátis com acesso completo a todos os recursos Pro, sem fidelidade ou multa.\n- Plano Essencial: R$ 39,90/mês — cardápio digital PWA com QR Code, link para WhatsApp, categorias e itens ilimitados, identidade visual e suporte padrão.\n- Plano Pro: R$ 119,90/mês — inclui o Essencial, gestão de salão e mesas, terminal do garçom, KDS em tempo real, Pix dinâmico, impressão térmica USB e elegibilidade ao patrocínio B2B.\n- Free permanece apenas para concessões explícitas e contas legadas.\n- Tarifa Flexível: condições específicas devem ser consultadas com a equipe comercial.\n- Importador de Cardápio com IA em /admin/gerencial aceita fotos (JPG, PNG, WEBP) ou PDF até 8 MB com revisão humana obrigatória.\n- Impressoras térmicas USB 58mm/80mm ESC/POS via Chrome/Edge.\n- Para demandas comerciais, cobrança ou suporte humano, abra um ticket por e-mail em Falar com Especialista.",
  },
];

let cacheArtigos: { dir: string; artigos: ArtigoHelp[] } | null = null;

export function normalizarTextoBusca(texto: string): string {
  return normalizarTextoSemAcentos(texto)
    .toLowerCase()
    .replace(/[^a-z0-9/\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extrairTokensConsulta(texto: string): string[] {
  const normalizado = normalizarTextoBusca(texto);
  if (!normalizado) return [];
  return Array.from(
    new Set(
      normalizado
        .split(" ")
        .filter((tok) => tok.length >= 2 && !STOP_WORDS_PT.has(tok))
    )
  );
}

export function parsearArtigoMarkdown(
  nomeArquivo: string,
  bruto: string
): ArtigoHelp {
  const idPadrao = nomeArquivo.replace(/\.md$/i, "");
  const frontmatterMatch = bruto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);

  let id = idPadrao;
  let titulo = idPadrao;
  let rotas: string[] = [];
  let modulos: string[] = [];
  let palavrasChave: string[] = [];
  let conteudo = bruto.trim();

  if (frontmatterMatch) {
    const metaBloco = frontmatterMatch[1];
    conteudo = frontmatterMatch[2].trim();

    for (const linha of metaBloco.split(/\r?\n/)) {
      const idx = linha.indexOf(":");
      if (idx === -1) continue;
      const chave = linha.slice(0, idx).trim();
      const valor = linha.slice(idx + 1).trim();
      if (!valor) continue;

      if (chave === "id") id = valor;
      else if (chave === "titulo") titulo = valor;
      else if (chave === "rotas") {
        rotas = valor
          .split(",")
          .map((r) => r.trim().toLowerCase())
          .filter(Boolean);
      } else if (chave === "modulos") {
        modulos = valor
          .split(",")
          .map((m) => m.trim())
          .filter(Boolean);
      } else if (chave === "palavrasChave") {
        palavrasChave = valor
          .split(",")
          .map((k) => normalizarTextoBusca(k))
          .filter(Boolean);
      }
    }
  } else {
    const h1 = conteudo.match(/^#\s+(.+)$/m);
    if (h1?.[1]) titulo = h1[1].trim();
  }

  return { id, titulo, rotas, modulos, palavrasChave, conteudo };
}

export function carregarBaseConhecimentoHelp(dirCustomizado?: string): ArtigoHelp[] {
  const dir = dirCustomizado || path.join(process.cwd(), "docs", "help");
  if (!dirCustomizado && cacheArtigos && cacheArtigos.dir === dir) {
    return cacheArtigos.artigos;
  }

  try {
    // Escopo de rastreamento garantido por outputFileTracingIncludes em next.config.ts (./docs/help/**/*)
    if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
      return ARTIGOS_FALLBACK;
    }

    const arquivos = fs
      .readdirSync(/*turbopackIgnore: true*/ dir)
      .filter((f) => f.endsWith(".md"))
      .sort();

    const artigos: ArtigoHelp[] = [];
    for (const arquivo of arquivos) {
      const caminhoArquivo = path.join(/*turbopackIgnore: true*/ dir, arquivo);
      const raw = fs.readFileSync(/*turbopackIgnore: true*/ caminhoArquivo, "utf8");
      if (!raw.trim()) continue;
      artigos.push(parsearArtigoMarkdown(arquivo, raw));
    }

    const resultado = artigos.length > 0 ? artigos : ARTIGOS_FALLBACK;
    if (!dirCustomizado) {
      cacheArtigos = { dir, artigos: resultado };
    }
    return resultado;
  } catch {
    return ARTIGOS_FALLBACK;
  }
}

export function selecionarArtigosRelevantes(params: {
  pergunta: string;
  rotaAtual?: string;
  modulosAtivos?: Partial<TenantModulos>;
  limite?: number;
  artigos?: ArtigoHelp[];
}): ArtigoHelp[] {
  const artigos = params.artigos ?? carregarBaseConhecimentoHelp();
  const limite = Math.max(1, Math.min(params.limite ?? 3, 5));
  const rota = (params.rotaAtual || "/").split("?")[0].trim().toLowerCase();
  const tokens = extrairTokensConsulta(params.pergunta);
  const perguntaNorm = normalizarTextoBusca(params.pergunta);

  const ranqueados = artigos.map((artigo) => {
    let score = 0;

    // 1. Afinidade contextual com a rota atual do usuário
    for (const rotaArtigo of artigo.rotas) {
      if (rota === rotaArtigo) {
        score += 6;
      } else if (rotaArtigo !== "/" && rota.startsWith(rotaArtigo)) {
        score += 4;
      }
    }

    // 2. Afinidade com os módulos ativos do tenant
    if (params.modulosAtivos) {
      for (const mod of artigo.modulos) {
        const ativo = (params.modulosAtivos as Record<string, boolean | undefined>)[mod];
        if (ativo === true) score += 1.5;
        else if (ativo === false) score -= 2;
      }
    }

    // 3. Coincidência lexical nas palavras-chave, título e corpo
    const tituloNorm = normalizarTextoBusca(artigo.titulo);
    const corpoNorm = normalizarTextoBusca(artigo.conteudo);

    for (const kw of artigo.palavrasChave) {
      if (kw && perguntaNorm.includes(kw)) {
        score += 5;
      }
    }

    for (const tok of tokens) {
      if (tituloNorm.includes(tok)) score += 3.5;
      if (artigo.palavrasChave.some((kw) => kw.includes(tok))) score += 2.5;
      if (corpoNorm.includes(tok)) score += 1.2;
    }

    return { artigo, score };
  });

  ranqueados.sort((a, b) => b.score - a.score);
  return ranqueados.slice(0, limite).map((r) => r.artigo);
}
