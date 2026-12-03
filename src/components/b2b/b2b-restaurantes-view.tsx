"use client";

import { useMemo } from "react";
import { Store, ExternalLink, ShieldCheck } from "lucide-react";
import type { LoteLicencasB2B, RestauranteVinculadoLote } from "@/types/b2b";

interface B2BRestaurantesViewProps {
  patrocinadorId?: string;
  lotes: LoteLicencasB2B[];
}

export function B2BRestaurantesView({ lotes }: B2BRestaurantesViewProps) {
  // Os restaurantes vinculados são mantidos transacionalmente pelo backend em lotes_licencas.
  const todosVinculados = useMemo<Array<RestauranteVinculadoLote & { nomeLote: string }>>(
    () =>
      lotes.flatMap((lote) =>
        (lote.restaurantesVinculados || []).map((r) => ({
          ...r,
          nomeLote: lote.nome,
        }))
      ),
    [lotes]
  );

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-black text-neutral-950 tracking-tight flex items-center gap-2">
          <span>Rede de Restaurantes Patrocinados</span>
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
            {todosVinculados.length} estabelecimentos
          </span>
        </h3>
        <p className="text-xs text-neutral-500">
          Estes estabelecimentos ativaram a concessão da sua marca e contam com seus produtos oficiais no cardápio digital.
        </p>
      </div>

      {todosVinculados.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-neutral-200/80 shadow-xs flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-neutral-100 flex items-center justify-center text-neutral-400 mb-3">
            <Store className="w-6 h-6" />
          </div>
          <h4 className="text-base font-bold text-neutral-800">Nenhum restaurante ativado ainda</h4>
          <p className="text-xs text-neutral-500 max-w-sm mt-1">
            Compartilhe os links ou códigos de voucher da aba "Lotes de Licenças" para que os estabelecimentos parceiros ativem suas contas.
          </p>
        </div>
      ) : (
        <>
          {/* Cards empilhados para mobile (< md) */}
          <div className="space-y-3 md:hidden">
            {todosVinculados.map((rest, idx) => (
              <div
                key={`card-${idx}`}
                className="p-4 rounded-2xl bg-white border border-neutral-200/80 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#06652D] flex items-center justify-center font-bold text-xs shrink-0">
                      {rest.nomeRestaurante.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-sm text-neutral-950 block leading-snug line-clamp-2">
                        {rest.nomeRestaurante}
                      </span>
                      {rest.cidade && (
                        <span className="text-xs text-muted-foreground block">{rest.cidade}</span>
                      )}
                    </div>
                  </div>
                  {rest.status !== "ativo" ? (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-red-50 text-red-800 font-bold text-xs border border-red-300 shrink-0">
                      {rest.status === "expirado" ? "Expirado" : "Revogado"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-xs border border-emerald-300 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                      Ativo (Pro)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-neutral-100">
                  <div>
                    <span className="text-muted-foreground block font-medium">Campanha / Lote</span>
                    <span className="font-semibold text-neutral-800 break-words">{rest.nomeLote}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block font-medium">Ativado em</span>
                    <span className="font-semibold text-neutral-800 tabular-nums">
                      {new Date(rest.ativadoEm).toLocaleDateString("pt-BR")}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-muted-foreground block font-medium mb-0.5">Voucher</span>
                    <span className="inline-block font-mono text-xs text-[#064e24] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md font-bold break-all">
                      {rest.codigoVoucherUtilizado}
                    </span>
                  </div>
                </div>

                {rest.slugRestaurante && (
                  <a
                    href={`/r/${rest.slugRestaurante}`}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-11 w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-[#064e24] hover:bg-emerald-100 text-xs font-bold transition-colors"
                  >
                    <span>Ver Cardápio Digital</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>

          {/* Tabela completa para tablet/desktop (>= md) */}
          <div className="hidden md:block rounded-3xl bg-white border border-neutral-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 border-b border-neutral-200/80 text-xs font-bold text-neutral-600 uppercase tracking-wider">
                  <tr>
                    <th className="py-4 px-6">Restaurante</th>
                    <th className="py-4 px-6">Campanha / Lote</th>
                    <th className="py-4 px-6">Voucher</th>
                    <th className="py-4 px-6">Ativado Em</th>
                    <th className="py-4 px-6">Status da Licença</th>
                    <th className="py-4 px-6 text-right">Cardápio Digital</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-neutral-700">
                  {todosVinculados.map((rest, idx) => (
                    <tr key={idx} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="py-4 px-6 font-bold text-neutral-950 flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 text-[#06652D] flex items-center justify-center font-bold text-xs shrink-0">
                          {rest.nomeRestaurante.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <span className="block leading-tight">{rest.nomeRestaurante}</span>
                          {rest.cidade && <span className="text-xs text-muted-foreground font-normal">{rest.cidade}</span>}
                        </div>
                      </td>

                      <td className="py-4 px-6 text-neutral-700 font-medium">{rest.nomeLote}</td>

                      <td className="py-4 px-6 font-mono text-[#064e24] font-bold">
                        <span className="bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md break-all">
                          {rest.codigoVoucherUtilizado}
                        </span>
                      </td>

                      <td className="py-4 px-6 text-neutral-600 tabular-nums">
                        {new Date(rest.ativadoEm).toLocaleDateString("pt-BR")}
                      </td>

                      <td className="py-4 px-6">
                        {rest.status !== "ativo" ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-50 text-red-800 font-bold text-xs border border-red-300">
                            {rest.status === "expirado" ? "Expirado" : "Revogado"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-xs border border-emerald-300">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                            Ativo (Plano Pro)
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-6 text-right">
                        {rest.slugRestaurante ? (
                          <a
                            href={`/r/${rest.slugRestaurante}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline font-bold"
                          >
                            <span>Ver Cardápio</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

