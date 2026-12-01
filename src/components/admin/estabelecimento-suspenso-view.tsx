"use client";

import { AlertTriangle, LogOut, PhoneCall } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { Button } from "@/components/ui/button";
import type { Restaurante } from "@/types";

export function EstabelecimentoSuspensoView({ restaurante }: { restaurante: Restaurante }) {
  const { logout } = useAuth();

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 antialiased">
      <div className="max-w-md w-full bg-card border border-border rounded-3xl p-6 sm:p-8 space-y-6 text-center shadow-sm">
        <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-200 text-red-700 mx-auto flex items-center justify-center">
          <AlertTriangle className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <span className="inline-block text-xs font-bold uppercase tracking-wider text-red-800 bg-red-50 px-3 py-1 rounded-full border border-red-200">
            Acesso Temporariamente Suspenso
          </span>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
            {restaurante.nome}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            As operações e o cardápio digital deste estabelecimento foram suspensos pela gerência geral.
            Nenhum pedido ou acesso às mesas poderá ser realizado enquanto a suspensão estiver ativa.
          </p>
        </div>

        <div className="p-4 bg-muted/60 border border-border rounded-2xl space-y-1.5 text-left text-xs">
          <div className="text-muted-foreground font-bold uppercase">Como reativar?</div>
          <div className="text-foreground flex items-center gap-2 font-medium">
            <PhoneCall className="w-4 h-4 text-primary shrink-0" />
            <span>Entre em contato com o administrador da sua concessão MAYaRAnas.</span>
          </div>
        </div>

        <div className="pt-2">
          <Button
            onClick={() => logout()}
            variant="outline"
            className="w-full h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4 text-muted-foreground" />
            Desconectar da Conta
          </Button>
        </div>
      </div>
    </div>
  );
}
