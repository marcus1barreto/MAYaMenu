import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { getLimitesLicenca } from "@/lib/licenca-limites";

function extrairBearerToken(request: Request): string {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return "";
  return header.slice(7).trim();
}

/**
 * PATCH /api/admin/mesas-salao
 * Persiste a quantidade real de mesas operacionais do salão (1 até maxMesas do plano)
 * via Admin SDK, sem exigir abertura de regras client-side em firestore.rules.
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
      { error: "Apenas a Nave-Mãe (proprietário) pode alterar a quantidade de mesas." },
      { status: 403 }
    );
  }

  let body: { quantidadeMesasSalao?: number } = {};
  try {
    body = (await request.json()) as { quantidadeMesasSalao?: number };
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const solicitada = Number(body.quantidadeMesasSalao);
  if (!Number.isFinite(solicitada) || solicitada < 1) {
    return NextResponse.json(
      { error: "Informe uma quantidade válida (mínimo 1 mesa)." },
      { status: 400 }
    );
  }

  const restRef = adminDb.collection("restaurantes").doc(uid);
  const restSnap = await restRef.get();
  if (!restSnap.exists) {
    return NextResponse.json(
      { error: "Estabelecimento não encontrado." },
      { status: 404 }
    );
  }

  const restData = restSnap.data() || {};
  if (restData.ownerId && restData.ownerId !== uid) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { maxMesas } = getLimitesLicenca(restData);
  const teto = Math.max(1, maxMesas);
  const valorValido = Math.max(1, Math.min(teto, Math.floor(solicitada)));

  await restRef.set(
    {
      configuracoes: {
        quantidadeMesasSalao: valorValido,
      },
    },
    { merge: true }
  );

  return NextResponse.json(
    {
      ok: true,
      quantidadeMesasSalao: valorValido,
      capacidadeLicenciada: teto,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
