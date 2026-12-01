"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BotaoRecarregarOffline() {
  return (
    <Button
      type="button"
      onClick={() => window.location.reload()}
      className="min-h-11 px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm inline-flex items-center gap-2"
    >
      <RefreshCw className="w-4 h-4" />
      <span>Tentar novamente</span>
    </Button>
  );
}
