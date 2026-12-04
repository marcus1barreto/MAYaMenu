import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import {
  extrairIpClienteConfiavel,
  gerarChaveEmailHash,
  gerarChaveIpHash,
} from "@/lib/api-server-utils";
import {
  enviarEmailCartaoAcesso,
  gerarCodigoExclusivoAcesso,
  gerarHashCodigoAcesso,
  gerarIdentidadeEstabelecimento,
  mascararEmail,
  slugifyEstabelecimento,
  URL_BASE_PADRAO,
  VALIDADE_CARTAO_DIAS,
} from "@/lib/acesso-rapido";
import { gerarPngCartaoPersonalizado } from "@/lib/cartao-imagem";

const JANELA_IP_MS = 30 * 60 * 1000; // 30 minutos
const MAX_PRECADASTROS_IP = 5;
const JANELA_EMAIL_MS = 60 * 60 * 1000; // 60 minutos
const MAX_PRECADASTROS_EMAIL = 3;

interface PreCadastroRequest {
  nomeEstabelecimento?: string;
  email?: string;
  whatsapp?: string;
  aceitouTermos?: boolean;
  website?: string; // Honeypot anti-bot
}

export async function POST(request: Request) {
  let body: PreCadastroRequest;
  try {
    body = (await request.json()) as PreCadastroRequest;
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 }
    );
  }

  // Honeypot anti-bot: responde sucesso silencioso sem gravar nem disparar e-mail
  if (typeof body?.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json({
      sucesso: true,
      identidadeEstabelecimento: "MY-00000000",
      emailMascarado: "***",
      validadeDias: VALIDADE_CARTAO_DIAS,
      emailStatus: "enviado",
      rotaAcesso: "/acesso",
    });
  }

  const nomeEstabelecimento =
    typeof body?.nomeEstabelecimento === "string"
      ? body.nomeEstabelecimento.replace(/[\r\n\t]+/g, " ").trim().slice(0, 120)
      : "";
  const email =
    typeof body?.email === "string"
      ? body.email.trim().toLowerCase().slice(0, 160)
      : "";
  const whatsapp =
    typeof body?.whatsapp === "string"
      ? body.whatsapp.replace(/[^\d+\s()-]/g, "").trim().slice(0, 30)
      : "";
  const aceitouTermos = body?.aceitouTermos === true;

  if (nomeEstabelecimento.length < 2) {
    return NextResponse.json(
      { error: "Informe o nome do estabelecimento (mínimo 2 caracteres)." },
      { status: 400 }
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { error: "Informe um e-mail válido para receber o seu cartão de acesso." },
      { status: 400 }
    );
  }
  if (!aceitouTermos) {
    return NextResponse.json(
      {
        error:
          "É necessário aceitar os Termos de Uso e a Política de Privacidade para emitir o cartão.",
      },
      { status: 400 }
    );
  }

  const agoraMs = Date.now();
  const agoraDate = new Date(agoraMs);
  const expiraDate = new Date(agoraMs + VALIDADE_CARTAO_DIAS * 24 * 60 * 60 * 1000);
  const dataEmissaoFormatada = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
  }).format(agoraDate);

  const ip = extrairIpClienteConfiavel(request);
  const chaveIp = gerarChaveIpHash(ip);
  const chaveEmail = gerarChaveEmailHash(email);

  const codigoExclusivo = gerarCodigoExclusivoAcesso();
  const codigoHash = gerarHashCodigoAcesso(codigoExclusivo);
  const identidadeEstabelecimento = gerarIdentidadeEstabelecimento();
  const slugSugerido = slugifyEstabelecimento(nomeEstabelecimento);

  const ipRateRef = adminDb.collection("_precadastro_rate_limits").doc(chaveIp);
  const emailRateRef = adminDb
    .collection("_precadastro_email_limits")
    .doc(chaveEmail);
  const concessaoRef = adminDb.collection("concessoes_rapidas").doc(codigoHash);

  try {
    await adminDb.runTransaction(async (tx) => {
      const [ipSnap, emailSnap, existingConcessao] = await Promise.all([
        tx.get(ipRateRef),
        tx.get(emailRateRef),
        tx.get(concessaoRef),
      ]);

      if (existingConcessao.exists) {
        throw new Error("COLISAO_CODIGO");
      }

      const ipData = ipSnap.exists ? ipSnap.data() || {} : {};
      const ipInicio = Number(ipData.janelaInicioMs || 0);
      const ipContagem = Number(ipData.contagem || 0);
      const ipDentroJanela = agoraMs - ipInicio < JANELA_IP_MS;
      if (ipDentroJanela && ipContagem >= MAX_PRECADASTROS_IP) {
        throw new Error("RATE_LIMIT_IP");
      }

      const emailData = emailSnap.exists ? emailSnap.data() || {} : {};
      const emailInicio = Number(emailData.janelaInicioMs || 0);
      const emailContagem = Number(emailData.contagem || 0);
      const emailDentroJanela = agoraMs - emailInicio < JANELA_EMAIL_MS;
      if (emailDentroJanela && emailContagem >= MAX_PRECADASTROS_EMAIL) {
        throw new Error("RATE_LIMIT_EMAIL");
      }

      tx.set(ipRateRef, {
        janelaInicioMs: ipDentroJanela ? ipInicio : agoraMs,
        contagem: ipDentroJanela ? ipContagem + 1 : 1,
        atualizadoEm: agoraDate.toISOString(),
      });

      tx.set(emailRateRef, {
        janelaInicioMs: emailDentroJanela ? emailInicio : agoraMs,
        contagem: emailDentroJanela ? emailContagem + 1 : 1,
        atualizadoEm: agoraDate.toISOString(),
      });

      tx.create(concessaoRef, {
        codigoHash,
        codigoMascara: `MAYA-••••-${codigoExclusivo.slice(-4)}`,
        identidadeEstabelecimento,
        nomeEstabelecimento,
        email,
        whatsapp: whatsapp || null,
        slugSugerido,
        plano: "pro",
        modalidade: "trial_30d",
        status: "emitida",
        validadeDias: VALIDADE_CARTAO_DIAS,
        emitidoEm: agoraDate.toISOString(),
        emitidoEmMs: agoraMs,
        expiraEm: expiraDate.toISOString(),
        expiraEmMs: expiraDate.getTime(),
        termsAcceptedAt: agoraDate.toISOString(),
        termsVersion: "1.0.0",
        restauranteId: null,
        slug: null,
        emailStatus: "pendente",
        atualizadoEm: agoraDate.toISOString(),
      });
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "RATE_LIMIT_IP" || msg === "RATE_LIMIT_EMAIL") {
      return NextResponse.json(
        {
          error:
            "Muitas solicitações recentes. Aguarde alguns minutos ou use o canal de Ajuda por E-mail com IA.",
        },
        { status: 429 }
      );
    }
    console.error("[pre-cadastro] Falha transacional fail-closed:", err);
    return NextResponse.json(
      {
        error:
          "Não foi possível emitir seu cartão neste momento. Tente novamente em instantes ou acione a Ajuda por E-mail com IA.",
      },
      { status: 503 }
    );
  }

  // Resolve URL pública segura para o link e QR Code do cartão no e-mail
  const urlBase =
    (process.env.NEXT_PUBLIC_APP_URL || URL_BASE_PADRAO).trim() || URL_BASE_PADRAO;
  const urlAcessoDireto = `${urlBase.replace(/\/+$/, "")}/acesso?codigo=${encodeURIComponent(codigoExclusivo)}`;

  // Gera PNG personalizado do cartão (fallback seguro: e-mail ainda é enviado caso falhe)
  let anexoCartaoPng: { nome: string; conteudoBase64: string } | undefined;
  try {
    const png = await gerarPngCartaoPersonalizado({
      nomeEstabelecimento,
      identidadeEstabelecimento,
      codigoExclusivo,
      urlAcesso: urlAcessoDireto,
      dataEmissaoFormatada,
      validadeLabel: `${VALIDADE_CARTAO_DIAS} dias`,
      planoNome: `Plano Pro • ${VALIDADE_CARTAO_DIAS} dias`,
    });
    anexoCartaoPng = {
      nome: png.filename,
      conteudoBase64: png.buffer.toString("base64"),
    };
  } catch (err) {
    console.warn("[pre-cadastro] Falha ao gerar PNG do cartão (seguindo com e-mail HTML):", err);
  }

  const resultadoEmail = await enviarEmailCartaoAcesso({
    nomeEstabelecimento,
    emailDestino: email,
    identidadeEstabelecimento,
    codigoExclusivo,
    dataEmissaoFormatada,
    validadeDias: VALIDADE_CARTAO_DIAS,
    urlBase,
    anexoCartaoPng,
  });

  try {
    await concessaoRef.update({
      emailStatus: resultadoEmail.status,
      emailOperationId: resultadoEmail.operationId || null,
      emailErro: resultadoEmail.erro || null,
      atualizadoEm: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("[pre-cadastro] Falha ao atualizar emailStatus:", err);
  }

  if (process.env.NODE_ENV !== "production" && resultadoEmail.status !== "enviado") {
    console.info(
      `[pre-cadastro][DEV] Cartão emitido (${identidadeEstabelecimento}) para ${email} — Código: ${codigoExclusivo}`
    );
  }

  return NextResponse.json({
    sucesso: true,
    identidadeEstabelecimento,
    emailMascarado: mascararEmail(email),
    dataEmissao: dataEmissaoFormatada,
    validadeDias: VALIDADE_CARTAO_DIAS,
    emailStatus: resultadoEmail.status,
    rotaAcesso: "/acesso",
    mensagem:
      resultadoEmail.status === "enviado"
        ? "Cartão emitido e enviado para o seu e-mail! Confira também a caixa de spam."
        : "Sua concessão foi registrada, mas o envio automático de e-mail está temporariamente indisponível. Use o botão de Ajuda com IA abaixo para receber seu código com nossa equipe.",
  });
}
