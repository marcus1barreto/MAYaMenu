import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import {
  extrairIpClienteConfiavel,
  gerarChaveIpHash,
} from "@/lib/api-server-utils";
import {
  gerarHashCodigoAcesso,
  normalizarCodigoAcesso,
  slugifyEstabelecimento,
  VALIDADE_CARTAO_DIAS,
  validarFormatoCodigoAcesso,
} from "@/lib/acesso-rapido";

const JANELA_VALIDACAO_MS = 15 * 60 * 1000; // 15 minutos
const MAX_TENTATIVAS_IP = 10;

interface ValidarCodigoRequest {
  codigo?: string;
}

function montarPerfilPublico(restauranteId: string, dados: {
  slug: string;
  nome: string;
  plano: string;
  corPrimaria: string;
  modoOperacao: string;
}) {
  return {
    id: restauranteId,
    restauranteId,
    slug: dados.slug,
    nome: dados.nome,
    plano: dados.plano,
    suspenso: false,
    configuracoes: {
      corPrimaria: dados.corPrimaria,
      tema: "light",
      capaUrl: "",
      modoOperacao: dados.modoOperacao,
      suspenso: false,
    },
    atualizadoEm: FieldValue.serverTimestamp(),
  };
}

export async function POST(request: Request) {
  let body: ValidarCodigoRequest;
  try {
    body = (await request.json()) as ValidarCodigoRequest;
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 }
    );
  }

  const codigoNormalizado = normalizarCodigoAcesso(body?.codigo || "");
  if (!validarFormatoCodigoAcesso(codigoNormalizado)) {
    return NextResponse.json(
      {
        error:
          "Informe um código exclusivo válido no formato MAYA-XXXX-XXXX (como está no seu cartão).",
      },
      { status: 400 }
    );
  }

  const agoraMs = Date.now();
  const ip = extrairIpClienteConfiavel(request);
  const chaveIp = gerarChaveIpHash(ip);
  const rateRef = adminDb.collection("_acesso_codigo_rate_limits").doc(chaveIp);

  // Rate limit fail-closed antes de consultar concessões
  try {
    await adminDb.runTransaction(async (tx) => {
      const rateSnap = await tx.get(rateRef);
      const data = rateSnap.exists ? rateSnap.data() || {} : {};
      const inicio = Number(data.janelaInicioMs || 0);
      const contagem = Number(data.contagem || 0);
      const dentroJanela = agoraMs - inicio < JANELA_VALIDACAO_MS;

      if (dentroJanela && contagem >= MAX_TENTATIVAS_IP) {
        throw new Error("RATE_LIMIT_ACESSO");
      }

      tx.set(rateRef, {
        janelaInicioMs: dentroJanela ? inicio : agoraMs,
        contagem: dentroJanela ? contagem + 1 : 1,
        atualizadoEm: new Date(agoraMs).toISOString(),
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message === "RATE_LIMIT_ACESSO") {
      return NextResponse.json(
        {
          error:
            "Muitas tentativas seguidas. Aguarde alguns minutos ou acione a Ajuda por E-mail com IA.",
        },
        { status: 429 }
      );
    }
    console.error("[validar-codigo] Falha no rate-limit fail-closed:", err);
    return NextResponse.json(
      {
        error:
          "Serviço temporariamente indisponível para validar seu código. Tente novamente em instantes.",
      },
      { status: 503 }
    );
  }

  const codigoHash = gerarHashCodigoAcesso(codigoNormalizado);
  const concessaoRef = adminDb.collection("concessoes_rapidas").doc(codigoHash);

  let concessaoData: FirebaseFirestore.DocumentData;
  try {
    const snap = await concessaoRef.get();
    if (!snap.exists) {
      return NextResponse.json(
        {
          error:
            "Código exclusivo não encontrado. Confira os caracteres do cartão recebido por e-mail ou peça ajuda abaixo.",
        },
        { status: 404 }
      );
    }
    concessaoData = snap.data() || {};
  } catch (err) {
    console.error("[validar-codigo] Falha ao consultar concessão:", err);
    return NextResponse.json(
      {
        error:
          "Não foi possível verificar o código agora. Verifique sua conexão e tente novamente.",
      },
      { status: 503 }
    );
  }

  const statusAtual = String(concessaoData.status || "").toLowerCase();
  if (statusAtual === "revogada" || statusAtual === "suspensa") {
    return NextResponse.json(
      {
        error:
          "Este código foi revogado ou suspenso. Fale com a nossa equipe de suporte para liberar um novo acesso.",
      },
      { status: 403 }
    );
  }

  const expiraEmMs = Number(concessaoData.expiraEmMs || 0);
  if (expiraEmMs > 0 && agoraMs > expiraEmMs && !concessaoData.restauranteId) {
    return NextResponse.json(
      {
        error:
          "Este código expirou antes da ativação. Solicite um novo cartão de acesso ou fale com o suporte.",
      },
      { status: 410 }
    );
  }

  const nomeEstabelecimento = String(
    concessaoData.nomeEstabelecimento || "Meu Estabelecimento"
  ).trim();
  const emailConcessao = String(concessaoData.email || "").trim().toLowerCase();
  const identidadeEstabelecimento = String(
    concessaoData.identidadeEstabelecimento || ""
  );

  // Caso 1: Estabelecimento já foi provisionado anteriormente -> renova Custom Token com segurança
  let ownerUid = typeof concessaoData.restauranteId === "string" && concessaoData.restauranteId
    ? concessaoData.restauranteId
    : "";
  let slugFinal = typeof concessaoData.slug === "string" && concessaoData.slug
    ? concessaoData.slug
    : "";

  try {
    if (!ownerUid) {
      // Provisiona usuário owner dedicado para a concessão sem exigir senha nessa etapa
      const uidGerado = `owner_${crypto.randomBytes(10).toString("hex")}`;
      try {
        await adminAuth.createUser({
          uid: uidGerado,
          email: `acesso-${uidGerado}@sessao.mayamenu.local`,
          emailVerified: true,
          displayName: nomeEstabelecimento.slice(0, 100),
        });
        ownerUid = uidGerado;
      } catch (authErr) {
        console.error("[validar-codigo] Falha ao provisionar usuário Auth:", authErr);
        return NextResponse.json(
          { error: "Não foi possível preparar sua sessão de acesso. Tente novamente." },
          { status: 503 }
        );
      }

      await adminAuth.setCustomUserClaims(ownerUid, {
        role: "owner",
        restauranteId: ownerUid,
      });

      const slugBase = slugifyEstabelecimento(
        String(concessaoData.slugSugerido || nomeEstabelecimento)
      );

      // Transação atômica para reservar slug único e criar restaurante + perfil público
      slugFinal = await adminDb.runTransaction(async (tx) => {
        const freshConcessao = await tx.get(concessaoRef);
        const freshData = freshConcessao.data() || {};
        if (typeof freshData.restauranteId === "string" && freshData.restauranteId) {
          // Outro clique concorrente já ativou este código
          ownerUid = freshData.restauranteId;
          return String(freshData.slug || slugBase);
        }

        // Tenta slug base; se ocupado, usa sufixo aleatório garantindo unicidade transacional
        let candidato = slugBase;
        for (let tentativa = 0; tentativa < 5; tentativa += 1) {
          const slugRef = adminDb.collection("slugs_reservados").doc(candidato);
          const slugSnap = await tx.get(slugRef);
          if (!slugSnap.exists) {
            break;
          }
          candidato = `${slugBase.slice(0, 36)}-${crypto.randomInt(1000, 9999)}`;
        }

        const slugRefFinal = adminDb.collection("slugs_reservados").doc(candidato);
        const restRef = adminDb.collection("restaurantes").doc(ownerUid);
        const publicRef = adminDb.collection("restaurantes_publicos").doc(ownerUid);

        const agora = new Date(agoraMs);
        const trialFim = new Date(
          agoraMs + (Number(freshData.validadeDias) || VALIDADE_CARTAO_DIAS) * 24 * 60 * 60 * 1000
        );

        const restauranteDoc = {
          id: ownerUid,
          ownerId: ownerUid,
          identidadeEstabelecimento,
          emailContato: emailConcessao || null,
          slug: candidato,
          nome: nomeEstabelecimento,
          plano: "pro",
          maxMesas: 20,
          maxPratos: 9999,
          maxItensMenu: 9999,
          trialInicioEm: agora.toISOString(),
          trialFimEm: trialFim.toISOString(),
          trialStatus: "ativo",
          licenca: {
            id: identidadeEstabelecimento || `TRIAL-${codigoHash.slice(0, 8).toUpperCase()}`,
            plano: "pro",
            limites: { maxPratos: 9999, maxItensMenu: 9999, maxMesas: 20 },
          },
          termsAcceptedAt: String(freshData.termsAcceptedAt || agora.toISOString()),
          termsVersion: String(freshData.termsVersion || "1.0.0"),
          configuracoes: {
            corPrimaria: "#087A35",
            tema: "light",
            capaUrl: "",
            modoOperacao: "hibrido",
          },
          criadoEm: FieldValue.serverTimestamp(),
          atualizadoEm: FieldValue.serverTimestamp(),
        };

        tx.create(restRef, restauranteDoc);
        tx.set(
          publicRef,
          montarPerfilPublico(ownerUid, {
            slug: candidato,
            nome: nomeEstabelecimento,
            plano: "pro",
            corPrimaria: "#087A35",
            modoOperacao: "hibrido",
          }),
          { merge: false }
        );
        tx.set(slugRefFinal, {
          slug: candidato,
          ownerId: ownerUid,
          restauranteNome: nomeEstabelecimento,
          criadoEm: FieldValue.serverTimestamp(),
        });
        tx.update(concessaoRef, {
          status: "ativa",
          restauranteId: ownerUid,
          slug: candidato,
          ativadoEm: agora.toISOString(),
          ultimoAcessoEm: agora.toISOString(),
          atualizadoEm: agora.toISOString(),
        });

        return candidato;
      });
    } else {
      await adminAuth.setCustomUserClaims(ownerUid, {
        role: "owner",
        restauranteId: ownerUid,
      });
      await concessaoRef.update({
        ultimoAcessoEm: new Date(agoraMs).toISOString(),
        atualizadoEm: new Date(agoraMs).toISOString(),
      });
    }

    let customToken: string | null = null;
    let sessionEmail: string | null = null;
    let sessionPassword: string | null = null;

    try {
      customToken = await adminAuth.createCustomToken(ownerUid, {
        role: "owner",
        restauranteId: ownerUid,
      });
    } catch (tokenErr) {
      // Em ambientes Cloud Run / Firebase App Hosting sem permissão iam.serviceAccounts.signBlob,
      // createCustomToken falha. Rotacionamos uma senha criptográfica descartável para autenticar
      // o mesmo UID com claims owner sem exigir e-mail nem senha do usuário.
      console.warn(
        "[validar-codigo] createCustomToken indisponível, usando credencial de sessão descartável:",
        tokenErr instanceof Error ? tokenErr.message : tokenErr
      );

      const userRecord = await adminAuth.getUser(ownerUid);
      const emailSessao =
        userRecord.email || `acesso-${ownerUid}@sessao.mayamenu.local`;
      const senhaSessao = `Mm!${crypto.randomBytes(24).toString("base64url")}`;

      await adminAuth.updateUser(ownerUid, {
        email: emailSessao,
        emailVerified: true,
        password: senhaSessao,
      });

      sessionEmail = emailSessao;
      sessionPassword = senhaSessao;
    }

    return NextResponse.json(
      {
        sucesso: true,
        authMode: customToken ? "custom_token" : "credentials",
        ...(customToken ? { customToken } : {}),
        ...(sessionEmail && sessionPassword
          ? { sessionEmail, sessionPassword }
          : {}),
        restauranteId: ownerUid,
        identidadeEstabelecimento,
        nomeEstabelecimento,
        slug: slugFinal,
        destino: "/admin/gerencial?secao=cardapio&onboarding=rapido",
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    console.error("[validar-codigo] Falha ao ativar/emitir sessão:", err);
    return NextResponse.json(
      {
        error:
          "Não foi possível concluir o acesso agora. Tente novamente em instantes ou fale com o suporte.",
      },
      { status: 503 }
    );
  }
}
