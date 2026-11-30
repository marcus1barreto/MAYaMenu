import {
  CATEGORIAS_CANONICAS,
  type CategoriaCanonica,
  inferirCategoriaCanonica,
  normalizarCategoriaCanonica,
} from "@/lib/taxonomia-canonica";
import {
  DEFAULT_AZURE_OPENAI_DEPLOYMENT,
  criarAbortSignalTimeout,
  extrairTextoRespostaFoundry,
  montarConfigRequisicaoFoundry,
  montarPayloadFoundryJsonSchema,
  normalizarEndpointAzure,
} from "@/lib/azure-foundry-client";

export {
  DEFAULT_AZURE_OPENAI_DEPLOYMENT,
  montarConfigRequisicaoFoundry,
  normalizarEndpointAzure,
};

export interface ImportedMenuItem {
  tempId: string;
  category: string;
  canonicalCategory: CategoriaCanonica;
  name: string;
  description: string;
  price: number;
  selected: boolean;
  confidenceNote?: string;
}

export interface ImportedMenuResponse {
  items: ImportedMenuItem[];
  detectedCategories: string[];
  warnings: string[];
  remainingDailyQuota: number;
}

export const AI_MENU_MAX_BYTES = 8 * 1024 * 1024; // 8 MB
export const AI_MENU_MAX_OCR_CHARS = 60000;
export const AI_MENU_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const AI_MENU_DAILY_QUOTA = 10;

export class ErroImportacaoMenuIA extends Error {
  readonly statusHttp: number;

  constructor(message: string, statusHttp = 502) {
    super(message);
    this.name = "ErroImportacaoMenuIA";
    this.statusHttp = statusHttp;
  }
}

export function montarUrlDocumentIntelligence(
  endpointRaw: string | undefined
): string {
  const base = normalizarEndpointAzure(
    endpointRaw,
    "AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT"
  );
  return `${base}/documentintelligence/documentModels/prebuilt-layout:analyze?api-version=2024-11-30&outputContentFormat=markdown`;
}

/**
 * Valida que Operation-Location retornado pelo Azure Document Intelligence permanece em HTTPS
 * e exatamente na mesma origem do endpoint configurado (proteção SSRF / vazamento de chave).
 */
export function validarOperationLocationAzure(
  operationLocation: string | null | undefined,
  analyzeUrl: string
): string {
  const bruto = (operationLocation || "").trim();
  if (!bruto) {
    throw new ErroImportacaoMenuIA(
      "O serviço de OCR não retornou um endereço válido para consulta do resultado.",
      502
    );
  }
  let opUrl: URL;
  let baseUrl: URL;
  try {
    opUrl = new URL(bruto);
    baseUrl = new URL(analyzeUrl);
  } catch {
    throw new ErroImportacaoMenuIA(
      "Endereço de acompanhamento retornado pelo OCR é inválido.",
      502
    );
  }
  if (opUrl.protocol !== "https:" || opUrl.origin !== baseUrl.origin) {
    throw new ErroImportacaoMenuIA(
      "Origem do endereço de acompanhamento do OCR rejeitada por segurança.",
      502
    );
  }
  return opUrl.toString();
}

/**
 * Verifica a assinatura binária (magic bytes) do arquivo enviado contra o MIME declarado.
 */
export function validarMagicBytesArquivoCardapioIA(
  buffer: ArrayBuffer | Uint8Array,
  mimeType: string
): { valido: true } | { valido: false; erro: string } {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const mime = mimeType.trim().toLowerCase();

  if (bytes.length < 4) {
    return {
      valido: false,
      erro: "O arquivo enviado está vazio ou corrompido.",
    };
  }

  if (mime === "image/jpeg") {
    const ok = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    return ok
      ? { valido: true }
      : { valido: false, erro: "Assinatura do arquivo não corresponde a uma imagem JPG válida." };
  }

  if (mime === "image/png") {
    const ok =
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    return ok
      ? { valido: true }
      : { valido: false, erro: "Assinatura do arquivo não corresponde a uma imagem PNG válida." };
  }

  if (mime === "image/webp") {
    const ok =
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    return ok
      ? { valido: true }
      : { valido: false, erro: "Assinatura do arquivo não corresponde a uma imagem WEBP válida." };
  }

  if (mime === "application/pdf") {
    const ok =
      bytes.length >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d;
    return ok
      ? { valido: true }
      : { valido: false, erro: "Assinatura do arquivo não corresponde a um documento PDF válido." };
  }

  return {
    valido: false,
    erro: "Formato inválido. Envie uma imagem JPG, PNG, WEBP ou arquivo PDF.",
  };
}

export function validarArquivoCardapioIA(
  mimeType: string,
  sizeBytes: number
): { valido: true } | { valido: false; erro: string } {
  const mimeNormalizado = mimeType.trim().toLowerCase();
  const permitido = (AI_MENU_ALLOWED_MIME_TYPES as readonly string[]).includes(
    mimeNormalizado
  );
  if (!permitido) {
    return {
      valido: false,
      erro: "Formato inválido. Envie uma imagem JPG, PNG, WEBP ou arquivo PDF.",
    };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return {
      valido: false,
      erro: "O arquivo enviado está vazio.",
    };
  }
  if (sizeBytes > AI_MENU_MAX_BYTES) {
    return {
      valido: false,
      erro: "Arquivo excede o limite máximo de 8 MB.",
    };
  }
  return { valido: true };
}

export const SYSTEM_PROMPT_IMPORTADOR_CARDAPIO = `Você é um especialista em estruturação de cardápios brasileiros para o sistema MAYaMenu.
Regras obrigatórias:
1. Extraia EXCLUSIVAMENTE pratos, bebidas, combos e adicionais presentes no texto extraído pelo OCR. Nunca invente itens ou preços.
2. Converta todos os valores monetários brasileiros (ex.: "R$ 24,90", "24.90", "24,9") para número decimal puro (ex.: 24.9) no padrão de Reais (R$ / BRL). Jamais utilize siglas monetárias estrangeiras ou fora do contexto do cardápio (como "PO", "USD" ou "EUR"). Se um item não tiver preço legível, defina price: 0 e preencha confidenceNote: "Preço não identificado — revisar".
3. Padronize nomes de categorias em Português do Brasil com inicial maiúscula (ex.: "Entradas", "Pratos Principais", "Massas", "Pizzas", "Bebidas", "Sobremesas").
4. Mantenha descrições objetivas, corrigindo apenas quebras de linha artificiais do OCR sem alterar ingredientes ou gramaturas.
5. Menções a adicionais, complementos ou acréscimos citados apenas em observações/notas sem item próprio na lista principal devem gerar um aviso claro e objetivo em "warnings" em Português do Brasil (formatando eventuais valores em "R$ 00,00"), ou ser incluídos como item opcional com price: 0 e confidenceNote explicativa quando aplicável.
6. Não substitua ausência de preço por frases de disponibilidade ("Verificar disponibilidade", "Sob consulta"). Quando o valor não constar no cardápio, defina price: 0 e informe ambos em confidenceNote se houver nota de disponibilidade.
7. Ignore rodapés de gráfica, números de telefone, endereços, chaves Pix e mensagens promocionais genéricas que não sejam produtos vendáveis.
8. Para cada item extraído, classifique também "canonicalCategory" usando exclusivamente um dos valores canônicos da taxonomia interna: ${CATEGORIAS_CANONICAS.join(", ")}.`;

export const MENU_EXTRACTION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items", "warnings"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "category",
          "canonicalCategory",
          "name",
          "description",
          "price",
          "confidenceNote",
        ],
        properties: {
          category: { type: "string" },
          canonicalCategory: {
            type: "string",
            enum: [...CATEGORIAS_CANONICAS],
          },
          name: { type: "string" },
          description: { type: "string" },
          price: { type: "number" },
          confidenceNote: { type: ["string", "null"] },
        },
      },
    },
    warnings: {
      type: "array",
      items: { type: "string" },
    },
  },
} as const;

function formatarCategoriaPtBr(raw: string): string {
  const limpa = raw.replace(/\s+/g, " ").trim();
  if (!limpa) return "Geral";
  const minusculasConectivos = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "ao", "à", "aos"]);
  return limpa
    .split(" ")
    .map((palavra, idx) => {
      const lower = palavra.toLowerCase();
      if (idx > 0 && minusculasConectivos.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function limparDescricaoOcr(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function formatarValorReal(numeroRaw: string): string {
  const num = Number(numeroRaw.replace(",", "."));
  if (!Number.isFinite(num) || num < 0) return numeroRaw;
  return `R$ ${num.toFixed(2).replace(".", ",")}`;
}

/**
 * Normaliza menções monetárias em textos/avisos gerados pela IA para o padrão R$ (BRL)
 * e remove siglas espúrias fora de contexto (ex.: "20.00 PO" -> "R$ 20,00").
 */
export function sanitizarTextoMoedaPtBr(raw: string): string {
  const limpo = limparDescricaoOcr(raw);
  if (!limpo) return "";

  return limpo
    .replace(
      /\b(\d{1,5}(?:[.,]\d{1,2}))\s*(?:PO|BRL|USD|EUR|R\$)\b/gi,
      (_match, valor: string) => formatarValorReal(valor)
    )
    .replace(
      /R\$\s*(\d{1,5}(?:[.,]\d{1,2}))/gi,
      (_match, valor: string) => formatarValorReal(valor)
    )
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function normalizarRespostaMenuIA(
  raw: unknown,
  remainingDailyQuota: number
): ImportedMenuResponse {
  if (!raw || typeof raw !== "object") {
    throw new Error("Resposta da IA em formato inválido.");
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.items)) {
    throw new Error("Resposta da IA sem lista de itens.");
  }

  const items: ImportedMenuItem[] = [];
  const categoriasSet = new Set<string>();
  const warningsSet = new Set<string>();

  if (Array.isArray(obj.warnings)) {
    for (const w of obj.warnings) {
      if (typeof w === "string") {
        const avisoLimpo = sanitizarTextoMoedaPtBr(w);
        if (avisoLimpo) warningsSet.add(avisoLimpo);
      }
    }
  }

  let itensSemPreco = 0;

  for (let i = 0; i < obj.items.length; i++) {
    const entry = obj.items[i];
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;

    const name = typeof record.name === "string" ? limparDescricaoOcr(record.name) : "";
    if (!name) continue;

    const category =
      typeof record.category === "string"
        ? formatarCategoriaPtBr(record.category)
        : "Geral";

    const description =
      typeof record.description === "string"
        ? sanitizarTextoMoedaPtBr(record.description)
        : "";

    const rawPrice = typeof record.price === "number" ? record.price : Number(record.price);
    const precoValido = Number.isFinite(rawPrice) && rawPrice > 0;
    const price = precoValido ? Math.round(rawPrice * 100) / 100 : 0;

    let confidenceNote: string | undefined =
      typeof record.confidenceNote === "string" && record.confidenceNote.trim()
        ? sanitizarTextoMoedaPtBr(record.confidenceNote)
        : undefined;

    if (price === 0) {
      itensSemPreco += 1;
      if (!confidenceNote) {
        confidenceNote = "Preço não identificado — revisar";
      } else if (!/pre[cç]o/i.test(confidenceNote)) {
        confidenceNote = `Preço não identificado — revisar. ${confidenceNote}`;
      }
    }

    const canonicalCategory =
      (typeof record.canonicalCategory === "string"
        ? normalizarCategoriaCanonica(record.canonicalCategory)
        : undefined) ?? inferirCategoriaCanonica(category, name);

    categoriasSet.add(category);
    items.push({
      tempId: `ai-${Date.now().toString(36)}-${i}`,
      category,
      canonicalCategory,
      name,
      description,
      price,
      selected: true,
      ...(confidenceNote ? { confidenceNote } : {}),
    });
  }

  if (itensSemPreco > 0) {
    warningsSet.add(
      `${itensSemPreco} ${itensSemPreco === 1 ? "item ficou" : "itens ficaram"} com preço R$ 0,00 — revise antes de publicar.`
    );
  }

  return {
    items,
    detectedCategories: Array.from(categoriasSet),
    warnings: Array.from(warningsSet),
    remainingDailyQuota: Math.max(0, Math.floor(remainingDailyQuota)),
  };
}

export async function extrairMarkdownComDocumentIntelligence(
  buffer: ArrayBuffer,
  mimeType: string
): Promise<string> {
  const apiKey = process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY?.trim();

  if (!apiKey) {
    throw new Error(
      "Configuração incompleta do serviço de leitura de documentos. Verifique as credenciais no servidor."
    );
  }

  const analyzeUrl = montarUrlDocumentIntelligence(
    process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT
  );

  const submitSignal = criarAbortSignalTimeout(15000);
  const submitRes = await fetch(analyzeUrl, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": apiKey,
      "Content-Type": mimeType,
    },
    body: buffer,
    ...(submitSignal ? { signal: submitSignal } : {}),
  });

  if (!submitRes.ok) {
    const errText = await submitRes.text().catch(() => "");
    console.error(
      `[Importador IA] Falha ao enviar arquivo ao Document Intelligence (${submitRes.status}):`,
      errText.slice(0, 300)
    );
    throw new ErroImportacaoMenuIA(
      "Não foi possível enviar o arquivo para leitura OCR no momento. Tente novamente.",
      502
    );
  }

  const operationLocationSegura = validarOperationLocationAzure(
    submitRes.headers.get("operation-location"),
    analyzeUrl
  );

  const inicio = Date.now();
  const TIMEOUT_MS = 45000;

  while (Date.now() - inicio < TIMEOUT_MS) {
    await new Promise((resolve) => setTimeout(resolve, 1200));

    const pollSignal = criarAbortSignalTimeout(15000);
    const pollRes = await fetch(operationLocationSegura, {
      method: "GET",
      headers: {
        "Ocp-Apim-Subscription-Key": apiKey,
      },
      ...(pollSignal ? { signal: pollSignal } : {}),
    });

    if (!pollRes.ok) {
      const errText = await pollRes.text().catch(() => "");
      console.error(
        `[Importador IA] Falha ao consultar OCR (${pollRes.status}):`,
        errText.slice(0, 300)
      );
      throw new ErroImportacaoMenuIA(
        "Não foi possível obter o resultado da leitura OCR no momento. Tente novamente.",
        502
      );
    }

    const pollData = (await pollRes.json()) as {
      status?: string;
      analyzeResult?: { content?: string };
      error?: { message?: string };
    };

    if (pollData.status === "succeeded") {
      const content = pollData.analyzeResult?.content?.trim() || "";
      if (!content) {
        throw new ErroImportacaoMenuIA(
          "O OCR não conseguiu extrair texto legível deste arquivo.",
          422
        );
      }
      return content.slice(0, AI_MENU_MAX_OCR_CHARS);
    }

    if (pollData.status === "failed") {
      console.error(
        "[Importador IA] Document Intelligence retornou status failed:",
        pollData.error?.message || "sem detalhes"
      );
      throw new ErroImportacaoMenuIA(
        "Não foi possível ler o arquivo enviado. Verifique se a imagem ou PDF está legível.",
        422
      );
    }
  }

  throw new ErroImportacaoMenuIA(
    "Tempo limite excedido aguardando leitura OCR do cardápio.",
    504
  );
}

export async function estruturarCardapioComFoundry(
  markdownOcr: string,
  remainingDailyQuota: number
): Promise<ImportedMenuResponse> {
  const apiKey = process.env.AZURE_OPENAI_API_KEY?.trim();

  if (!apiKey) {
    throw new ErroImportacaoMenuIA(
      "Configuração incompleta do serviço de IA. Verifique as credenciais no servidor.",
      503
    );
  }

  const { url, usarResponsesApi, deployment } = montarConfigRequisicaoFoundry(
    process.env.AZURE_OPENAI_ENDPOINT,
    process.env.AZURE_OPENAI_DEPLOYMENT,
    process.env.AZURE_OPENAI_API_VERSION
  );

  const markdownLimitado = markdownOcr.slice(0, AI_MENU_MAX_OCR_CHARS);
  const payload = montarPayloadFoundryJsonSchema({
    usarResponsesApi,
    deployment,
    systemPrompt: SYSTEM_PROMPT_IMPORTADOR_CARDAPIO,
    userInput: `Extraia os itens do cardápio abaixo:\n\n${markdownLimitado}`,
    schemaName: "menu_extraction",
    schema: MENU_EXTRACTION_JSON_SCHEMA as unknown as Record<string, unknown>,
    temperature: 0.1,
  });

  const foundrySignal = criarAbortSignalTimeout(30000);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify(payload),
    ...(foundrySignal ? { signal: foundrySignal } : {}),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error(
      `[Importador IA] Falha ao estruturar cardápio no Foundry (${res.status}):`,
      errText.slice(0, 300)
    );
    throw new ErroImportacaoMenuIA(
      "O serviço de IA não conseguiu estruturar o cardápio neste momento. Tente novamente.",
      502
    );
  }

  const responseJson = (await res.json()) as Record<string, unknown>;
  const textoJson = extrairTextoRespostaFoundry(responseJson);
  const parsed = JSON.parse(textoJson) as unknown;

  return normalizarRespostaMenuIA(parsed, remainingDailyQuota);
}
