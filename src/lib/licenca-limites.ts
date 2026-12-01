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
import { parseDateToMillis } from "@/lib/datas";

type RestauranteComLicenca = Pick<
  Restaurante,
  "plano" | "planoAdminOverride" | "maxMesas" | "maxPratos" | "maxItensMenu" | "licenca" | "assinatura" | "patrocinio" | "trialInicioEm" | "trialFimEm"
>;

export type StatusPlanoComercial = "trial" | "trial_expired" | "essencial" | "pro" | "legacy";
export function getStatusPlanoComercial(restaurante?: RestauranteComLicenca | null, agoraMs = Date.now()): StatusPlanoComercial {
 const override = restaurante?.planoAdminOverride;
 if (override === "essencial") return "essencial";
 if (override === "pro" || override === "enterprise") return "pro";
 if (override === "free") return "legacy";
 const planoId=restaurante?.assinatura?.planoId?.toLowerCase()||"";
 const statusAssinatura=String(restaurante?.assinatura?.status||"").toLowerCase();
 const assinaturaAtiva=Boolean(planoId)&&!["cancelada","suspensa","cancelled","suspended","expirada","expired"].includes(statusAssinatura);
 const fimAssinatura=parseDateToMillis(restaurante?.assinatura?.dataExpiracao);
 const assinaturaVigente=assinaturaAtiva&&(fimAssinatura===null||fimAssinatura>agoraMs);
 if(assinaturaVigente&&planoId.includes("essencial"))return "essencial";
 if(assinaturaVigente&&(planoId.includes("pro")||planoId.includes("patrocinado")||planoId.includes("enterprise")))return "pro";
 const fimPatrocinio=parseDateToMillis(restaurante?.patrocinio?.dataExpiracao);
 if(restaurante?.patrocinio?.ativo===true&&(fimPatrocinio===null||fimPatrocinio>agoraMs))return "pro";
 const fimTrial=parseDateToMillis(restaurante?.trialFimEm);
 if(fimTrial!==null)return agoraMs<fimTrial?"trial":"trial_expired";
 const planoPersistido=restaurante?.plano??restaurante?.licenca?.plano;
 if(planoPersistido==="essencial")return "essencial";
 if(planoPersistido==="pro"||planoPersistido==="enterprise")return "pro";
 return "legacy";
}
export function getPlanoRestaurante(restaurante?: RestauranteComLicenca | null): PlanoTipo {
 const override=restaurante?.planoAdminOverride;
 if(override)return override;
 const status=getStatusPlanoComercial(restaurante);
 if(status==="trial")return "pro";
 if(status==="essencial")return "essencial";
 if(status==="trial_expired")return "free";
 if(status==="pro"){
  const planoId=restaurante?.assinatura?.planoId?.toLowerCase()||"";
  const planoPersistido=restaurante?.plano??restaurante?.licenca?.plano;
  if(planoId.includes("enterprise")||planoPersistido==="enterprise")return "enterprise";
  return "pro";
 }
 return restaurante?.plano??restaurante?.licenca?.plano??"free";
}
export function getLimitesLicenca(restaurante?: RestauranteComLicenca | null): LimitesPlano {
 const status=getStatusPlanoComercial(restaurante);
 const override=restaurante?.planoAdminOverride;
 const padrao=LIMITES_POR_PLANO[getPlanoRestaurante(restaurante)];
 if(override){const l=LIMITES_POR_PLANO[override];return {maxMesas:l.maxMesas,maxPratos:l.maxPratos,maxItensMenu:l.maxItensMenu,modulosPermitidos:l.modulosPermitidos};}
 if(status==="trial_expired"||status==="essencial")return {maxMesas:0,maxPratos:9999,maxItensMenu:9999,modulosPermitidos:["cardapio"]};
 const maxMesas=status==="trial"?LIMITES_POR_PLANO.pro.maxMesas:restaurante?.assinatura?.limites?.maxMesas??restaurante?.licenca?.limites?.maxMesas??restaurante?.maxMesas??padrao.maxMesas;
 const maxItens=restaurante?.assinatura?.limites?.maxItensMenu??restaurante?.licenca?.limites?.maxItensMenu??restaurante?.licenca?.limites?.maxPratos??restaurante?.maxItensMenu??restaurante?.maxPratos??padrao.maxPratos;
 return {maxMesas,maxPratos:maxItens,maxItensMenu:maxItens,modulosPermitidos:status==="trial"?LIMITES_POR_PLANO.pro.modulosPermitidos:restaurante?.assinatura?.limites?.modulosPermitidos};
}
