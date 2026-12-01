"use client";

import { useEffect, useState } from "react";
import {
  obterHistoricoVisitas,
  type VisitaCliente,
} from "@/lib/historico-cliente";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { History, Receipt, ChevronRight } from "lucide-react";

interface HistoricoVisitasModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function HistoricoVisitasModal({ isOpen, onClose }: HistoricoVisitasModalProps) {
  const [visitas, setVisitas] = useState<VisitaCliente[]>([]);
  const [visitaDetalhada, setVisitaDetalhada] = useState<VisitaCliente | null>(null);

  useEffect(() => {
    if (isOpen) {
      setVisitas(obterHistoricoVisitas());
    } else {
      setVisitaDetalhada(null);
    }
  }, [isOpen]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md w-[95vw] max-h-[90dvh] flex flex-col bg-card border-border text-foreground p-0 rounded-3xl overflow-hidden shadow-2xl">
        <DialogHeader className="p-5 pr-12 bg-card border-b border-border flex flex-row items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-primary/10 text-primary rounded-xl shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-lg font-bold text-foreground">
                Memória de Visitas
              </DialogTitle>
              <p className="text-xs text-muted-foreground">
                Seus comprovantes digitais salvos neste aparelho
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="p-5 flex-1 overflow-y-auto space-y-3 pb-safe-bottom">
          {visitas.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground space-y-2">
              <Receipt className="w-10 h-10 mx-auto text-muted-foreground" />
              <p className="text-sm font-bold text-foreground">Nenhum comprovante salvo ainda</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Assim que você fizer um pedido na mesa, o recibo detalhado ficará guardado aqui no seu celular.
              </p>
            </div>
          ) : visitaDetalhada ? (
            /* DETALHES DE UM COMPROVANTE */
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setVisitaDetalhada(null)}
                className="min-h-11 px-2 -ml-2 text-xs font-bold text-primary hover:text-primary/80 flex items-center gap-1 rounded-xl"
              >
                ← Voltar para a lista
              </button>

              <div className="p-4 bg-muted/40 rounded-2xl border border-border space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-foreground leading-snug">
                      {visitaDetalhada.restaurante.nome}
                    </h3>
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                      <span>Mesa {visitaDetalhada.mesa}</span>
                      <span>•</span>
                      <span>{new Date(visitaDetalhada.dataHora).toLocaleDateString("pt-BR")}</span>
                    </div>
                  </div>
                  <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs font-bold shrink-0">
                    Comprovante
                  </Badge>
                </div>

                <div className="border-t border-border pt-3 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Itens Pedidos por {visitaDetalhada.clienteNome}
                  </div>
                  {visitaDetalhada.itens.map((it, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold text-foreground">
                          <span className="tabular-nums">{it.quantidade}x</span> {it.nome}
                        </span>
                        {it.modificadores && it.modificadores.length > 0 && (
                          <div className="text-xs text-muted-foreground mt-0.5 break-words">
                            {it.modificadores.map((m) => `${m.grupo}: ${m.opcao}`).join(", ")}
                          </div>
                        )}
                      </div>
                      <span className="font-bold text-foreground tabular-nums shrink-0">
                        {(it.precoFinal * it.quantidade).toLocaleString("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        })}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-border pt-3 flex justify-between items-baseline">
                  <span className="text-xs uppercase font-bold text-muted-foreground">Total</span>
                  <span className="text-xl font-bold text-primary tabular-nums">
                    {visitaDetalhada.totalPago.toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                  </span>
                </div>

                <div className="text-center pt-2">
                  <span className="text-xs font-mono text-muted-foreground break-all">
                    Autenticação: {visitaDetalhada.comprovanteHash}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            /* LISTAGEM DE VISITAS */
            visitas.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setVisitaDetalhada(v)}
                className="w-full min-h-14 p-4 rounded-2xl bg-card border border-border hover:border-primary/40 hover:bg-muted/30 transition-all text-left flex items-center justify-between gap-3 group"
              >
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-foreground group-hover:text-primary transition-colors line-clamp-2">
                    {v.restaurante.nome}
                  </h4>
                  <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5 mt-1 tabular-nums">
                    <span>Mesa {v.mesa}</span>
                    <span>•</span>
                    <span>{new Date(v.dataHora).toLocaleDateString("pt-BR")}</span>
                    <span>•</span>
                    <span>{v.itens.length} {v.itens.length === 1 ? "item" : "itens"}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right">
                    <span className="text-sm font-bold text-foreground block tabular-nums">
                      {v.totalPago.toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </span>
                    <span className="text-xs text-muted-foreground font-mono">
                      {v.comprovanteHash.slice(-8)}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                </div>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
