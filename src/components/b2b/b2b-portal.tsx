"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Building2,
  Layers,
  UtensilsCrossed,
  Store,
  LogOut,
  TrendingUp,
} from "lucide-react";
import { escutarCatalogoMaster, escutarLotesLicencas, escutarMetricasSellout } from "@/lib/b2b-service";
import type { PatrocinadorB2B, ItemCatalogoPatrocinador, LoteLicencasB2B, MetricasSelloutItem } from "@/types/b2b";
import { B2BLotesView } from "./b2b-lotes-view";
import { B2BCatalogoView } from "./b2b-catalogo-view";
import { B2BRestaurantesView } from "./b2b-restaurantes-view";
import { B2BSelloutView } from "./b2b-sellout-view";

interface B2BPortalProps {
  patrocinador: PatrocinadorB2B;
  onLogout: () => void;
}

export function B2BPortal({ patrocinador, onLogout }: B2BPortalProps) {
  const [abaAtiva, setAbaAtiva] = useState<"lotes" | "catalogo" | "restaurantes" | "sellout">("lotes");
  const [itensMaster, setItensMaster] = useState<ItemCatalogoPatrocinador[]>([]);
  const [lotes, setLotes] = useState<LoteLicencasB2B[]>([]);
  const [metricasSellout, setMetricasSellout] = useState<MetricasSelloutItem[]>([]);
  const [carregando, setCarregando] = useState(true);

  // Escuta dados em tempo real no Firestore
  useEffect(() => {
    if (!patrocinador?.id) return;

    setCarregando(true);
    const unsubCatalogo = escutarCatalogoMaster(patrocinador.id, (novosItens) => {
      setItensMaster(novosItens);
    });

    const unsubLotes = escutarLotesLicencas(patrocinador.id, (novosLotes) => {
      setLotes(novosLotes);
    });

    const unsubSellout = escutarMetricasSellout(patrocinador.id, (novasMetricas) => {
      setMetricasSellout(novasMetricas);
      setCarregando(false);
    });

    return () => {
      unsubCatalogo();
      unsubLotes();
      unsubSellout();
    };
  }, [patrocinador?.id]);


  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col font-sans selection:bg-[#087A35] selection:text-white">
      {/* BARRA SUPERIOR DO PORTAL B2B (HARMONIZADA COM MAYAMENU) */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-neutral-200/80 px-4 sm:px-8 py-3.5 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          {/* Identificação do Patrocinador */}
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-neutral-100 border border-neutral-200/80 flex items-center justify-center text-neutral-700 shrink-0 shadow-xs overflow-hidden">
              {patrocinador.logoUrl ? (
                <img
                  src={patrocinador.logoUrl}
                  alt={patrocinador.nomeFantasia}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = "/images/demo/coquetel.webp";
                  }}
                />
              ) : (
                <Building2 className="w-6 h-6 text-neutral-500" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black tracking-tight text-neutral-950 leading-tight">
                  {patrocinador.nomeFantasia}
                </h1>
                <span className="text-xs font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-[#06652D] border border-emerald-200">
                  Patrocinador Master
                </span>
              </div>
              <p className="text-xs text-neutral-500">
                CNPJ: {patrocinador.cnpj} • Trade Marketing & Concessões B2B
              </p>
            </div>
          </div>

          {/* Sessão autenticada sem exposição da credencial */}
          <div className="flex items-center gap-2.5">
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold uppercase tracking-wider text-emerald-800">
              Sessão segura
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onLogout}
              className="h-9 px-3 rounded-xl text-xs text-neutral-600 hover:text-[#087A35] hover:bg-emerald-50 flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline font-bold">Sair</span>
            </Button>
          </div>
        </div>
      </header>

      {/* CONTEÚDO PRINCIPAL COM ABAS NAVEGÁVEIS */}
      <main className="max-w-7xl w-full mx-auto p-4 sm:p-8 flex-1 space-y-6">
        {/* NAVEGAÇÃO ENTRE ABAS DO PORTAL */}
        <div className="flex items-center gap-1.5 p-1.5 bg-neutral-200/60 border border-neutral-200/80 rounded-2xl w-fit flex-wrap">
          <button
            type="button"
            onClick={() => setAbaAtiva("lotes")}
            className={`min-h-11 px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 tabular-nums ${
              abaAtiva === "lotes"
                ? "bg-neutral-900 text-white shadow-xs"
                : "text-neutral-700 hover:text-neutral-950"
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Lotes & Vouchers ({lotes.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva("catalogo")}
            className={`min-h-11 px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 tabular-nums ${
              abaAtiva === "catalogo"
                ? "bg-neutral-900 text-white shadow-xs"
                : "text-neutral-700 hover:text-neutral-950"
            }`}
          >
            <UtensilsCrossed className="w-4 h-4" />
            <span>Catálogo Master ({itensMaster.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva("restaurantes")}
            className={`min-h-11 px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              abaAtiva === "restaurantes"
                ? "bg-neutral-900 text-white shadow-xs"
                : "text-neutral-700 hover:text-neutral-950"
            }`}
          >
            <Store className="w-4 h-4" />
            <span>Rede de Restaurantes</span>
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva("sellout")}
            className={`min-h-11 px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              abaAtiva === "sellout"
                ? "bg-neutral-900 text-white shadow-xs"
                : "text-neutral-700 hover:text-neutral-950"
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            <span>Sell-Out no PDV</span>
          </button>
        </div>

        {/* RENDERIZAÇÃO DA ABA ATIVA */}
        {carregando ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse" aria-busy="true" aria-label="Carregando dados do portal">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-36 rounded-3xl bg-white border border-neutral-200/80 p-5 space-y-3">
                <div className="h-4 w-28 rounded-lg bg-neutral-200" />
                <div className="h-7 w-20 rounded-lg bg-neutral-200" />
                <div className="h-3 w-full rounded-lg bg-neutral-100" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {abaAtiva === "lotes" && (
              <B2BLotesView lotes={lotes} />
            )}

            {abaAtiva === "catalogo" && (
              <B2BCatalogoView
                patrocinadorId={patrocinador.id}
                itens={itensMaster}
              />
            )}

            {abaAtiva === "restaurantes" && (
              <B2BRestaurantesView
                patrocinadorId={patrocinador.id}
                lotes={lotes}
              />
            )}

            {abaAtiva === "sellout" && (
              <B2BSelloutView
                metricas={metricasSellout}
                itensMaster={itensMaster}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

