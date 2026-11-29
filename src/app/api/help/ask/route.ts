import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import {
  extrairIpClienteConfiavel,
  gerarChaveIpHash,
  verificarRateLimitMemoriaLimitada,
  type EntradaRateMemoria,
} from "@/lib/api-server-utils";
import { responderHelpContextual } from "@/modules/help/help-ai-service";
import type { HelpAskRequest, HelpHistoricoMensagem } from "@/modules/help/help-suggestions";
import type { TenantModulos } from "@/types";

const JANELA_RATE_MS = 15 * 60 * 1000; // 15 minutos
const MAX_PERGUNTAS_JANELA = 15;
const MAX_ENTRADAS_MEMORIA = 2000;

// Fallback em memória estritamente limitado caso o Firestore Admin não esteja disponível em dev local
const rateMemoria = new Map<string, EntradaRateMemoria>();

function extrairChaveCliente(request: Request, uid?: string | null): string {
  if (uid) return `uid_${uid.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64)}`;
  return gerarChaveIpHash(extrairIpClienteConfiavel(request));
}

async function verificarRateLimitHelp(chave: string): Promise<boolean> {
  const agora = Date.now();
  try {
    const ref = adminDb.collection("_help_ia_rate_limits").doc(chave);
    const permitido = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists ? snap.data() || {} : {};
      const inicio = Number(data.janelaIniciadaEm) || 0;
      const expirada = !inicio || agora - inicio > JANELA_RATE_MS;
      const atual = expirada ? 0 : Number(data.contagem) || 0;
      if (atual >= MAX_PERGUNTAS_JANELA) return false;

      tx.set(
        ref,
        {
          contagem: atual + 1,
          janelaIniciadaEm: expirada ? agora : inicio,
          atualizadoEm: agora,
        },
        { merge: true }
      );
      return true;
    });
    return permitido;
  } catch (err) {
    console.warn("[help/ask] Fallback de rate-limit em memória:", err instanceof Error ? err.message : err);
    return verificarRateLimitMemoriaLimitada(
      rateMemoria,
      chave,
      JANELA_RATE_MS,
      MAX_PERGUNTAS_JANELA,
      agora,
      MAX_ENTRADAS_MEMORIA
    );
  }
}

export async function POST(request: Request) {
  let body: HelpAskRequest;
  try {
    body = (await request.json()) as HelpAskRequest;
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 }
    );
  }

  const pergunta = typeof body?.pergunta === "string" ? body.pergunta.trim() : "";
  if (pergunta.length < 3) {
    return NextResponse.json(
      { error: "Digite sua dúvida com pelo menos 3 caracteres." },
      { status: 400 }
    );
  }
  if (pergunta.length > 800) {
    return NextResponse.json(
      { error: "Sua pergunta ultrapassa o limite de 800 caracteres." },
      { status: 400 }
    );
  }

  // Autenticação opcional: se o usuário estiver logado, aproveitamos módulos reais do tenant
  let uid: string | null = null;
  let modulosDoTenant: Partial<TenantModulos> | undefined =
    body.modulosAtivos && typeof body.modulosAtivos === "object"
      ? body.modulosAtivos
      : undefined;
  let entidadeId =
    typeof body.entidadeId === "string" && !body.entidadeId.includes("/")
      ? body.entidadeId.trim().slice(0, 128)
      : undefined;

  const authHeader = request.headers.get("authorization") || "";
  const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (tokenMatch?.[1]) {
    try {
      const decoded = await adminAuth.verifyIdToken(tokenMatch[1].trim());
      if (decoded.firebase?.sign_in_provider !== "anonymous") {
        uid = decoded.uid;
        if (entidadeId) {
          const restSnap = await adminDb.collection("restaurantes").doc(entidadeId).get();
          if (restSnap.exists) {
            const restData = restSnap.data() || {};
            if (restData.ownerId === uid || decoded.superadmin === true) {
              if (restData.modulos && typeof restData.modulos === "object") {
                modulosDoTenant = restData.modulos as Partial<TenantModulos>;
              }
            }
          }
        }
      }
    } catch {
      // Token opcional inválido não impede ajuda básica pública
      uid = null;
      entidadeId = undefined;
    }
  }

  const chaveRate = extrairChaveCliente(request, uid);
  const permitido = await verificarRateLimitHelp(chaveRate);
  if (!permitido) {
    return NextResponse.json(
      {
        error:
          "Você atingiu o limite temporário de consultas ao assistente. Aguarde alguns minutos ou abra um ticket com um especialista.",
      },
      { status: 429 }
    );
  }

  const historicoSeguro: HelpHistoricoMensagem[] = Array.isArray(body.historico)
    ? body.historico
        .filter(
          (item): item is HelpHistoricoMensagem =>
            Boolean(item) &&
            (item.papel === "usuario" || item.papel === "assistente") &&
            typeof item.texto === "string" &&
            item.texto.trim().length > 0
        )
        .slice(-6)
        .map((item) => ({
          papel: item.papel,
          texto: item.texto.trim().slice(0, 400),
        }))
    : [];

  const resposta = await responderHelpContextual({
    pergunta,
    rotaAtual: typeof body.rotaAtual === "string" ? body.rotaAtual : "/",
    entidadeId,
    modulosAtivos: modulosDoTenant,
    historico: historicoSeguro,
  });

  return NextResponse.json(resposta);
}
