"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { EspecialistaAssistenteModal } from "./especialista-assistente-modal";

function deveOcultarBannerNaRota(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith("/r/") ||
    pathname === "/r" ||
    pathname.startsWith("/garcom") ||
    pathname.startsWith("/cozinha")
  );
}

export function BannerLancamentoContato() {
  const pathname = usePathname();
  const [aberto, setAberto] = useState(false);
  const [dispensado, setDispensado] = useState(false);

  if (dispensado || deveOcultarBannerNaRota(pathname)) {
    return null;
  }

  return (
    <>
      <div className="w-full bg-neutral-100 text-neutral-800 text-xs sm:text-sm font-medium px-3 py-1.5 border-b border-border flex items-center justify-center gap-2">
        <p className="text-center leading-snug">
          Plataforma em evolução contínua. Precisa de ajuda?{" "}
          <button
            type="button"
            onClick={() => setAberto(true)}
            className="inline-flex items-center min-h-8 px-1 underline underline-offset-2 font-bold text-foreground hover:text-primary cursor-pointer"
          >
            Abrir Central de Ajuda com IA
          </button>
        </p>
        <button
          type="button"
          onClick={() => setDispensado(true)}
          aria-label="Ocultar aviso"
          className="p-2 -my-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-black/5 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <EspecialistaAssistenteModal
        open={aberto}
        onOpenChange={setAberto}
        origem="banner_lancamento"
      />
    </>
  );
}
