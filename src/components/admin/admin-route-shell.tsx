"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthProvider, useAuth } from "@/context/auth-context";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { QrAcessoSetorGate } from "@/components/auth/qr-acesso-setor-gate";
import { AdminDashboard, type ModoPainelAdmin } from "@/components/admin/admin-dashboard";
import { EstabelecimentoSuspensoView } from "@/components/admin/estabelecimento-suspenso-view";
import { TemaUsuarioProvider } from "@/context/tema-context";
import { getStatusPlanoComercial } from "@/lib/licenca-limites";
import {
  isEmailSuperAdmin,
  isPrivilegedSuperadminPath,
  isSafeInternalRedirect,
  sincronizarCookieSessao,
} from "@/lib/superadmin-auth";

interface AdminRouteShellProps {
  modo: ModoPainelAdmin;
  redirectRoot?: boolean;
}

function AdminRouteShellContent({ modo, redirectRoot = false }: AdminRouteShellProps) {
  const { user, restaurante, role, carregando, logout } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = searchParams.get("redirect");
  const secaoParam = searchParams.get("secao");
  const ehContaSuperAdmin = Boolean(
    user && !user.isAnonymous && (role === "superadmin" || isEmailSuperAdmin(user.email))
  );
  const alvoPrivilegiado = isPrivilegedSuperadminPath(redirectTarget);

  const navegarParaDestinoPrivilegiado = async (destino: string) => {
    try {
      if (user && !user.isAnonymous) {
        const token = await user.getIdToken();
        await sincronizarCookieSessao(token);
      }
    } catch {
      // Segue com o redirecionamento usando o cookie atual caso getIdToken falhe momentaneamente
    }
    router.replace(destino);
  };

  // Encaminhamento automático: ?redirect= válido, SuperAdmin sem loja, ou entrada raiz /admin -> /admin/operacao.
  useEffect(() => {
    if (carregando || !user || user.isAnonymous) return;
    const ehSessaoQrAdmin = user.uid.startsWith("qr_setor_admin_");
    if (user.uid.startsWith("pin_") || (user.uid.startsWith("qr_setor_") && !ehSessaoQrAdmin)) {
      return;
    }

    if (ehSessaoQrAdmin) {
      const planoSemOperacao = Boolean(
        restaurante && ["essencial", "trial_expired"].includes(getStatusPlanoComercial(restaurante))
      );
      if (planoSemOperacao) {
        if (modo !== "gerencial" || redirectRoot) router.replace("/admin/gerencial");
        return;
      }
      if (redirectRoot && restaurante) {
        const searchAtual =
          typeof window !== "undefined" ? window.location.search : "";
        router.replace(`/admin/operacao${searchAtual}`);
      }
      return;
    }

    // Essencial e acesso expirado só podem entrar no gerencial/cardápio,
    // mesmo quando alguém tenta abrir /admin/setup ou /admin/operacao diretamente.
    const planoSemOperacao = Boolean(
      restaurante &&
      !ehContaSuperAdmin &&
      ["essencial", "trial_expired"].includes(getStatusPlanoComercial(restaurante))
    );
    const destinoEhGerencial = typeof redirectTarget === "string" && redirectTarget.startsWith("/admin/gerencial");
    if (planoSemOperacao && (modo !== "gerencial" || redirectRoot || (redirectTarget && !destinoEhGerencial))) {
      router.replace(destinoEhGerencial ? redirectTarget : "/admin/gerencial");
      return;
    }

    const destinoAuto =
      isSafeInternalRedirect(redirectTarget) && (!alvoPrivilegiado || ehContaSuperAdmin)
        ? redirectTarget
        : ehContaSuperAdmin && !restaurante
          ? "/superadmin"
          : null;

    if (destinoAuto) {
      if (isPrivilegedSuperadminPath(destinoAuto)) {
        let cancelado = false;
        (async () => {
          try {
            const token = await user.getIdToken();
            if (!cancelado) await sincronizarCookieSessao(token);
          } catch {
            // Prossegue mesmo se getIdToken falhar momentaneamente
          }
          if (!cancelado) router.replace(destinoAuto);
        })();
        return () => {
          cancelado = true;
        };
      }
      router.replace(destinoAuto);
      return;
    }
    if (redirectRoot && restaurante) {
      const searchAtual =
        typeof window !== "undefined" ? window.location.search : "";
      router.replace(`/admin/operacao${searchAtual}`);
    }
  }, [carregando, user, redirectTarget, alvoPrivilegiado, ehContaSuperAdmin, restaurante, redirectRoot, router, modo]);

  if (carregando) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center text-neutral-900">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white font-black text-lg animate-pulse shadow-md shadow-blue-600/20">
            M
          </div>
          <div className="text-xs font-bold tracking-wider uppercase text-muted-foreground">
            Carregando Painel Administrativo...
          </div>
        </div>
      </div>
    );
  }

  // Usuário não autenticado ou cliente anônimo -> Login administrativo
  if (!user || user.isAnonymous) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4 selection:bg-blue-600 selection:text-white">
        <AdminLoginForm />
      </div>
    );
  }

  const ehSessaoQrAdmin = user.uid.startsWith("qr_setor_admin_");

  // QR Admin operacional: permitido em /admin/operacao e /admin/gerencial; bloqueado em /admin/setup (Pix, Equipe, Cobrança, QRs)
  if (ehSessaoQrAdmin && modo === "setup") {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm space-y-4 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-black text-xl">
            !
          </div>
          <h1 className="text-lg font-black text-neutral-900">
            Área restrita ao Proprietário
          </h1>
          <p className="text-sm text-neutral-600">
            O acesso via QR Admin é restrito à operação diária (Salão ao Vivo e Cardápio). Para alterar Pix, configurações da loja, equipe, assinatura ou QR Codes, entre com a conta do Proprietário.
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => router.replace("/admin/operacao")}
              className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition-colors"
            >
              Voltar para Operação ao Vivo
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="w-full h-10 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-bold text-xs transition-colors"
            >
              Sair do QR Admin e entrar como Proprietário
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Bloqueia sessões operacionais (/garcom ou /cozinha) no Painel Administrativo
  if (user.uid.startsWith("pin_") || (user.uid.startsWith("qr_setor_") && !ehSessaoQrAdmin)) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm space-y-4 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-black text-xl">
            !
          </div>
          <h1 className="text-lg font-black text-neutral-900">
            Sessão de equipe ativa neste navegador
          </h1>
          <p className="text-sm text-neutral-600">
            Você está conectado com um acesso de equipe (Garçom/Cozinha). Para acessar o Painel Administrativo sem conflito de permissões, entre com a conta do Proprietário.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition-colors"
          >
            Sair do perfil de equipe e entrar como Proprietário
          </button>
        </div>
      </div>
    );
  }

  // Conta autenticada de restaurante que tentou acessar /superadmin ou /hq pelo navegador
  if (!ehContaSuperAdmin && alvoPrivilegiado) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm space-y-4 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-black text-xl">
            !
          </div>
          <h1 className="text-lg font-black text-neutral-900">
            Conta atual sem permissão para esta área
          </h1>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Você está conectado com a conta <strong className="text-neutral-900">{user.email}</strong>. Para entrar na rota administrativa global, saia e entre com uma conta de operador autorizada.
          </p>
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={() => logout()}
              className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition-colors"
            >
              Sair e Entrar com Outra Conta
            </button>
            <button
              type="button"
              onClick={() => router.replace(restaurante ? "/admin/operacao" : "/")}
              className="w-full h-11 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-bold text-sm transition-colors"
            >
              {restaurante ? "Voltar para o Painel do Restaurante" : "Voltar para o Início"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Conta autenticada sem loja vinculada
  if (!restaurante) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm space-y-4 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center font-black text-xl">
            !
          </div>
          <h1 className="text-lg font-black text-neutral-900">
            {ehContaSuperAdmin
              ? "Redirecionando para o Painel SuperAdmin..."
              : "Nenhum restaurante vinculado a esta conta"}
          </h1>
          <p className="text-sm text-neutral-600 leading-relaxed">
            A conta conectada (<strong className="text-neutral-900">{user.email}</strong>) não possui um estabelecimento cadastrado. Para gerenciar cardápio, mesas e gerar QR Codes, entre com a conta do proprietário da loja.
          </p>
          <div className="flex flex-col gap-2 pt-1">
            {ehContaSuperAdmin && (
              <button
                type="button"
                onClick={() => void navegarParaDestinoPrivilegiado("/superadmin")}
                className="w-full h-11 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-sm transition-colors"
              >
                Ir para o Painel SuperAdmin
              </button>
            )}
            <button
              type="button"
              onClick={() => logout()}
              className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition-colors"
            >
              Trocar de Conta (Entrar como Proprietário)
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Enquanto redireciona de /admin -> /admin/operacao, evita flash de layout
  if (redirectRoot) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center text-neutral-900">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white font-black text-lg animate-pulse shadow-md shadow-blue-600/20">
            M
          </div>
          <div className="text-xs font-bold tracking-wider uppercase text-muted-foreground">
            Abrindo Operação do Salão...
          </div>
        </div>
      </div>
    );
  }

  // Guard de Suspensão de Estabelecimento em Tempo Real
  if (restaurante.suspenso || restaurante.configuracoes?.suspenso) {
    return <EstabelecimentoSuspensoView restaurante={restaurante} />;
  }

  return (
    <TemaUsuarioProvider scope="admin" fallbackTemaRestaurante={restaurante.configuracoes?.tema}>
      <AdminDashboard modo={modo} secaoInicial={secaoParam || undefined} />
    </TemaUsuarioProvider>
  );
}

export function AdminRouteShell({ modo, redirectRoot = false }: AdminRouteShellProps) {
  return (
    <AuthProvider>
      <Suspense
        fallback={
          <div className="mayamenu-interno min-h-screen bg-neutral-50 flex items-center justify-center text-neutral-900">
            <div className="flex flex-col items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white font-black text-lg animate-pulse shadow-md">
                M
              </div>
              <div className="text-xs font-bold tracking-wider uppercase text-neutral-500">
                Carregando Painel...
              </div>
            </div>
          </div>
        }
      >
        <div className="mayamenu-interno">
          <QrAcessoSetorGate setor="admin">
            <AdminRouteShellContent modo={modo} redirectRoot={redirectRoot} />
          </QrAcessoSetorGate>
        </div>
      </Suspense>
    </AuthProvider>
  );
}
