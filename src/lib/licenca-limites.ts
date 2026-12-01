// src/lib/licenca-limites.ts
// Fonte única para ler plano e limites (mesas / itens de menu) de um restaurante.
//
// Origem dos dados respeitando o Princípio de Grandfathering (Acordo Imutável):
//   1. restaurante.assinatura.limites → snapshot do contrato assinado (fonte soberana)
//   2. restaurante.licenca.limites   → limites da licença/voucher
//   3. restaurante.maxItensMenu / restaurante.maxPratos → denormalizado no restaurante
//   4. LIMITES_POR_PLANO[plano]       → padrão de fallback

import type { PlanoTipo, LimitesPlano, Restaurante } from "@/types";
import { LIMITES_POR_PLANO } from "@/lib/licenca-service";

type RestauranteComLicenca = Pick<
  Restaurante,
  "plano" | "maxMesas" | "maxPratos" | "maxItensMenu" | "licenca" | "assinatura" | "patrocinio"
>;

function dataParaMillis(valor: unknown): number | null {
  if (valor && typeof valor === "object" && "toDate" in valor &&
      typeof (valor as { toDate?: unknown }).toDate === "function") {
    const data = (valor as { toDate: () => Date }).toDate();
    return Number.isFinite(data.getTime()) ? data.getTime() : null;
  }
  if (valor instanceof Date) return Number.isFinite(valor.getTime()) ? valor.getTime() : null;
  if (typeof valor === "string" || typeof valor === "number") {
    const millis = new Date(valor).getTime();
    return Number.isFinite(millis) ? millis : null;
  }
  return null;
}

/** Dias restantes do trial Pro; null indica que o estabelecimento não está em trial. */
export function getDiasTrialRestantes(restaurante?: RestauranteComLicenca | null): number | null {
  if (restaurante?.assinatura?.planoId !== "trial_pro_30d") return null;
  const expiracao = dataParaMillis(restaurante.assinatura.dataExpiracao);
  if (expiracao === null) return 0;
  return Math.max(0, Math.ceil((expiracao - Date.now()) / 86_400_000));
}

/** Plano efetivo; Free permanece disponível para concessões e tenants legados. */
export function getPlanoRestaurante(restaurante?: RestauranteComLicenca | null): PlanoTipo {
  const planoId = restaurante?.assinatura?.planoId?.toLowerCase();
  const assinaturaInativa =
    restaurante?.assinatura?.status === "cancelada" ||
    restaurante?.assinatura?.status === "suspensa";

  if (planoId === "trial_pro_30d" && !assinaturaInativa) {
    return getDiasTrialRestantes(restaurante) === 0 ? "essencial" : "pro";
  }
  if (planoId && !assinaturaInativa) {
    if (planoId.includes("enterprise")) return "enterprise";
    if (planoId.includes("essencial")) return "essencial";
    if (planoId.includes("pro") || planoId.includes("patrocinado")) return "pro";
  }
  if (restaurante?.patrocinio?.ativo === true) return "pro";
  return restaurante?.plano ?? restaurante?.licenca?.plano ?? "free";
}

/** Limites efetivos (mesas e itens de menu) do restaurante. */
export function getLimitesLicenca(restaurante?: RestauranteComLicenca | null): LimitesPlano {
  const planoEfetivo = getPlanoRestaurante(restaurante);
  const padrao = LIMITES_POR_PLANO[planoEfetivo];
  const trialExpirado = restaurante?.assinatura?.planoId === "trial_pro_30d" &&
    getDiasTrialRestantes(restaurante) === 0;
  const limitesContrato = trialExpirado ? undefined : restaurante?.assinatura?.limites;

  const maxMesas =
    limitesContrato?.maxMesas ??
    (trialExpirado ? padrao.maxMesas : undefined) ??
    restaurante?.licenca?.limites?.maxMesas ??
    restaurante?.maxMesas ??
    padrao.maxMesas;
  const maxItens =
    limitesContrato?.maxItensMenu ??
    restaurante?.licenca?.limites?.maxItensMenu ??
    restaurante?.licenca?.limites?.maxPratos ??
    restaurante?.maxItensMenu ??
    restaurante?.maxPratos ??
    padrao.maxPratos;

  return {
    maxMesas,
    maxPratos: maxItens,
    maxItensMenu: maxItens,
    modulosPermitidos: limitesContrato?.modulosPermitidos,
  };
}
