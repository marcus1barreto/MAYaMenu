import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BotaoRecarregarOffline } from "./botao-recarregar";

export const metadata: Metadata = {
  title: "Sem conexão",
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-background text-foreground p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
        <WifiOff className="w-8 h-8" />
      </div>
      <div className="space-y-2 max-w-sm">
        <h1 className="text-2xl font-bold tracking-tight">Você está sem internet</h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Seu pedido não foi perdido. Se você já finalizou, mostre o QR Code do seu pedido ao garçom ou tente recarregar quando o sinal voltar.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        <BotaoRecarregarOffline />
        <Link
          href="/"
          className={cn(
            buttonVariants({ variant: "outline" }),
            "min-h-11 px-5 rounded-xl font-bold text-sm"
          )}
        >
          Voltar ao início
        </Link>
      </div>
    </main>
  );
}
