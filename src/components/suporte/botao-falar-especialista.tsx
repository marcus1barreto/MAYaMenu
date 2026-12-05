"use client";

import { useState } from "react";
import { HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EspecialistaAssistenteModal } from "./especialista-assistente-modal";

export function BotaoFalarEspecialista({
  origem = "precos",
  rotulo = "Central de Ajuda & Suporte",
}: {
  origem?: string;
  rotulo?: string;
}) {
  const [aberto, setAberto] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setAberto(true)}
        className="min-h-11 h-auto max-w-full whitespace-normal py-2.5 px-4 rounded-xl border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-900 font-bold text-sm leading-snug text-center flex items-center justify-center gap-2"
      >
        <HelpCircle className="w-4 h-4 shrink-0 text-primary" />
        <span>{rotulo}</span>
      </Button>

      <EspecialistaAssistenteModal
        open={aberto}
        onOpenChange={setAberto}
        origem={origem}
      />
    </>
  );
}
