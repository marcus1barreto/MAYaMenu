"use client";

import { QrAcessoSetorGate } from "@/components/auth/qr-acesso-setor-gate";

import { useState, useEffect } from "react";
import Link from "next/link";
import { AuthProvider, useAuth } from "@/context/auth-context";
import { KdsView } from "@/components/admin/kds-view";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { PinLockGuard } from "@/components/salao/pin-lock-guard";
import { getStatusPlanoComercial } from "@/lib/licenca-limites";
import { EstabelecimentoSuspensoView } from "@/components/admin/estabelecimento-suspenso-view";
import { TemaUsuarioProvider } from "@/context/tema-context";
import { Button } from "@/components/ui/button";

function CozinhaPageContent() {
  const { user, restaurante, role, carregando } = useAuth();
  const [usarLoginAdmin, setUsarLoginAdmin] = useState(false);
  const [agoraPlano, setAgoraPlano] = useState(0);

  useEffect(() => {
    setAgoraPlano(Date.now());
    const intervalo = window.setInterval(() => setAgoraPlano(Date.now()), 60_000);
    return () => window.clearInterval(intervalo);
  }, []);

  if (carregando) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center text-neutral-900">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-400 flex items-center justify-center text-neutral-950 font-bold text-lg animate-pulse shadow-md shadow-amber-500/20">
            K
          </div>
          <div className="text-xs font-bold tracking-wider uppercase text-muted-foreground">
            {restaurante?.especializacao === "acaiteria"
              ? "Carregando Estação de Montagem..."
              : "Carregando KDS da Cozinha..."}
          </div>
        </div>
      </div>
    );
  }

  // Se o usuário optar explicitamente pelo login de e-mail/senha
  if (usarLoginAdmin && (!user || user.isAnonymous)) {
    return (
      <div className="min-h-screen bg-neutral-50 flex flex-col items-center justify-center p-4">
        <div className="mb-6 text-center text-neutral-500 max-w-sm text-xs">
          Identifique-se com sua conta de acesso do restaurante.
        </div>
        <AdminLoginForm />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setUsarLoginAdmin(false)}
          className="mt-4 text-xs text-neutral-500 hover:text-neutral-900"
        >
          Voltar para Acesso por PIN / Crachá
        </Button>
      </div>
    );
  }

  // Guard de Suspensão de Estabelecimento em Tempo Real
  if (restaurante && (restaurante.suspenso || restaurante.configuracoes?.suspenso)) {
    return <EstabelecimentoSuspensoView restaurante={restaurante} />;
  }

  const statusPlanoComercial = restaurante ? getStatusPlanoComercial(restaurante, agoraPlano) : "legacy";
  const planoPermiteOperacao = ["trial", "pro", "legacy"].includes(statusPlanoComercial);
  if (restaurante && !planoPermiteOperacao) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm text-center space-y-3">
          <h1 className="text-lg font-black text-neutral-900">KDS indisponível neste plano</h1>
          <p className="text-sm text-neutral-600">O Essencial inclui somente o cardápio digital. Contrate o Pro para reativar a cozinha e a operação do restaurante.</p>
          <Link href="/admin/gerencial" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary hover:bg-primary/90 px-4 py-2 text-xs font-bold text-primary-foreground">Voltar ao cardápio</Link>
        </div>
      </div>
    );
  }

  const kdsElement = (
    <KdsView
      restauranteId={restaurante?.id}
      slug={restaurante?.slug}
      nomeRestaurante={restaurante?.nome || "MAYaMenu"}
      modoFilaKds={restaurante?.configuracoes?.modoFilaKds || "sequencial"}
      especializacao={restaurante?.especializacao}
    />
  );

  const permitirProprietarioDireto =
    planoPermiteOperacao &&
    Boolean(
      user &&
        !user.isAnonymous &&
        (role === "owner" || role === "superadmin") &&
        restaurante
    );

  return (
    <TemaUsuarioProvider scope="cozinha" fallbackTemaRestaurante={restaurante?.configuracoes?.tema}>
      {permitirProprietarioDireto ? (
        kdsElement
      ) : (
        <PinLockGuard
          role="cozinha"
          restauranteId={restaurante?.id}
          slug={restaurante?.slug}
        >
          {kdsElement}
        </PinLockGuard>
      )}
    </TemaUsuarioProvider>
  );
}

export default function CozinhaPage() {
  return (
    <div className="mayamenu-interno">
      <AuthProvider>
        <QrAcessoSetorGate setor="cozinha">
          <CozinhaPageContent />
        </QrAcessoSetorGate>
      </AuthProvider>
    </div>
  );
}
