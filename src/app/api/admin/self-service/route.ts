import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { normalizarConfigSelfService } from "@/lib/self-service-engine";
import type { ConfigSelfService } from "@/types";

function extrairBearerToken(request: Request): string {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return "";
  return header.slice(7).trim();
}

/**
 * PATCH /api/admin/self-service
 * Configura modalidades, preços vigentes e taras de recipientes do Self-Service Assistido
 * em restaurantes/{uid} e espelha para leitura pública em restaurantes_publicos/{uid}.
 */
export async function PATCH(request: Request) {
  const token = extrairBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let uid = "";
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    uid = decoded.uid;
    if (decoded.firebase?.sign_in_provider === "anonymous") {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  }

  if (uid.startsWith("qr_setor_") || uid.startsWith("pin_")) {
    return NextResponse.json(
      { error: "Apenas a sessão principal (Nave-Mãe) pode configurar o self-service." },
      { status: 403 }
    );
  }

  let body: { selfService?: Partial<ConfigSelfService> } = {};
  try {
    body = (await request.json()) as { selfService?: Partial<ConfigSelfService> };
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  if (!body.selfService || typeof body.selfService !== "object") {
    return NextResponse.json(
      { error: "Payload de configuração self-service ausente." },
      { status: 400 }
    );
  }

  const configNorm = normalizarConfigSelfService(body.selfService);
  if (configNorm.ativo) {
    if (configNorm.modalidadesAtivas.length === 0) {
      return NextResponse.json(
        { error: "Selecione pelo menos uma modalidade de cobrança para ativar o self-service." },
        { status: 400 }
      );
    }
    if (configNorm.modalidadesAtivas.includes("peso") && configNorm.precoKg <= 0) {
      return NextResponse.json(
        { error: "Informe um preço por kg maior que zero." },
        { status: 400 }
      );
    }
    if (configNorm.modalidadesAtivas.includes("preco_fixo") && configNorm.precoFixo <= 0) {
      return NextResponse.json(
        { error: "Informe um valor de preço fixo maior que zero." },
        { status: 400 }
      );
    }
    if (configNorm.modalidadesAtivas.includes("unidade") && configNorm.precoUnidade <= 0) {
      return NextResponse.json(
        { error: "Informe um valor unitário maior que zero." },
        { status: 400 }
      );
    }
  }

  const restRef = adminDb.collection("restaurantes").doc(uid);
  const restSnap = await restRef.get();
  if (!restSnap.exists) {
    return NextResponse.json({ error: "Estabelecimento não encontrado." }, { status: 404 });
  }

  const restData = restSnap.data() || {};
  if (restData.ownerId && restData.ownerId !== uid) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const agoraIso = new Date().toISOString();
  await Promise.all([
    restRef.set(
      {
        configuracoes: {
          selfService: configNorm,
        },
        atualizadoEm: agoraIso,
      },
      { merge: true }
    ),
    adminDb
      .collection("restaurantes_publicos")
      .doc(uid)
      .set(
        {
          configuracoes: {
            selfService: configNorm,
          },
        },
        { merge: true }
      ),
  ]);

  return NextResponse.json(
    {
      ok: true,
      selfService: configNorm,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
