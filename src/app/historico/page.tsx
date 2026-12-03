"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { obterHistoricoVisitas, type VisitaCliente } from "@/lib/historico-cliente";
import {
  Receipt,
  Store,
  ArrowLeft,
  ChevronRight,
  ShoppingBag,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export default function HistoricoComandasPage() {
  const [comandas, setComandas] = useState<VisitaCliente[]>([]);
  const [comandaSelecionada, setComandaSelecionada] = useState<VisitaCliente | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    try {
      const historico = obterHistoricoVisitas();
      setComandas(historico);
    } finally {
      setCarregando(false);
    }
  }, []);

  return (
    <main className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col p-4 sm:p-8 antialiased selection:bg-[#087A35] selection:text-white">
      <div className="max-w-2xl mx-auto w-full flex-1 flex flex-col space-y-6">
        {/* CABEÇALHO */}
        <header className="flex items-center justify-between pb-4 border-b border-neutral-200/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#087A35] to-[#06652D] flex items-center justify-center text-white shadow-sm">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-neutral-900">
                Meus Recibos & Comandas
              </h1>
              <p className="text-xs text-neutral-500">
                Histórico de visitas salvo de forma privada no seu dispositivo
              </p>
            </div>
          </div>

          <Link
            href="/"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "bg-white border-neutral-200 text-neutral-700 hover:text-neutral-900 hover:bg-neutral-100 text-xs min-h-10 sm:min-h-9 rounded-xl inline-flex items-center gap-1.5 shadow-xs"
            )}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Início</span>
          </Link>
        </header>

        {/* CONTEÚDO PRINCIPAL */}
        {carregando ? (
          <div className="flex-1 flex items-center justify-center p-12 text-xs text-muted-foreground animate-pulse uppercase tracking-wider font-semibold">
            Carregando histórico...
          </div>
        ) : comandaSelecionada ? (
          /* DETALHE DA COMANDA SELECIONADA */
          <div className="bg-white border border-neutral-200/80 rounded-3xl p-6 space-y-6 shadow-sm">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
              <button
                type="button"
                onClick={() => setComandaSelecionada(null)}
                className="text-xs font-bold text-[#087A35] hover:text-[#06652D] flex items-center gap-1.5 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Voltar à lista de recibos</span>
              </button>
              <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs font-bold uppercase">
                {comandaSelecionada.status === "concluido" ? "Conta Concluída" : "Comprovante"}
              </Badge>
            </div>

            <div className="space-y-1">
              <h2 className="text-xl font-black text-neutral-900">
                {comandaSelecionada.restaurante?.nome || "Restaurante"}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
                <span>Mesa {comandaSelecionada.mesa}</span>
                <span>•</span>
                <span>
                  {new Date(comandaSelecionada.dataHora).toLocaleDateString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                {comandaSelecionada.comprovanteHash && (
                  <>
                    <span>•</span>
                    <span className="font-mono text-neutral-600 font-medium">
                      {comandaSelecionada.comprovanteHash}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* ITENS PEDIDOS */}
            <div className="space-y-3 pt-2">
              <div className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                Itens da Visita
              </div>
              <div className="space-y-2 bg-neutral-50 p-4 rounded-2xl border border-neutral-200/60">
                {comandaSelecionada.itens.map((it, idx) => (
                  <div
                    key={idx}
                    className="flex justify-between items-start text-xs border-b border-neutral-200/60 pb-2 last:border-none last:pb-0"
                  >
                    <div>
                      <span className="font-bold text-neutral-900">
                        {it.quantidade}x {it.nome}
                      </span>
                      {it.modificadores && it.modificadores.length > 0 && (
                        <div className="text-xs text-neutral-500 mt-0.5">
                          {it.modificadores.map((m) => `${m.grupo}: ${m.opcao}`).join(", ")}
                        </div>
                      )}
                      {it.observacoes && (
                        <div className="text-xs text-amber-800 italic mt-0.5">
                          Obs: {it.observacoes}
                        </div>
                      )}
                    </div>
                    <span className="font-sans tabular-nums text-neutral-900 font-bold shrink-0">
                      {(it.precoFinal * it.quantidade).toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* TOTAL GERAL */}
            <div className="p-4 bg-neutral-50 rounded-2xl border border-neutral-200/60 flex items-center justify-between">
              <span className="text-xs uppercase font-bold tracking-wider text-neutral-600">
                {comandaSelecionada.status === "concluido" ? "Total Pago" : "Subtotal da Rodada"}
              </span>
              <span className="text-xl font-bold text-emerald-700 font-sans tabular-nums">
                {(comandaSelecionada.totalPago || comandaSelecionada.subtotal).toLocaleString(
                  "pt-BR",
                  { style: "currency", currency: "BRL" }
                )}
              </span>
            </div>
          </div>
        ) : comandas.length === 0 ? (
          /* NENHUMA COMANDA AINDA */
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-white border border-neutral-200/80 rounded-3xl space-y-4 shadow-xs">
            <div className="w-16 h-16 rounded-3xl bg-neutral-100 text-neutral-400 flex items-center justify-center">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <div className="space-y-1 max-w-sm">
              <h3 className="text-base font-bold text-neutral-900">Nenhum recibo arquivado</h3>
              <p className="text-xs text-neutral-500 leading-relaxed">
                Quando você fizer pedidos em qualquer restaurante credenciado pelo MAYaMenu, seus
                comprovantes e itens ficam guardados aqui no seu navegador para conferência futura.
              </p>
            </div>
          </div>
        ) : (
          /* LISTA DE RECIBOS ANTERIORES */
          <div className="space-y-3">
            {comandas.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setComandaSelecionada(v)}
                className="w-full text-left p-4 bg-white hover:bg-neutral-50 border border-neutral-200/80 rounded-2xl transition-all cursor-pointer flex items-center justify-between gap-3 group shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-700 shrink-0 group-hover:scale-105 transition-transform">
                    <Store className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-neutral-900 group-hover:text-primary transition-colors truncate">
                      {v.restaurante?.nome || "Restaurante"}
                    </h3>
                    <div className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                      <span className="tabular-nums">Mesa {v.mesa}</span>
                      <span>•</span>
                      <span className="tabular-nums">
                        {new Date(v.dataHora).toLocaleDateString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="text-sm font-bold text-neutral-900 whitespace-nowrap tabular-nums">
                      {(v.totalPago || v.subtotal).toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </div>
                    <div className="text-xs text-emerald-700 font-semibold">
                      {v.status === "concluido" ? "Concluído" : "Comprovante"}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                </div>
              </button>
            ))}
          </div>
        )}

        {/* RODAPÉ INFORMATIVO */}
        <footer className="text-center pt-4 text-xs text-muted-foreground">
          Privacidade Absoluta • Seus dados nunca são compartilhados ou armazenados em cookies de terceiros.
        </footer>
      </div>
    </main>
  );
}
