// src/lib/superadmin-auth.ts
// Helpers client-safe para roteamento e avaliação de claims já verificadas
// criptograficamente no servidor (src/lib/superadmin-session-server.ts).

export const EMAILS_SUPERADMIN_AUTORIZADOS = [
  "admin@mayamenu.com",
  "marcus1fialho@gmail.com",
];

export function isEmailSuperAdmin(email?: string | null): boolean {
  if (!email) return false;
  return EMAILS_SUPERADMIN_AUTORIZADOS.includes(email.trim().toLowerCase());
}

export function isSafeInternalRedirect(target?: string | null): target is string {
  if (!target || typeof target !== "string") return false;
  if (!target.startsWith("/") || target.startsWith("//") || target.includes("\\")) {
    return false;
  }
  if (/[\u0000-\u001f\u007f]/.test(target)) {
    return false;
  }
  try {
    const parsed = new URL(target, "https://internal.local");
    return parsed.origin === "https://internal.local" && parsed.pathname.startsWith("/");
  } catch {
    return false;
  }
}

export function isPrivilegedSuperadminPath(target?: string | null): boolean {
  if (!isSafeInternalRedirect(target)) return false;
  return (
    target === "/superadmin" ||
    target.startsWith("/superadmin/") ||
    target === "/hq" ||
    target.startsWith("/hq/")
  );
}

export type MotivoSessaoSuperadmin =
  | "autorizado"
  | "sem_cookie"
  | "token_invalido"
  | "token_expirado"
  | "anonimo"
  | "conta_sem_permissao";

export interface ResultadoSessaoSuperadminProxy {
  autorizado: boolean;
  motivo: MotivoSessaoSuperadmin;
  email?: string;
}

export interface ClaimsSessaoVerificadas {
  email?: unknown;
  superadmin?: unknown;
  exp?: unknown;
  firebase?: { sign_in_provider?: unknown };
}

/**
 * Avalia claims JÁ verificadas criptograficamente via Firebase Admin SDK
 * (`verifySessionCookie`). Exige `exp` numérico futuro obrigatório e
 * claim booleana `superadmin === true`.
 */
export function avaliarClaimsSessaoSuperadmin(
  decodedClaims?: ClaimsSessaoVerificadas | null,
  nowMs: number = Date.now()
): ResultadoSessaoSuperadminProxy {
  if (!decodedClaims || typeof decodedClaims !== "object") {
    return { autorizado: false, motivo: "token_invalido" };
  }

  // Exige `exp` explícito e ainda não expirado (nunca permite token sem expiração)
  if (
    typeof decodedClaims.exp !== "number" ||
    !Number.isFinite(decodedClaims.exp) ||
    decodedClaims.exp * 1000 <= nowMs
  ) {
    return { autorizado: false, motivo: "token_expirado" };
  }

  const temClaimSuperadmin = decodedClaims.superadmin === true;
  const email =
    typeof decodedClaims.email === "string"
      ? decodedClaims.email.trim().toLowerCase()
      : "";
  const ehAnonimo =
    decodedClaims.firebase?.sign_in_provider === "anonymous" ||
    (!email && !temClaimSuperadmin);

  if (ehAnonimo) {
    return { autorizado: false, motivo: "anonimo" };
  }

  if (temClaimSuperadmin) {
    return { autorizado: true, motivo: "autorizado", ...(email ? { email } : {}) };
  }

  return {
    autorizado: false,
    motivo: "conta_sem_permissao",
    ...(email ? { email } : {}),
  };
}

let ultimoTokenSincronizado: string | null | undefined = undefined;
let promessaSyncEmCurso: Promise<boolean> | null = null;

/**
 * Sincroniza a sessão do navegador com o cookie HttpOnly `__session` via `/api/auth/session`
 * (sem jamais expor o token em `document.cookie`).
 */
export async function sincronizarCookieSessao(
  idToken: string | null
): Promise<boolean> {
  if (typeof window === "undefined") return false;

  const tokenLimpo = typeof idToken === "string" && idToken.trim() ? idToken.trim() : null;

  if (tokenLimpo === ultimoTokenSincronizado && promessaSyncEmCurso) {
    return promessaSyncEmCurso;
  }

  const execucao = (async () => {
    try {
      if (tokenLimpo) {
        // Remove eventual cookie legado gravado via JS em versões anteriores
        if (typeof document !== "undefined") {
          document.cookie = "__session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
        }
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: tokenLimpo }),
          credentials: "same-origin",
        });
        if (res.ok) {
          ultimoTokenSincronizado = tokenLimpo;
          return true;
        }
        return false;
      }

      if (typeof document !== "undefined") {
        document.cookie = "__session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      }
      const res = await fetch("/api/auth/session", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        ultimoTokenSincronizado = null;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  })();

  promessaSyncEmCurso = execucao;
  return execucao;
}
