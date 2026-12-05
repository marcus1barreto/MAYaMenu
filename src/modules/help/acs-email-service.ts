// src/modules/help/acs-email-service.ts
// Integração leve e nativa (sem SDK pesado) com Azure Communication Services Email
// via REST API 2023-03-31 assinada com HMAC-SHA256 (node:crypto).
// Regra de ouro: zero dependências de Mesa, Garçom ou Comanda.

import crypto from "node:crypto";
import { EmailClient, type EmailMessage } from "@azure/communication-email";
import { descreverRotaAtual, type HelpAssuntoTicket, type HelpHistoricoMensagem } from "./help-suggestions";

function limparValorEnv(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    return s.slice(1, -1).trim();
  }
  return s;
}

export const ACS_EMAIL_API_VERSION = "2023-03-31";
export const EMAIL_SUPORTE_PADRAO = "suporte@mayamenu.com.br";
export const EMAIL_COMERCIAL_PADRAO = "comercial@mayamenu.com.br";

export interface AcsEmailConfig {
  endpoint: string; // Ex.: https://acs-mayamenu-prod.communication.azure.com
  accessKey: string; // Chave Base64 do recurso ACS
  senderAddress: string; // Ex.: DoNotReply@mayamenu.com.br ou domínio Azure gerenciado
}

export interface AcsEmailAnexo {
  nome: string;
  tipoConteudo: string;
  conteudoBase64: string;
}

export interface AcsEmailPayload {
  para: Array<{ address: string; displayName?: string }>;
  responderPara?: { address: string; displayName?: string };
  assunto: string;
  textoSimples: string;
  html: string;
  anexos?: AcsEmailAnexo[];
}

export interface ResultadoEnvioEmailAcs {
  status: "enviado" | "pendente_configuracao" | "erro_envio";
  operationId?: string;
  erro?: string;
}

/**
 * Faz parsing seguro da Connection String oficial do Azure Communication Services:
 * "endpoint=https://...communication.azure.com/;accesskey=..."
 */
export function parsearAcsConnectionString(
  connectionString?: string | null
): { endpoint: string; accessKey: string } | null {
  const limpa = limparValorEnv(connectionString);
  if (!limpa) return null;

  let endpoint = "";
  let accessKey = "";

  for (const parte of limpa.split(";")) {
    const idx = parte.indexOf("=");
    if (idx === -1) continue;
    const chave = parte.slice(0, idx).trim().toLowerCase();
    const valor = limparValorEnv(parte.slice(idx + 1));
    if (chave === "endpoint") endpoint = valor.replace(/\/+$/, "");
    else if (chave === "accesskey") accessKey = valor;
  }

  if (!endpoint || !accessKey || !/^https:\/\/[^/\s]+/i.test(endpoint)) {
    return null;
  }

  return { endpoint, accessKey };
}

/**
 * Lê a configuração do Azure Communication Services Email a partir do ambiente.
 * Aceita AZURE_COMMUNICATION_CONNECTION_STRING ou par AZURE_COMMUNICATION_ENDPOINT + AZURE_COMMUNICATION_ACCESS_KEY.
 */
export function obterConfigAcsEmail(
  env: Record<string, string | undefined> = process.env
): AcsEmailConfig | null {
  const senderAddress = limparValorEnv(env.AZURE_COMMUNICATION_SENDER_ADDRESS);
  if (!senderAddress || !senderAddress.includes("@")) {
    return null;
  }

  const parsedConn = parsearAcsConnectionString(
    env.AZURE_COMMUNICATION_CONNECTION_STRING
  );
  if (parsedConn) {
    return {
      endpoint: parsedConn.endpoint,
      accessKey: parsedConn.accessKey,
      senderAddress,
    };
  }

  const endpoint = limparValorEnv(env.AZURE_COMMUNICATION_ENDPOINT).replace(/\/+$/, "");
  const accessKey = limparValorEnv(env.AZURE_COMMUNICATION_ACCESS_KEY);

  if (!endpoint || !accessKey || !/^https:\/\/[^/\s]+/i.test(endpoint)) {
    return null;
  }

  return { endpoint, accessKey, senderAddress };
}

/**
 * Gera os cabeçalhos HMAC-SHA256 oficiais exigidos pela REST API do Azure Communication Services.
 */
export function assinarRequisicaoAcs(params: {
  method: "POST" | "GET";
  url: string;
  body: string;
  accessKeyBase64: string;
  dateUtc?: string;
}): {
  "x-ms-date": string;
  "x-ms-content-sha256": string;
  Authorization: string;
} {
  const parsedUrl = new URL(params.url);
  const dateHeader = params.dateUtc || new Date().toUTCString();
  const contentHash = crypto
    .createHash("sha256")
    .update(params.body, "utf8")
    .digest("base64");
  const pathAndQuery = `${parsedUrl.pathname}${parsedUrl.search}`;
  const stringToSign = `${params.method.toUpperCase()}\n${pathAndQuery}\n${dateHeader};${parsedUrl.host};${contentHash}`;

  const signature = crypto
    .createHmac("sha256", Buffer.from(params.accessKeyBase64, "base64"))
    .update(stringToSign, "utf8")
    .digest("base64");

  return {
    "x-ms-date": dateHeader,
    "x-ms-content-sha256": contentHash,
    Authorization: `HMAC-SHA256 SignedHeaders=x-ms-date;host;x-ms-content-sha256&Signature=${signature}`,
  };
}

function escaparHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ROTULO_ASSUNTO: Record<HelpAssuntoTicket, string> = {
  duvida_planos: "Planos, Preços e Assinatura",
  duvida_operacao: "Operação de Salão, Cardápio e KDS",
  suporte_tecnico: "Suporte Técnico",
  comercial_pro: "Comercial / PRO / Parcerias",
  sugestao_lancamento: "Sugestão / Feedback",
};

export function resolverDestinatarioTicket(
  assunto: HelpAssuntoTicket,
  env: Record<string, string | undefined> = process.env
): { address: string; displayName: string } {
  const comercial = (env.MAYAMENU_COMMERCIAL_EMAIL || EMAIL_COMERCIAL_PADRAO).trim();
  const suporte = (env.MAYAMENU_SUPPORT_EMAIL || EMAIL_SUPORTE_PADRAO).trim();

  if (assunto === "comercial_pro") {
    return { address: comercial, displayName: "Comercial MAYaMenu" };
  }
  return { address: suporte, displayName: "Suporte MAYaMenu" };
}

export async function enviarEmailViaAcs(
  payload: AcsEmailPayload,
  deps?: {
    config?: AcsEmailConfig | null;
    fetchFn?: typeof fetch;
  }
): Promise<ResultadoEnvioEmailAcs> {
  const config = deps?.config !== undefined ? deps.config : obterConfigAcsEmail();
  if (!config) {
    return { status: "pendente_configuracao" };
  }

  // Em produção (quando nenhum fetchFn mockado é injetado), usa o SDK oficial da Microsoft
  // (@azure/communication-email), garantindo assinatura HMAC-SHA256 oficial e compatibilidade total.
  if (!deps?.fetchFn) {
    try {
      const connStr = `endpoint=${config.endpoint}/;accesskey=${config.accessKey}`;
      const client = new EmailClient(connStr);
      const message: EmailMessage = {
        senderAddress: config.senderAddress,
        content: {
          subject: payload.assunto,
          plainText: payload.textoSimples,
          html: payload.html,
        },
        recipients: {
          to: payload.para.map((r) => ({
            address: r.address,
            ...(r.displayName ? { displayName: r.displayName } : {}),
          })),
        },
        ...(payload.responderPara
          ? {
              replyTo: [
                {
                  address: payload.responderPara.address,
                  ...(payload.responderPara.displayName
                    ? { displayName: payload.responderPara.displayName }
                    : {}),
                },
              ],
            }
          : {}),
        ...(Array.isArray(payload.anexos) && payload.anexos.length > 0
          ? {
              attachments: payload.anexos.map((anexo) => ({
                name: anexo.nome,
                contentType: anexo.tipoConteudo,
                contentInBase64: anexo.conteudoBase64,
              })),
            }
          : {}),
      };

      const poller = await client.beginSend(message);
      const state = poller.getOperationState();
      const opId = state.result?.id || undefined;
      return {
        status: "enviado",
        operationId: opId,
      };
    } catch (err: unknown) {
      const e = err as { statusCode?: number; code?: string; message?: string };
      const detalhe = [
        e?.statusCode ? `HTTP ${e.statusCode}` : null,
        e?.code ? String(e.code) : null,
        e?.message ? String(e.message) : null,
      ]
        .filter(Boolean)
        .join(" — ")
        .slice(0, 220);
      console.error("[acs-email] Falha no envio via EmailClient:", detalhe || err);
      return {
        status: "erro_envio",
        erro: detalhe ? `ACS SDK ${detalhe}` : "Falha no envio via ACS Email SDK",
      };
    }
  }

  const url = `${config.endpoint}/emails:send?api-version=${ACS_EMAIL_API_VERSION}`;
  const bodyObj: Record<string, unknown> = {
    senderAddress: config.senderAddress,
    content: {
      subject: payload.assunto,
      plainText: payload.textoSimples,
      html: payload.html,
    },
    recipients: {
      to: payload.para.map((r) => ({
        address: r.address,
        ...(r.displayName ? { displayName: r.displayName } : {}),
      })),
    },
  };

  if (payload.responderPara) {
    bodyObj.replyTo = [
      {
        address: payload.responderPara.address,
        ...(payload.responderPara.displayName
          ? { displayName: payload.responderPara.displayName }
          : {}),
      },
    ];
  }

  if (Array.isArray(payload.anexos) && payload.anexos.length > 0) {
    bodyObj.attachments = payload.anexos.map((anexo) => ({
      name: anexo.nome,
      contentType: anexo.tipoConteudo,
      contentInBase64: anexo.conteudoBase64,
    }));
  }

  const bodyJson = JSON.stringify(bodyObj);
  const dateUtc = new Date().toUTCString();

  try {
    const authHeaders = assinarRequisicaoAcs({
      method: "POST",
      url,
      body: bodyJson,
      accessKeyBase64: config.accessKey,
      dateUtc,
    });

    const httpFetch = deps?.fetchFn ?? fetch;
    const res = await httpFetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Repeatability-Request-ID": crypto.randomUUID(),
        "Repeatability-First-Sent": dateUtc,
        ...authHeaders,
      },
      body: bodyJson,
      ...(typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? { signal: AbortSignal.timeout(12000) }
        : {}),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        status: "erro_envio",
        erro: `ACS Email HTTP ${res.status}: ${errText.slice(0, 180)}`,
      };
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return {
      status: "enviado",
      operationId: data.id || res.headers.get("operation-location") || undefined,
    };
  } catch (err) {
    return {
      status: "erro_envio",
      erro: err instanceof Error ? err.message.slice(0, 180) : "Falha de rede no ACS Email",
    };
  }
}

export async function dispararEmailsTicketSuporte(
  ticket: {
    chamadoId: string;
    nome: string;
    email: string;
    assunto: HelpAssuntoTicket;
    mensagem: string;
    entidadeId?: string | null;
    entidadeNome?: string | null;
    rotaAtual?: string | null;
    resumoIa?: string | null;
    historicoAjuda?: HelpHistoricoMensagem[];
  },
  deps?: {
    config?: AcsEmailConfig | null;
    env?: Record<string, string | undefined>;
    fetchFn?: typeof fetch;
    enviarConfirmacaoSolicitante?: boolean;
  }
): Promise<ResultadoEnvioEmailAcs> {
  const destinatario = resolverDestinatarioTicket(ticket.assunto, deps?.env);
  const rotuloAssunto = ROTULO_ASSUNTO[ticket.assunto] || ticket.assunto;
  const nomeSeguroHeader = ticket.nome.replace(/[\r\n\t]+/g, " ").trim();
  const telaDescrita = descreverRotaAtual(ticket.rotaAtual);
  const rotaTexto = ticket.rotaAtual || "/";
  const entidadeLabel = ticket.entidadeNome
    ? `${ticket.entidadeNome}${ticket.entidadeId ? ` (${ticket.entidadeId})` : ""}`
    : ticket.entidadeId || "Visitante / não autenticado";

  const historicoTexto = (ticket.historicoAjuda || [])
    .slice(-6)
    .map(
      (m) =>
        `[${m.papel === "usuario" ? "Usuário" : "Assistente IA"}]: ${m.texto}`
    )
    .join("\n");

  const assuntoEmail = `[MAYaMenu #${ticket.chamadoId}] ${rotuloAssunto} — ${nomeSeguroHeader}`;

  const textoSimples = [
    `Novo ticket aberto via Help Contextual MAYaMenu`,
    `Protocolo: ${ticket.chamadoId}`,
    `Assunto: ${rotuloAssunto}`,
    `Solicitante: ${ticket.nome} <${ticket.email}>`,
    `Estabelecimento / Entidade: ${entidadeLabel}`,
    `Tela / Rota: ${telaDescrita} (${rotaTexto})`,
    ticket.resumoIa ? `Resumo do Autoatendimento IA: ${ticket.resumoIa}` : "",
    "",
    "Mensagem do solicitante:",
    ticket.mensagem,
    historicoTexto ? `\nHistórico do Autoatendimento IA:\n${historicoTexto}` : "",
    "",
    "Painel SuperAdmin: https://mayamenu.com.br/superadmin",
  ]
    .filter((l) => l !== "")
    .join("\n");

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #171717; max-width: 620px; line-height: 1.5;">
      <h2 style="color: #087A35; margin-bottom: 4px;">Novo Ticket MAYaMenu — #${escaparHtml(ticket.chamadoId)}</h2>
      <p style="margin-top: 0; color: #525252; font-size: 13px;">Aberto no final do funil de Help Contextual com IA.</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px;">
        <tr><td style="padding: 6px 0; font-weight: bold; width: 170px;">Assunto:</td><td>${escaparHtml(rotuloAssunto)}</td></tr>
        <tr><td style="padding: 6px 0; font-weight: bold;">Solicitante:</td><td>${escaparHtml(ticket.nome)} (${escaparHtml(ticket.email)})</td></tr>
        <tr><td style="padding: 6px 0; font-weight: bold;">Estabelecimento:</td><td>${escaparHtml(entidadeLabel)}</td></tr>
        <tr><td style="padding: 6px 0; font-weight: bold;">Tela / Rota:</td><td>${escaparHtml(telaDescrita)} (<code>${escaparHtml(rotaTexto)}</code>)</td></tr>
        ${
          ticket.resumoIa
            ? `<tr><td style="padding: 6px 0; font-weight: bold;">Resumo IA:</td><td>${escaparHtml(ticket.resumoIa)}</td></tr>`
            : ""
        }
      </table>
      <div style="background: #fafafa; border: 1px solid #e5e5e5; border-radius: 10px; padding: 14px; margin: 14px 0;">
        <div style="font-size: 11px; font-weight: bold; text-transform: uppercase; color: #737373; margin-bottom: 6px;">Descrição do problema</div>
        <div style="white-space: pre-wrap; font-size: 14px;">${escaparHtml(ticket.mensagem)}</div>
      </div>
      ${
        historicoTexto
          ? `<div style="background: #fff1f2; border: 1px solid #fecdd3; border-radius: 10px; padding: 12px; margin: 14px 0;">
              <div style="font-size: 11px; font-weight: bold; text-transform: uppercase; color: #9f1239; margin-bottom: 6px;">Contexto do Autoatendimento IA</div>
              <pre style="white-space: pre-wrap; font-family: Arial, sans-serif; font-size: 12px; margin: 0;">${escaparHtml(historicoTexto)}</pre>
            </div>`
          : ""
      }
      <p style="font-size: 12px; color: #525252;">Responda diretamente a este e-mail para retornar ao solicitante, ou gerencie em <a href="https://mayamenu.com.br/superadmin">mayamenu.com.br/superadmin</a>.</p>
    </div>
  `.trim();

  const resultadoEquipe = await enviarEmailViaAcs(
    {
      para: [destinatario],
      responderPara: { address: ticket.email, displayName: nomeSeguroHeader },
      assunto: assuntoEmail,
      textoSimples,
      html,
    },
    deps
  );

  // Envio controlado de confirmação ao solicitante (protegido contra email-bombing por rate-limit por destinatário)
  const deveConfirmar = deps?.enviarConfirmacaoSolicitante !== false;
  if (resultadoEquipe.status === "enviado" && deveConfirmar) {
    await enviarEmailViaAcs(
      {
        para: [{ address: ticket.email, displayName: nomeSeguroHeader }],
        responderPara: destinatario,
        assunto: `Recebemos seu chamado MAYaMenu (#${ticket.chamadoId})`,
        textoSimples: [
          `Olá, ${nomeSeguroHeader}!`,
          "",
          `Recebemos sua solicitação de atendimento no MAYaMenu sob o protocolo #${ticket.chamadoId}.`,
          `Assunto: ${rotuloAssunto}`,
          "",
          "Nossa equipe analisará o contexto enviado e responderá neste mesmo e-mail.",
          "",
          "Equipe MAYaMenu",
          destinatario.address,
        ].join("\n"),
        html: `
          <div style="font-family: Arial, Helvetica, sans-serif; color: #171717; max-width: 560px; line-height: 1.5;">
            <h2 style="color: #087A35; margin-bottom: 8px;">Chamado recebido — #${escaparHtml(ticket.chamadoId)}</h2>
            <p>Olá, <strong>${escaparHtml(nomeSeguroHeader)}</strong>!</p>
            <p>Registramos seu ticket sobre <strong>${escaparHtml(rotuloAssunto)}</strong> com o contexto da sua tela para agilizar o atendimento.</p>
            <p>Nosso especialista responderá diretamente para este e-mail em breve.</p>
            <p style="font-size: 12px; color: #737373; margin-top: 20px;">Equipe MAYaMenu • ${escaparHtml(destinatario.address)}</p>
          </div>
        `.trim(),
      },
      deps
    ).catch(() => {
      // Falha na confirmação ao solicitante não invalida o ticket da equipe
    });
  }

  return resultadoEquipe;
}
