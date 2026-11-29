import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import {
  extrairIpClienteConfiavel,
  gerarChaveEmailHash,
  gerarChaveIpHash,
} from "@/lib/api-server-utils";
import {
  dispararEmailsTicketSuporte,
  EMAIL_SUPORTE_PADRAO,
} from "@/modules/help/acs-email-service";
import type {
  HelpAssuntoTicket,
  HelpHistoricoMensagem,
  HelpTicketRequest,
  HelpTicketResponse,
} from "@/modules/help/help-suggestions";

const ASSUNTOS_VALIDOS = new Set<HelpAssuntoTicket>([
  "duvida_planos",
  "duvida_operacao",
  "suporte_tecnico",
  "comercial_pro",
  "sugestao_lancamento",
]);

const JANELA_CONTATO_MS = 30 * 60 * 1000; // 30 minutos
const MAX_TICKETS_IP_JANELA = 4;
const JANELA_CONFIRMACAO_EMAIL_MS = 60 * 60 * 1000; // 1 confirmação/hora por destinatário

export async function POST(request: Request) {
  let body: HelpTicketRequest;
  try {
    body = (await request.json()) as HelpTicketRequest;
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 }
    );
  }

  // Honeypot anti-bot: responde sucesso silencioso sem gravar nem disparar e-mail
  if (typeof body?.website === "string" && body.website.trim().length > 0) {
    const respBot: HelpTicketResponse = {
      sucesso: true,
      chamadoId: `sup-ok-${Date.now().toString(36)}`,
      emailStatus: "enviado",
      mensagem: "Ticket registrado.",
    };
    return NextResponse.json(respBot);
  }

  const nome =
    typeof body?.nome === "string"
      ? body.nome.replace(/[\r\n\t]+/g, " ").trim().slice(0, 120)
      : "";
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase().slice(0, 160) : "";
  const mensagem =
    typeof body?.mensagem === "string" ? body.mensagem.trim().slice(0, 2000) : "";
  const assuntoRaw =
    typeof body?.assunto === "string" ? body.assunto.trim() : "duvida_operacao";
  const assunto: HelpAssuntoTicket = ASSUNTOS_VALIDOS.has(
    assuntoRaw as HelpAssuntoTicket
  )
    ? (assuntoRaw as HelpAssuntoTicket)
    : "duvida_operacao";

  const entidadeId =
    typeof body?.entidadeId === "string"
      ? body.entidadeId.trim().slice(0, 128)
      : "";
  const entidadeNome =
    typeof body?.entidadeNome === "string"
      ? body.entidadeNome.trim().slice(0, 120)
      : "";
  const rotaAtual =
    typeof body?.rotaAtual === "string"
      ? body.rotaAtual.trim().slice(0, 140)
      : "/";
  const origem =
    typeof body?.origem === "string" && body.origem.trim()
      ? body.origem.trim().slice(0, 120)
      : rotaAtual;
  const resumoIa =
    typeof body?.resumoIa === "string" ? body.resumoIa.trim().slice(0, 300) : "";

  if (nome.length < 2) {
    return NextResponse.json(
      { error: "Informe seu nome para podermos retornar." },
      { status: 400 }
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { error: "Informe um e-mail válido para retorno." },
      { status: 400 }
    );
  }
  if (mensagem.length < 10) {
    return NextResponse.json(
      {
        error:
          "Descreva brevemente sua dúvida ou solicitação (mínimo 10 caracteres).",
      },
      { status: 400 }
    );
  }

  const historicoAjuda: HelpHistoricoMensagem[] = Array.isArray(
    body?.historicoAjuda
  )
    ? body.historicoAjuda
        .filter(
          (m): m is HelpHistoricoMensagem =>
            Boolean(m) &&
            (m.papel === "usuario" || m.papel === "assistente") &&
            typeof m.texto === "string" &&
            m.texto.trim().length > 0
        )
        .slice(-6)
        .map((m) => ({
          papel: m.papel,
          texto: m.texto.trim().slice(0, 400),
        }))
    : [];

  // Token opcional para associar o authUid quando o solicitante está logado
  let authUid: string | null = null;
  const authHeader = request.headers.get("authorization") || "";
  const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (tokenMatch?.[1]) {
    try {
      const decoded = await adminAuth.verifyIdToken(tokenMatch[1].trim());
      if (decoded.firebase?.sign_in_provider !== "anonymous") {
        authUid = decoded.uid;
      }
    } catch {
      authUid = null;
    }
  }

  const agora = Date.now();
  const chaveIp = gerarChaveIpHash(extrairIpClienteConfiavel(request));
  const chaveEmailConfirmacao = gerarChaveEmailHash(email);
  const chamadoId = `sup-${agora.toString(36)}-${crypto.randomBytes(4).toString("hex")}`;

  const rateRef = adminDb.collection("_contato_rate_limits").doc(chaveIp);
  const emailConfirmRateRef = adminDb
    .collection("_contato_email_confirm_limits")
    .doc(chaveEmailConfirmacao);
  const chamadoRef = adminDb.collection("chamados_suporte").doc(chamadoId);

  let podeEnviarConfirmacaoSolicitante = false;

  try {
    await adminDb.runTransaction(async (tx) => {
      const [rateSnap, emailRateSnap] = await Promise.all([
        tx.get(rateRef),
        tx.get(emailConfirmRateRef),
      ]);
      const rateData = rateSnap.exists ? rateSnap.data() || {} : {};
      const inicio = Number(rateData.janelaIniciadaEm) || 0;
      const janelaExpirada = !inicio || agora - inicio > JANELA_CONTATO_MS;
      const contagemAtual = janelaExpirada ? 0 : Number(rateData.contagem) || 0;

      if (contagemAtual >= MAX_TICKETS_IP_JANELA) {
        throw new Error("RATE_LIMIT_EXCEEDED");
      }

      const emailRateData = emailRateSnap.exists ? emailRateSnap.data() || {} : {};
      const ultimoEnvioEmail = Number(emailRateData.ultimoEnvioEm) || 0;
      const confirmacaoPermitida =
        !ultimoEnvioEmail || agora - ultimoEnvioEmail > JANELA_CONFIRMACAO_EMAIL_MS;
      podeEnviarConfirmacaoSolicitante = confirmacaoPermitida;

      tx.set(
        rateRef,
        {
          contagem: contagemAtual + 1,
          janelaIniciadaEm: janelaExpirada ? agora : inicio,
          atualizadoEm: agora,
        },
        { merge: true }
      );

      if (confirmacaoPermitida) {
        tx.set(
          emailConfirmRateRef,
          {
            ultimoEnvioEm: agora,
            atualizadoEm: agora,
          },
          { merge: true }
        );
      }

      tx.set(chamadoRef, {
        id: chamadoId,
        nome,
        email,
        assunto,
        mensagem,
        // Mantém compatibilidade total com SuperAdminView + campos desacoplados
        restauranteId: entidadeId || null,
        restauranteNome: entidadeNome || null,
        entidadeId: entidadeId || null,
        entidadeNome: entidadeNome || null,
        authUid,
        origem,
        rotaAtual,
        resumoIa: resumoIa || null,
        historicoAjuda,
        canal: "help_contextual_ia",
        status: "pendente",
        emailStatus: "pendente",
        criadoEm: new Date(agora).toISOString(),
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message === "RATE_LIMIT_EXCEEDED") {
      return NextResponse.json(
        {
          error: `Limite de envios atingido no momento. Aguarde alguns minutos ou escreva para ${EMAIL_SUPORTE_PADRAO}.`,
        },
        { status: 429 }
      );
    }
    console.error("[help/ticket] Falha ao registrar chamado no Firestore:", err);
    return NextResponse.json(
      {
        error: `Não foi possível registrar seu chamado agora. Escreva para ${EMAIL_SUPORTE_PADRAO}.`,
      },
      { status: 500 }
    );
  }

  // Disparo automático via Azure Communication Services Email (resiliente se ainda não configurado)
  const resultadoEmail = await dispararEmailsTicketSuporte(
    {
      chamadoId,
      nome,
      email,
      assunto,
      mensagem,
      entidadeId: entidadeId || null,
      entidadeNome: entidadeNome || null,
      rotaAtual,
      resumoIa: resumoIa || null,
      historicoAjuda,
    },
    {
      enviarConfirmacaoSolicitante: podeEnviarConfirmacaoSolicitante,
    }
  );

  // Atualiza status do envio de e-mail no registro do chamado
  try {
    await chamadoRef.update({
      emailStatus: resultadoEmail.status,
      ...(resultadoEmail.operationId
        ? { emailOperationId: resultadoEmail.operationId }
        : {}),
      ...(resultadoEmail.erro ? { emailErro: resultadoEmail.erro } : {}),
    });
  } catch {
    // Registro principal já garantido
  }

  const resposta: HelpTicketResponse = {
    sucesso: true,
    chamadoId,
    emailStatus: resultadoEmail.status,
    mensagem:
      resultadoEmail.status === "enviado"
        ? "Ticket aberto e enviado por e-mail para nossa equipe especialista."
        : "Ticket registrado em nosso histórico de suporte. Nossa equipe retornará no seu e-mail.",
  };

  return NextResponse.json(resposta);
}
