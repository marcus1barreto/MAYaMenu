import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verificarSessionCookieSuperadmin } from "@/lib/superadmin-session-server";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // 1. Intercepta tanto /hq quanto /superadmin (e sub-rotas)
  if (path.startsWith("/hq") || path.startsWith("/superadmin")) {
    // Bypass explícito somente para suíte E2E local com ?e2e=true fora de produção
    if (
      process.env.NODE_ENV !== "production" &&
      request.nextUrl.searchParams.get("e2e") === "true"
    ) {
      return NextResponse.next();
    }

    const sessionCookie = request.cookies.get("__session")?.value;
    const avaliacao = await verificarSessionCookieSuperadmin(sessionCookie);

    if (!avaliacao.autorizado) {
      // Redireciona ao fluxo seguro de login/troca de conta em /admin em vez de travar em 404 sem saída
      const loginUrl = new URL("/admin", request.url);
      loginUrl.searchParams.set("redirect", path);
      if (avaliacao.motivo === "conta_sem_permissao") {
        loginUrl.searchParams.set("motivo", "conta_sem_permissao");
      }
      return NextResponse.redirect(loginUrl);
    }

    // Operador verificado criptograficamente com claim superadmin === true.
    return NextResponse.next();
  }

  return NextResponse.next();
}

// Exportações retrocompatíveis para convenções Proxy e Middleware
export { proxy as middleware };
export default proxy;

export const config = {
  // Aplica o proxy/middleware na raiz do painel HQ, SuperAdmin e sub-rotas
  matcher: ["/hq/:path*", "/superadmin/:path*"],
};
