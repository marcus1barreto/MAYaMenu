import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

function extrairBearerToken(request: Request): string {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return "";
  return header.slice(7).trim();
}

function normalizarWhatsapp(raw: unknown): string {
  const digitos = String(raw || "").replace(/\D/g, "").slice(0, 15);
  return digitos;
}

/**
 * PATCH /api/admin/perfil-loja
 * Atualiza dados públicos básicos da loja (como WhatsApp comercial para o Modo Vitrine)
 * em restaurantes/{uid} e espelha em restaurantes_publicos/{uid} via Admin SDK.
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
      { error: "Apenas a Nave-Mãe pode alterar dados da loja." },
      { status: 403 }
    );
  }

  let body: { whatsapp?: string } = {};
  try {
    body = (await request.json()) as { whatsapp?: string };
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const whatsapp = normalizarWhatsapp(body.whatsapp);
  if (whatsapp.length > 0 && whatsapp.length < 10) {
    return NextResponse.json(
      { error: "Informe um WhatsApp válido com DDD (ex.: 85999999999) ou deixe em branco." },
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

  const agoraIso = new Date().toISOString();
  await Promise.all([
    restRef.set({ whatsapp, atualizadoEm: agoraIso }, { merge: true }),
    adminDb
      .collection("restaurantes_publicos")
      .doc(uid)
      .set({ whatsapp }, { merge: true }),
  ]);

  return NextResponse.json(
    { ok: true, whatsapp },
    { headers: { "Cache-Control": "no-store" } }
  );
}
