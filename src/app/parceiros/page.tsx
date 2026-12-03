"use client";

import { useState, useEffect } from "react";
import { B2BLogin } from "@/components/b2b/b2b-login";
import { B2BPortal } from "@/components/b2b/b2b-portal";
import { validarSessaoPatrocinador, sairPortalB2B } from "@/lib/b2b-service";
import type { PatrocinadorB2B } from "@/types/b2b";

export default function ParceirosPage() {
  const [patrocinador, setPatrocinador] = useState<PatrocinadorB2B | null>(null);
  const [carregando, setCarregando] = useState(true);

  // Restaura apenas a sessão Firebase secundária; a chave bruta nunca é persistida.
  useEffect(() => {
    let ativo = true;
    sessionStorage.removeItem("mayamenu_b2b_token");
    sessionStorage.removeItem("mayamenu_b2b_patrocinador");
    validarSessaoPatrocinador()
      .then((pat) => {
        if (ativo) setPatrocinador(pat);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => { ativo = false; };
  }, []);

  const handleLogout = async () => {
    await sairPortalB2B().catch(() => undefined);
    setPatrocinador(null);
  };

  if (carregando) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center text-neutral-900">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#087A35] to-[#06652D] flex items-center justify-center text-white font-black text-lg animate-pulse shadow-md shadow-emerald-900/20">
            M
          </div>
          <div className="text-xs font-bold tracking-wider uppercase text-muted-foreground">
            Carregando Portal de Parceiros...
          </div>
        </div>
      </div>
    );
  }

  if (patrocinador) {
    return <B2BPortal patrocinador={patrocinador} onLogout={handleLogout} />;
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex items-center justify-center p-4 selection:bg-[#087A35] selection:text-white">
      <B2BLogin onAutenticado={setPatrocinador} />
    </div>
  );
}

