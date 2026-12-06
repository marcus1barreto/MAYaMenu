import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

const JANELA_ONLINE_MS = 5 * 60 * 1000; // 5 minutos sem heartbeat = offline

function extrairBearerToken(request: Request): string {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return "";
  return header.slice(7).trim();
}

function resumirDispositivo(ua: string): string {
  const s = ua || "";
  const so = /android/i.test(s)
    ? "Android"
    : /iphone|ipad|ios/i.test(s)
      ? "iOS"
      : /windows/i.test(s)
        ? "Windows"
        : /mac os|macintosh/i.test(s)
          ? "Mac"
          : /linux/i.test(s)
            ? "Linux"
            : "Dispositivo";
  const nav = /edg/i.test(s)
    ? "Edge"
    : /chrome|crios/i.test(s)
      ? "Chrome"
      : /safari/i.test(s)
        ? "Safari"
        : /firefox/i.test(s)
          ? "Firefox"
          : "Navegador";
  return `${so} • ${nav}`;
}

/**
 * POST /api/admin/presenca
 * Heartbeat dos terminais satélites (Cozinha, Garçom, Operação QR) para monitoramento na Nave-Mãe.
 */
export async function POST(request: Request) {
  const token = extrairBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let uid = "";
  let claimRestauranteId = "";
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    uid = decoded.uid;
    claimRestauranteId =
      typeof decoded.restauranteId === "string" ? decoded.restauranteId : "";
    if (decoded.firebase?.sign_in_provider === "anonymous") {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  }

  let body: {
    sessaoId?: string;
    restauranteId?: string;
    setor?: "cozinha" | "garcom" | "admin";
    colaboradorNome?: string;
    colaboradorId?: string;
  } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const restauranteId = claimRestauranteId || String(body.restauranteId || "").trim();
  const sessaoId = String(body.sessaoId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  const setor =
    body.setor === "cozinha" || body.setor === "garcom" || body.setor === "admin"
      ? body.setor
      : null;

  if (!restauranteId || !sessaoId || !setor) {
    return NextResponse.json({ error: "Parâmetros incompletos." }, { status: 400 });
  }

  const sessaoRef = adminDb
    .collection("restaurantes")
    .doc(restauranteId)
    .collection("sessoes_ativas")
    .doc(sessaoId);

  const existente = await sessaoRef.get();
  if (existente.exists && existente.data()?.revogada === true) {
    return NextResponse.json(
      { ok: false, revogada: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const agoraMs = Date.now();
  const agoraIso = new Date(agoraMs).toISOString();
  const colaboradorNome =
    String(body.colaboradorNome || "").trim().slice(0, 80) ||
    (setor === "admin" ? "Terminal Operacional" : "Colaborador");
  const colaboradorId = String(body.colaboradorId || "").trim().slice(0, 80) || null;
  const dispositivo = resumirDispositivo(request.headers.get("user-agent") || "");

  await sessaoRef.set(
    {
      id: sessaoId,
      uid,
      setor,
      colaboradorNome,
      colaboradorId,
      dispositivo,
      conectadoEm: existente.exists ? existente.data()?.conectadoEm || agoraIso : agoraIso,
      ultimoSinalEm: agoraIso,
      ultimoSinalMs: agoraMs,
      revogada: false,
    },
    { merge: true }
  );

  return NextResponse.json(
    { ok: true, revogada: false, ultimoSinalEm: agoraIso },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * GET /api/admin/presenca
 * Lista os colaboradores/terminais conectados nos últimos 5 minutos para a Nave-Mãe.
 */
export async function GET(request: Request) {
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
      { error: "Apenas a Nave-Mãe pode monitorar pessoal logado." },
      { status: 403 }
    );
  }

  const limiteMs = Date.now() - JANELA_ONLINE_MS;
  const snap = await adminDb
    .collection("restaurantes")
    .doc(uid)
    .collection("sessoes_ativas")
    .where("ultimoSinalMs", ">=", limiteMs)
    .get();

  const sessoes = snap.docs
    .map((d) => d.data())
    .filter((d) => d.revogada !== true)
    .sort((a, b) => Number(b.ultimoSinalMs || 0) - Number(a.ultimoSinalMs || 0))
    .map((d) => ({
      id: String(d.id || ""),
      uid: String(d.uid || ""),
      setor: String(d.setor || ""),
      colaboradorNome: String(d.colaboradorNome || "Colaborador"),
      dispositivo: String(d.dispositivo || "Dispositivo"),
      conectadoEm: String(d.conectadoEm || ""),
      ultimoSinalEm: String(d.ultimoSinalEm || ""),
      ultimoSinalMs: Number(d.ultimoSinalMs || 0),
    }));

  return NextResponse.json(
    { ok: true, sessoes },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * DELETE /api/admin/presenca?sessaoId=...
 * Permite à Nave-Mãe desconectar imediatamente um aparelho/colaborador logado.
 */
export async function DELETE(request: Request) {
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
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const url = new URL(request.url);
  const sessaoId = String(url.searchParams.get("sessaoId") || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "");

  if (!sessaoId) {
    return NextResponse.json({ error: "sessaoId obrigatório." }, { status: 400 });
  }

  const sessaoRef = adminDb
    .collection("restaurantes")
    .doc(uid)
    .collection("sessoes_ativas")
    .doc(sessaoId);

  const snap = await sessaoRef.get();
  if (!snap.exists) {
    return NextResponse.json({ ok: true });
  }

  const alvoUid = String(snap.data()?.uid || "");
  await sessaoRef.set(
    {
      revogada: true,
      revogadaEm: new Date().toISOString(),
    },
    { merge: true }
  );

  // Revoga refresh tokens se for uma sessão de colaborador/satélite (nunca revoga o próprio owner)
  if (alvoUid && alvoUid !== uid) {
    await adminAuth.revokeRefreshTokens(alvoUid).catch(() => {});
  }

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
