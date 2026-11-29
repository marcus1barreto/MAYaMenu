import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import {
  AI_MENU_DAILY_QUOTA,
  estruturarCardapioComFoundry,
  extrairMarkdownComDocumentIntelligence,
  normalizarEndpointAzure,
  validarArquivoCardapioIA,
} from "@/lib/menu-ai-importer";

function obterDataHojeFortaleza(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function verificarPermissaoGestaoRestaurante(
  restauranteId: string,
  uid: string,
  claims: Record<string, unknown>
): Promise<{ existe: boolean; autorizado: boolean }> {
  const restRef = adminDb.collection("restaurantes").doc(restauranteId);
  const restSnap = await restRef.get();
  if (!restSnap.exists) {
    return { existe: false, autorizado: false };
  }

  if (claims.superadmin === true) {
    return { existe: true, autorizado: true };
  }

  const restData = restSnap.data() || {};
  if (restData.ownerId === uid) {
    return { existe: true, autorizado: true };
  }

  const equipeSnap = await restRef.collection("equipe").doc(uid).get();
  if (!equipeSnap.exists) {
    return { existe: true, autorizado: false };
  }

  const membro = equipeSnap.data() || {};
  const role = typeof membro.role === "string" ? membro.role.toLowerCase() : "";
  const ativo = membro.ativo === true;
  return {
    existe: true,
    autorizado: ativo && (role === "owner" || role === "admin"),
  };
}

export async function POST(request: Request) {
  // 1. Autenticação estrita via Bearer idToken
  const authHeader = request.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();

  if (!idToken) {
    return NextResponse.json(
      { error: "Token de autenticação ausente." },
      { status: 401 }
    );
  }

  let uid = "";
  let claims: Record<string, unknown> = {};
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (decoded.firebase?.sign_in_provider === "anonymous") {
      return NextResponse.json(
        { error: "Sessão anônima não autorizada para importar cardápio." },
        { status: 401 }
      );
    }
    uid = decoded.uid;
    claims = decoded as unknown as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Token Firebase inválido ou expirado." },
      { status: 401 }
    );
  }

  // 2. Validação do FormData e arquivo (antes de acionar o Azure)
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição deve ser multipart/form-data." },
      { status: 400 }
    );
  }

  const tenantRaw = formData.get("tenantId") ?? formData.get("restauranteId");
  const tenantId = typeof tenantRaw === "string" ? tenantRaw.trim() : "";
  if (!tenantId || tenantId.includes("/")) {
    return NextResponse.json(
      { error: "Identificador do restaurante (tenantId) inválido." },
      { status: 400 }
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { error: "Arquivo do cardápio (file) é obrigatório." },
      { status: 400 }
    );
  }

  const validacaoArquivo = validarArquivoCardapioIA(
    fileEntry.type,
    fileEntry.size
  );
  if (!validacaoArquivo.valido) {
    return NextResponse.json(
      { error: validacaoArquivo.erro },
      { status: 400 }
    );
  }

  // 3. Autorização no restaurante alvo (owner ou admin)
  const permissao = await verificarPermissaoGestaoRestaurante(
    tenantId,
    uid,
    claims
  );
  if (!permissao.existe) {
    return NextResponse.json(
      { error: "Estabelecimento não encontrado." },
      { status: 404 }
    );
  }
  if (!permissao.autorizado) {
    return NextResponse.json(
      { error: "Você não tem permissão para importar cardápio neste estabelecimento." },
      { status: 403 }
    );
  }

  // 4. Verifica se as variáveis do Azure estão configuradas antes de consumir cota
  const temDocIntel = Boolean(
    process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT?.trim() &&
      process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY?.trim()
  );
  const temFoundry = Boolean(
    process.env.AZURE_OPENAI_ENDPOINT?.trim() &&
      process.env.AZURE_OPENAI_API_KEY?.trim()
  );
  if (!temDocIntel || !temFoundry) {
    return NextResponse.json(
      {
        error:
          "Integração Azure incompleta no servidor. Configure AZURE_DOCUMENT_INTELLIGENCE_* e AZURE_OPENAI_*.",
      },
      { status: 503 }
    );
  }

  try {
    normalizarEndpointAzure(
      process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT,
      "AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT"
    );
    normalizarEndpointAzure(
      process.env.AZURE_OPENAI_ENDPOINT,
      "AZURE_OPENAI_ENDPOINT"
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Configuração inválida dos endpoints do Azure no servidor.",
      },
      { status: 503 }
    );
  }

  // 5. Controle transacional de cota diária (10 importações/dia por restaurante)
  const hoje = obterDataHojeFortaleza();
  const usageRef = adminDb
    .collection("restaurantes")
    .doc(tenantId)
    .collection("ai_usage")
    .doc(hoje);

  let remainingDailyQuota = 0;
  try {
    remainingDailyQuota = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(usageRef);
      const countAtual = snap.exists ? Number(snap.data()?.count || 0) : 0;
      if (countAtual >= AI_MENU_DAILY_QUOTA) {
        throw new Error("QUOTA_EXCEEDED");
      }
      const novoCount = countAtual + 1;
      tx.set(
        usageRef,
        {
          count: novoCount,
          ultimaImportacaoPor: uid,
          atualizadoEm: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return Math.max(0, AI_MENU_DAILY_QUOTA - novoCount);
    });
  } catch (err) {
    if (err instanceof Error && err.message === "QUOTA_EXCEEDED") {
      return NextResponse.json(
        {
          error: `Limite diário de ${AI_MENU_DAILY_QUOTA} importações por IA atingido hoje. Tente novamente amanhã.`,
        },
        { status: 429 }
      );
    }
    throw err;
  }

  // 6. Pipeline Azure Document Intelligence (OCR) -> Microsoft Foundry (JSON estrito)
  try {
    const buffer = await fileEntry.arrayBuffer();
    const markdownOcr = await extrairMarkdownComDocumentIntelligence(
      buffer,
      fileEntry.type
    );
    const resultado = await estruturarCardapioComFoundry(
      markdownOcr,
      remainingDailyQuota
    );

    return NextResponse.json(resultado, { status: 200 });
  } catch (err) {
    console.error("Erro no importador de cardápio IA:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Erro interno ao processar o cardápio com IA.",
      },
      { status: 502 }
    );
  }
}
