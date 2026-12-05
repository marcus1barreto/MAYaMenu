import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

function extrairBearerToken(request: Request): string {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return "";
  return header.slice(7).trim();
}

/**
 * Registra ou renova a sessão exclusiva de topo ("Nave-Mãe") do proprietário.
 * Apenas 1 sessão principal pode permanecer ativa por estabelecimento:
 * ao registrar uma nova, qualquer sessão Nave-Mãe anterior detecta a troca em tempo real e é encerrada.
 */
export async function POST(request: Request) {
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

  // Satélites (QR de setor e PIN de equipe) nunca podem assumir a Nave-Mãe
  if (uid.startsWith("qr_setor_") || uid.startsWith("pin_")) {
    return NextResponse.json(
      { error: "Sessões de setor não têm permissão de Nave-Mãe." },
      { status: 403 }
    );
  }

  let body: { sessaoId?: string } = {};
  try {
    body = (await request.json()) as { sessaoId?: string };
  } catch {
    // Corpo opcional
  }

  const sessaoInformada =
    typeof body.sessaoId === "string" && /^[a-f0-9-]{16,64}$/i.test(body.sessaoId.trim())
      ? body.sessaoId.trim()
      : "";

  const restRef = adminDb.collection("restaurantes").doc(uid);
  const restSnap = await restRef.get();
  if (!restSnap.exists) {
    return NextResponse.json(
      { error: "Estabelecimento não encontrado para este proprietário." },
      { status: 404 }
    );
  }

  const restData = restSnap.data() || {};
  if (restData.ownerId && restData.ownerId !== uid) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const sessaoTopoId = sessaoInformada || crypto.randomBytes(12).toString("hex");
  const iniciadaEm = new Date().toISOString();

  await restRef.set(
    {
      sessaoTopoAtiva: {
        id: sessaoTopoId,
        iniciadaEm,
      },
    },
    { merge: true }
  );

  return NextResponse.json(
    {
      ok: true,
      sessaoTopoId,
      iniciadaEm,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
