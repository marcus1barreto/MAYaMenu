/**
 * Cliente compartilhado para Microsoft Foundry / Azure OpenAI (Responses API e Chat Completions).
 * Reutilizado pelo Importador de Cardápio IA e pelo Assistente Contextual de Ajuda (docs/help),
 * sem acoplamento a domínios operacionais de salão.
 */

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

export function extrairTextoRespostaFoundry(
  data: Record<string, unknown>,
  mensagemVazia = "Resposta vazia do Microsoft Foundry."
): string {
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

  throw new Error(mensagemVazia);
}

export function montarPayloadFoundryJsonSchema(params: {
  usarResponsesApi: boolean;
  deployment: string;
  systemPrompt: string;
  userInput: string;
  schemaName: string;
  schema: Record<string, unknown>;
  temperature: number;
}): Record<string, unknown> {
  if (params.usarResponsesApi) {
    return {
      model: params.deployment,
      instructions: params.systemPrompt,
      input: params.userInput,
      temperature: params.temperature,
      text: {
        format: {
          type: "json_schema",
          name: params.schemaName,
          strict: true,
          schema: params.schema,
        },
      },
    };
  }

  return {
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userInput },
    ],
    temperature: params.temperature,
    response_format: {
      type: "json_schema",
      json_schema: {
        name: params.schemaName,
        strict: true,
        schema: params.schema,
      },
    },
  };
}

export function criarAbortSignalTimeout(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(ms);
  }
  return undefined;
}
