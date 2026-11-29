// src/lib/superadmin-session-server.ts
// Verificação criptográfica server-side do cookie HttpOnly `__session`
// usando Firebase Admin SDK (assinatura RS256, iss, aud, exp e revogação).

import { adminAuth } from "@/lib/firebase-admin";
import {
  avaliarClaimsSessaoSuperadmin,
  type ClaimsSessaoVerificadas,
  type ResultadoSessaoSuperadminProxy,
} from "@/lib/superadmin-auth";

export interface VerificarSessionCookieDeps {
  verifySessionCookie?: (
    cookie: string,
    checkRevoked?: boolean
  ) => Promise<ClaimsSessaoVerificadas>;
  nowMs?: number;
}

export async function verificarSessionCookieSuperadmin(
  sessionCookie?: string | null,
  deps?: VerificarSessionCookieDeps
): Promise<ResultadoSessaoSuperadminProxy> {
  if (!sessionCookie || typeof sessionCookie !== "string" || !sessionCookie.trim()) {
    return { autorizado: false, motivo: "sem_cookie" };
  }

  const verifyFn =
    deps?.verifySessionCookie ??
    ((cookie: string, checkRevoked = true) =>
      adminAuth.verifySessionCookie(cookie, checkRevoked));

  try {
    const decoded = await verifyFn(sessionCookie.trim(), true);
    return avaliarClaimsSessaoSuperadmin(decoded, deps?.nowMs ?? Date.now());
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: unknown }).code || "")
        : "";
    if (code === "auth/session-cookie-expired" || code === "auth/id-token-expired") {
      return { autorizado: false, motivo: "token_expirado" };
    }
    return { autorizado: false, motivo: "token_invalido" };
  }
}
