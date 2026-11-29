import {
  CATEGORIAS_CANONICAS,
  type CategoriaCanonica,
  inferirCategoriaCanonica,
  normalizarCategoriaCanonica,
} from "@/lib/taxonomia-canonica";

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
export const AI_MENU_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const AI_MENU_DAILY_QUOTA = 10;
export const DEFAULT_AZURE_OPENAI_DEPLOYMENT = "gpt-4.1-mini";

export function normalizarEndpointAzure(
  valor: string | undefined,
  nomeVariavel: string
): string {
  const limpo = (valor ?? "").trim().replace(/\/+$/, "");
  const ehDocumentIntelligence = nomeVariavel
    .toUpperCase()
    .includes("DOCUMENT_INTELLIGENCE");

  const mensagemErro = ehDocumentIntelligence
    ? "Configuração inválida do serviço de leitura de documentos. Verifique o endpoint configurado no servidor."
    : "Configuração inválida do serviço de IA. Verifique o endpoint configurado no servidor.";

  if (!limpo || !/^https?:\/\/[^/\s]+/i.test(limpo)) {
    throw new Error(mensagemErro);
  }

  try {
    const parsed = new URL(limpo);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error(mensagemErro);
    }
  } catch {
    throw new Error(mensagemErro);
  }

  return limpo;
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

export function montarConfigRequisicaoFoundry(
  endpointRaw: string | undefined,
  deploymentRaw?: string,
  apiVersionRaw?: string
): { url: string; usarResponsesApi: boolean; deployment: string } {
  const endpointSemBarra = normalizarEndpointAzure(
    endpointRaw,
    "AZURE_OPENAI_ENDPOINT"
  );
  const deployment =
    deploymentRaw?.trim() || DEFAULT_AZURE_OPENAI_DEPLOYMENT;
  const apiVersion = apiVersionRaw?.trim() || "2024-10-21";

  if (endpointSemBarra.endsWith("/responses")) {
    return {
      url: endpointSemBarra,
      usarResponsesApi: true,
      deployment,
    };
  }

  if (endpointSemBarra.endsWith("/openai/v1")) {
    return {
      url: `${endpointSemBarra}/responses`,
      usarResponsesApi: true,
      deployment,
    };
  }

  if (endpointSemBarra.includes("/chat/completions")) {
    return {
      url: endpointSemBarra,
      usarResponsesApi: false,
      deployment,
    };
  }

  const baseSemOpenai = endpointSemBarra.replace(/\/openai$/i, "");
  return {
    url: `${baseSemOpenai}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`,
    usarResponsesApi: false,
    deployment,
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

  const submitRes = await fetch(analyzeUrl, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": apiKey,
      "Content-Type": mimeType,
    },
    body: buffer,
  });

  if (!submitRes.ok) {
    const errText = await submitRes.text().catch(() => "");
    throw new Error(
      `Falha ao enviar arquivo ao Azure Document Intelligence (${submitRes.status}): ${errText.slice(0, 200)}`
    );
  }

  const operationLocation = submitRes.headers.get("operation-location");
  if (!operationLocation) {
    throw new Error("Azure Document Intelligence não retornou Operation-Location.");
  }

  const inicio = Date.now();
  const TIMEOUT_MS = 45000;

  while (Date.now() - inicio < TIMEOUT_MS) {
    await new Promise((resolve) => setTimeout(resolve, 1200));

    const pollRes = await fetch(operationLocation, {
      method: "GET",
      headers: {
        "Ocp-Apim-Subscription-Key": apiKey,
      },
    });

    if (!pollRes.ok) {
      const errText = await pollRes.text().catch(() => "");
      throw new Error(
        `Falha ao consultar resultado do OCR (${pollRes.status}): ${errText.slice(0, 200)}`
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
        throw new Error("O OCR não conseguiu extrair texto legível deste arquivo.");
      }
      return content;
    }

    if (pollData.status === "failed") {
      throw new Error(
        pollData.error?.message || "O Azure Document Intelligence falhou ao processar o arquivo."
      );
    }
  }

  throw new Error("Tempo limite excedido aguardando leitura OCR do cardápio.");
}

function extrairTextoRespostaFoundry(data: Record<string, unknown>): string {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text;
  }

  if (Array.isArray(data.output)) {
    for (const block of data.output) {
      if (!block || typeof block !== "object") continue;
      const content = (block as { content?: unknown }).content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        if (
          part &&
          typeof part === "object" &&
          typeof (part as { text?: unknown }).text === "string"
        ) {
          return (part as { text: string }).text;
        }
      }
    }
  }

  if (Array.isArray(data.choices) && data.choices.length > 0) {
    const first = data.choices[0] as { message?: { content?: unknown } };
    if (typeof first?.message?.content === "string") {
      return first.message.content;
    }
  }

  throw new Error("Resposta vazia do Microsoft Foundry.");
}

export async function estruturarCardapioComFoundry(
  markdownOcr: string,
  remainingDailyQuota: number
): Promise<ImportedMenuResponse> {
  const apiKey = process.env.AZURE_OPENAI_API_KEY?.trim();

  if (!apiKey) {
    throw new Error(
      "Configuração incompleta do serviço de IA. Verifique as credenciais no servidor."
    );
  }

  const { url, usarResponsesApi, deployment } = montarConfigRequisicaoFoundry(
    process.env.AZURE_OPENAI_ENDPOINT,
    process.env.AZURE_OPENAI_DEPLOYMENT,
    process.env.AZURE_OPENAI_API_VERSION
  );

  const payload = usarResponsesApi
    ? {
        model: deployment,
        instructions: SYSTEM_PROMPT_IMPORTADOR_CARDAPIO,
        input: `Extraia os itens do cardápio abaixo:\n\n${markdownOcr}`,
        temperature: 0.1,
        text: {
          format: {
            type: "json_schema",
            name: "menu_extraction",
            strict: true,
            schema: MENU_EXTRACTION_JSON_SCHEMA,
          },
        },
      }
    : {
        messages: [
          { role: "system", content: SYSTEM_PROMPT_IMPORTADOR_CARDAPIO },
          { role: "user", content: `Extraia os itens do cardápio abaixo:\n\n${markdownOcr}` },
        ],
        temperature: 0.1,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "menu_extraction",
            strict: true,
            schema: MENU_EXTRACTION_JSON_SCHEMA,
          },
        },
      };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Falha ao estruturar cardápio no Microsoft Foundry (${res.status}): ${errText.slice(0, 200)}`
    );
  }

  const responseJson = (await res.json()) as Record<string, unknown>;
  const textoJson = extrairTextoRespostaFoundry(responseJson);
  const parsed = JSON.parse(textoJson) as unknown;

  return normalizarRespostaMenuIA(parsed, remainingDailyQuota);
}
