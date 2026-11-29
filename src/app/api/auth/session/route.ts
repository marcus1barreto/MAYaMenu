import { NextResponse } from "next/server";
import { adminAuth } from "@/lib/firebase-admin";

const SESSION_COOKIE_NAME = "__session";
const SESSION_COOKIE_MAX_AGE_SECONDS = 5 * 24 * 60 * 60; // 5 dias
const SESSION_COOKIE_MAX_AGE_MS = SESSION_COOKIE_MAX_AGE_SECONDS * 1000;

export async function POST(request: Request) {
  let idToken = "";

  const authHeader = request.headers.get("authorization") || "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (bearerMatch?.[1]) {
    idToken = bearerMatch[1].trim();
  } else {
    try {
      const body = (await request.json()) as { idToken?: unknown };
      if (typeof body?.idToken === "string") {
        idToken = body.idToken.trim();
      }
    } catch {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }
  }

  if (!idToken) {
    return NextResponse.json(
      { error: "Token de autenticação ausente." },
      { status: 401 }
    );
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken, true);
    if (decoded.firebase?.sign_in_provider === "anonymous") {
      return NextResponse.json(
        { error: "Sessão anônima não pode emitir cookie de sessão." },
        { status: 401 }
      );
    }

    const sessionCookie = await adminAuth.createSessionCookie(idToken, {
      expiresIn: SESSION_COOKIE_MAX_AGE_MS,
    });

    const response = NextResponse.json({
      ok: true,
      superadmin: decoded.superadmin === true,
    });

    response.cookies.set(SESSION_COOKIE_NAME, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
    });

    return response;
  } catch (err) {
    console.warn(
      "[api/auth/session] Falha ao emitir session cookie:",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { error: "Token Firebase inválido, expirado ou revogado." },
      { status: 401 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
