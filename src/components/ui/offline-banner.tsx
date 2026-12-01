"use client";

import { useNetworkStatus } from "@/hooks/use-network-status";
import { WifiOff } from "lucide-react";

export function OfflineBanner() {
  const { isOffline } = useNetworkStatus();

  if (!isOffline) return null;

  return (
    <div className="sticky top-0 z-[100] w-full bg-amber-400 text-neutral-950 border-b border-amber-500 font-bold px-4 py-2.5 shadow-sm transition-all flex items-center justify-center gap-2 text-xs sm:text-sm">
      <WifiOff className="w-4 h-4 text-neutral-950 shrink-0" />
      <span>Conexão instável. Operando em modo offline. Sincronização pendente.</span>
    </div>
  );
}
