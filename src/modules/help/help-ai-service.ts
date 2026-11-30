// src/modules/help/help-ai-service.ts
// Serviço de Help Contextual ancorado em docs/help/*.md + rota atual + TenantModulos
// utilizando Microsoft Foundry / Azure OpenAI (aoai-mayamenu-prod / gpt-4.1-mini).
// Regra de ouro: zero dependências de Mesa, Garçom ou Comanda.

import {
  criarAbortSignalTimeout,
  extrairTextoRespostaFoundry,
  montarConfigRequisicaoFoundry,
  montarPayloadFoundryJsonSchema,
} from "@/lib/azure-foundry-client";
import { resolverTenantModulos } from "@/lib/taxonomia-canonica";
import type { TenantModulos } from "@/types";
import {
  carregarBaseConhecimentoHelp,
  selecionarArtigosRelevantes,
  type ArtigoHelp,
} from "./help-knowledge";
import {
  descreverRotaAtual,
  type HelpAskResponse,
  type HelpAssuntoTicket,
  type HelpHistoricoMensagem,
} from "./help-suggestions";

export const SYSTEM_PROMPT_HELP_CONTEXTUAL = `Você é o Assistente Oficial de Ajuda Contextual do MAYaMenu.
Regras obrigatórias:
1. Responda sempre em Português do Brasil (pt-BR), de forma clara, objetiva, educada e prática (sem jargões técnicos desnecessários).
2. Baseie suas respostas EXCLUSIVAMENTE nos trechos da documentação oficial fornecida no contexto e nos módulos ativos do cliente. Jamais invente funcionalidades, preços, prazos ou botões inexistentes.
3. Considere a tela atual do usuário para orientar o caminho exato (ex.: /admin/gerencial, /admin/setup, /cozinha, /garcom).
4. Se o módulo perguntado estiver desativado nos módulos ativos, explique brevemente que é um recurso modular opcional e oriente caso queira falar com um especialista.
5. Defina "precisaEspecialista": true sempre que:
   - a documentação não trouxer resposta suficiente;
   - o usuário relatar bug/erro persistente, problema de cobrança/fatura, recuperação de conta, alteração de titularidade ou pedir negociação comercial / múltiplas unidades;
   - o usuário pedir explicitamente para falar com um humano ou especialista.
6. Em "passosSugeridos", liste no máximo 4 passos curtos e acionáveis (ou array vazio se não se aplicar).
7. Em "resumoParaTicket", gere uma frase curta em português resumindo a dúvida/solicitação do usuário caso ele decida abrir um ticket por e-mail.`;

export const HELP_RESPONSE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "resposta",
    "passosSugeridos",
    "precisaEspecialista",
    "categoriaSugerida",
    "resumoParaTicket",
  ],
  properties: {
    resposta: { type: "string" },
    passosSugeridos: {
      type: "array",
      items: { type: "string" },
    },
    precisaEspecialista: { type: "boolean" },
    categoriaSugerida: {
      type: "string",
      enum: [
        "duvida_planos",
        "duvida_operacao",
        "suporte_tecnico",
        "comercial_pro",
        "sugestao_lancamento",
      ],
    },
    resumoParaTicket: { type: "string" },
  },
} as const;

const ASSUNTOS_VALIDOS = new Set<HelpAssuntoTicket>([
  "duvida_planos",
  "duvida_operacao",
  "suporte_tecnico",
  "comercial_pro",
  "sugestao_lancamento",
]);

function inferirAssuntoPorTexto(pergunta: string, rota?: string): HelpAssuntoTicket {
  const txt = `${pergunta} ${rota || ""}`.toLowerCase();
  if (/comercial|proposta|franquia|multiplas|rede|institucional|parceria|b2b/.test(txt)) {
    return "comercial_pro";
  }
  if (/plano|preco|preço|free|pro|cobranca|cobrança|fatura|mercado pago|voucher|8,?00/.test(txt)) {
    return "duvida_planos";
  }
  if (/erro|bug|falha|nao funciona|não funciona|impressora|usb|travou|login|senha|recuperar/.test(txt)) {
    return "suporte_tecnico";
  }
  if (/sugest|melhoria|ideia/.test(txt)) {
    return "sugestao_lancamento";
  }
  return "duvida_operacao";
}

export function montarFallbackLocalHelp(params: {
  pergunta: string;
  rotaAtual?: string;
  artigos: ArtigoHelp[];
}): HelpAskResponse {
  const principal = params.artigos[0];
  const linhasUteis = principal
    ? principal.conteudo
        .split(/\r?\n/)
        .map((l) => l.replace(/^#+\s*/, "").replace(/^[-*]\s+/, "").trim())
        .filter((l) => l.length > 15)
        .slice(0, 4)
    : [];

  const precisaEspecialista =
    /especialista|humano|atendente|falar com|comercial|cobranca|cobrança|erro|bug|fatura/i.test(
      params.pergunta
    ) || linhasUteis.length === 0;

  return {
    resposta: principal
      ? `Encontrei estas orientações oficiais em "${principal.titulo}". Se isso não responder totalmente sua dúvida, você pode abrir um ticket por e-mail com nosso especialista logo abaixo.`
      : "Não encontrei uma resposta pronta na base de ajuda para essa solicitação. Você pode abrir um ticket por e-mail para nossa equipe abaixo.",
    passosSugeridos: linhasUteis,
    precisaEspecialista,
    categoriaSugerida: inferirAssuntoPorTexto(params.pergunta, params.rotaAtual),
    resumoParaTicket: params.pergunta.trim().slice(0, 220),
    fontes: params.artigos.map((a) => ({ id: a.id, titulo: a.titulo })),
    usouFallbackLocal: true,
  };
}

export function normalizarRespostaHelpIA(
  raw: unknown,
  perguntaOriginal: string,
  rotaAtual: string | undefined,
  artigos: ArtigoHelp[]
): HelpAskResponse {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const resposta =
    typeof obj.resposta === "string" && obj.resposta.trim()
      ? obj.resposta.trim()
      : "Não foi possível formular uma resposta completa agora. Você pode abrir um ticket por e-mail com nossa equipe abaixo.";

  const passosSugeridos = Array.isArray(obj.passosSugeridos)
    ? obj.passosSugeridos
        .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
        .map((p) => p.trim().slice(0, 220))
        .slice(0, 4)
    : [];

  const categoriaRaw =
    typeof obj.categoriaSugerida === "string" ? obj.categoriaSugerida.trim() : "";
  const categoriaSugerida: HelpAssuntoTicket = ASSUNTOS_VALIDOS.has(
    categoriaRaw as HelpAssuntoTicket
  )
    ? (categoriaRaw as HelpAssuntoTicket)
    : inferirAssuntoPorTexto(perguntaOriginal, rotaAtual);

  const pedeHumano = /falar com especialista|atendente|humano|abrir ticket|suporte humano/i.test(
    perguntaOriginal
  );

  const precisaEspecialista = Boolean(obj.precisaEspecialista) || pedeHumano;
  const resumoParaTicket =
    typeof obj.resumoParaTicket === "string" && obj.resumoParaTicket.trim()
      ? obj.resumoParaTicket.trim().slice(0, 260)
      : perguntaOriginal.trim().slice(0, 220);

  return {
    resposta,
    passosSugeridos,
    precisaEspecialista,
    categoriaSugerida,
    resumoParaTicket,
    fontes: artigos.map((a) => ({ id: a.id, titulo: a.titulo })),
  };
}

export async function responderHelpContextual(params: {
  pergunta: string;
  rotaAtual?: string;
  entidadeId?: string;
  modulosAtivos?: Partial<TenantModulos>;
  historico?: HelpHistoricoMensagem[];
  artigosOverride?: ArtigoHelp[];
  fetchFn?: typeof fetch;
}): Promise<HelpAskResponse> {
  const perguntaLimpa = params.pergunta.trim().slice(0, 800);
  const rotaLimpa = (params.rotaAtual || "/").trim().slice(0, 140);
  const modulosResolvidos = resolverTenantModulos(params.modulosAtivos);

  const artigosBase = params.artigosOverride ?? carregarBaseConhecimentoHelp();
  const artigosSelecionados = selecionarArtigosRelevantes({
    pergunta: perguntaLimpa,
    rotaAtual: rotaLimpa,
    modulosAtivos: modulosResolvidos,
    limite: 3,
    artigos: artigosBase,
  });

  const apiKey = process.env.AZURE_OPENAI_API_KEY?.trim();
  const endpointRaw = process.env.AZURE_OPENAI_ENDPOINT?.trim();

  if (!apiKey || !endpointRaw) {
    return montarFallbackLocalHelp({
      pergunta: perguntaLimpa,
      rotaAtual: rotaLimpa,
      artigos: artigosSelecionados,
    });
  }

  const contextoDocs = artigosSelecionados
    .map((a) => `### [${a.id}] ${a.titulo}\n${a.conteudo}`)
    .join("\n\n---\n\n")
    .slice(0, 10500);

  const historicoRecente = (params.historico || [])
    .slice(-4)
    .map((m) => `${m.papel === "usuario" ? "Usuário" : "Assistente"}: ${m.texto.slice(0, 320)}`)
    .join("\n");

  const modulosAtivosLista = Object.entries(modulosResolvidos)
    .filter(([, ativo]) => ativo)
    .map(([nome]) => nome)
    .join(", ");

  const entradaUsuario = [
    `Tela atual: ${descreverRotaAtual(rotaLimpa)} (${rotaLimpa})`,
    params.entidadeId ? `Contexto autenticado: entidade ativa` : `Contexto: visitante / pré-login`,
    `Módulos ativos: ${modulosAtivosLista}`,
    historicoRecente ? `Histórico recente:\n${historicoRecente}` : "",
    `Documentação oficial MAYaMenu (docs/help):\n${contextoDocs}`,
    `Pergunta atual do usuário:\n${perguntaLimpa}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const { url, usarResponsesApi, deployment } = montarConfigRequisicaoFoundry(
      endpointRaw,
      process.env.AZURE_OPENAI_DEPLOYMENT,
      process.env.AZURE_OPENAI_API_VERSION
    );

    const payload = montarPayloadFoundryJsonSchema({
      usarResponsesApi,
      deployment,
      systemPrompt: SYSTEM_PROMPT_HELP_CONTEXTUAL,
      userInput: entradaUsuario,
      schemaName: "help_contextual_response",
      schema: HELP_RESPONSE_JSON_SCHEMA as unknown as Record<string, unknown>,
      temperature: 0.2,
    });

    const httpFetch = params.fetchFn ?? fetch;
    const timeoutSignal = criarAbortSignalTimeout(20000);
    const res = await httpFetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify(payload),
      ...(timeoutSignal ? { signal: timeoutSignal } : {}),
    });

    if (!res.ok) {
      console.warn(`[Help IA] Foundry retornou HTTP ${res.status}; usando fallback local.`);
      return montarFallbackLocalHelp({
        pergunta: perguntaLimpa,
        rotaAtual: rotaLimpa,
        artigos: artigosSelecionados,
      });
    }

    const data = (await res.json()) as Record<string, unknown>;
    const textoJson = extrairTextoRespostaFoundry(
      data,
      "Resposta vazia do assistente de ajuda."
    );
    const parsed = JSON.parse(textoJson) as unknown;

    return normalizarRespostaHelpIA(
      parsed,
      perguntaLimpa,
      rotaLimpa,
      artigosSelecionados
    );
  } catch (err) {
    console.warn("[Help IA] Falha ao consultar Foundry; usando fallback local:", err instanceof Error ? err.message : err);
    return montarFallbackLocalHelp({
      pergunta: perguntaLimpa,
      rotaAtual: rotaLimpa,
      artigos: artigosSelecionados,
    });
  }
}
