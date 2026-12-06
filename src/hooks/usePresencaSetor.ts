"use client";

import { useEffect } from "react";
import { auth } from "@/lib/firebase";
import { limparSessaoPinSetor } from "@/lib/qr-acesso-setor";
import { notificarToast } from "@/lib/feedback-ui";

interface UsePresencaSetorOptions {
  habilitado: boolean;
  restauranteId?: string | null;
  setor: "cozinha" | "garcom" | "admin";
  colaboradorNome?: string | null;
  colaboradorId?: string | null;
  onRevogada?: () => void;
}

function obterOuCriarSessaoDispositivoId(setor: string, restauranteId: string): string {
  if (typeof window === "undefined") return `srv_${setor}`;
  const chave = `mayamenu_presenca_id_${setor}_${restauranteId}`;
  const existente = window.sessionStorage.getItem(chave);
  if (existente) return existente;
  const novo = `${setor}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  window.sessionStorage.setItem(chave, novo);
  return novo;
}

/**
 * Envia heartbeat periódico de presença do terminal satélite (Cozinha, Garçom ou Operação QR)
 * para monitoramento em tempo real na Nave-Mãe, e desconecta se a Nave-Mãe revogar a sessão.
 */
export function usePresencaSetor({
  habilitado,
  restauranteId,
  setor,
  colaboradorNome,
  colaboradorId,
  onRevogada,
}: UsePresencaSetorOptions) {
  useEffect(() => {
    if (!habilitado || !restauranteId) return;

    let cancelado = false;
    const sessaoId = obterOuCriarSessaoDispositivoId(setor, restauranteId);

    const enviarPing = async () => {
      const userAtual = auth.currentUser;
      if (!userAtual || userAtual.isAnonymous || cancelado) return;
      try {
        const idToken = await userAtual.getIdToken();
        const res = await fetch("/api/admin/presenca", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            sessaoId,
            restauranteId,
            setor,
            colaboradorNome: colaboradorNome || undefined,
            colaboradorId: colaboradorId || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelado && data?.revogada === true) {
          if (setor === "cozinha" || setor === "garcom") {
            limparSessaoPinSetor(setor, restauranteId);
          }
          notificarToast(
            "Sua sessão foi desconectada pela administração do estabelecimento.",
            "aviso",
            6000
          );
          if (onRevogada) {
            onRevogada();
          } else {
            await auth.signOut().catch(() => {});
          }
        }
      } catch {
        // Silencioso em oscilações de rede
      }
    };

    void enviarPing();
    const intervalo = window.setInterval(() => {
      void enviarPing();
    }, 45_000);

    return () => {
      cancelado = true;
      window.clearInterval(intervalo);
    };
  }, [habilitado, restauranteId, setor, colaboradorNome, colaboradorId, onRevogada]);
}
