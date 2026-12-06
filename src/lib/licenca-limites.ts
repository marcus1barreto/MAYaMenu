// src/lib/licenca-limites.ts
// Fonte única para ler plano e limites (mesas / itens de menu) de um restaurante.
//
// Precedência comercial:
//   1. Override explícito do SuperAdmin.
//   2. Contrato Pro/Enterprise vigente ou patrocínio B2B vigente.
//   3. Contrato Essencial vigente.
//   4. Janela de avaliação (datas criadas no backend).
//   5. Plano/licença legados e snapshots existentes, preservados por grandfathering.
// Os limites do contrato assinado continuam soberanos, exceto por override administrativo explícito.

import type { PlanoTipo, LimitesPlano, Restaurante } from "@/types";
import { LIMITES_POR_PLANO } from "@/lib/licenca-service";
import { parseDateToMillis } from "@/lib/datas";

type RestauranteComLicenca = Pick<
  Restaurante,
  "plano" | "planoAdminOverride" | "maxMesas" | "maxPratos" | "maxItensMenu" | "licenca" | "assinatura" | "patrocinio" | "trialInicioEm" | "trialFimEm"
>;

export type StatusPlanoComercial = "trial" | "trial_expired" | "essencial" | "pro" | "legacy";

export function assinaturaComercialVigente(
 assinatura?: (Restaurante["assinatura"] & { ativa?: boolean }) | null,
 agoraMs = Date.now()
): boolean {
 if (!assinatura || typeof assinatura !== "object") return false;

 const planoId = String(assinatura.planoId || "").trim();
 const status = String(assinatura.status || "").trim().toLowerCase();

 if (!planoId || status !== "ativa" || assinatura.ativa === false) {
  return false;
 }

 const dataExpiracao = assinatura.dataExpiracao;

 // Ausência de vencimento continua permitida por compatibilidade.
 if (dataExpiracao === undefined || dataExpiracao === null) {
  return true;
 }

 // Data informada precisa ser válida e futura.
 const fimAssinatura = parseDateToMillis(dataExpiracao);
 return fimAssinatura !== null && fimAssinatura > agoraMs;
}

export function getStatusPlanoComercial(restaurante?: RestauranteComLicenca | null, agoraMs = Date.now()): StatusPlanoComercial {
 const override = restaurante?.planoAdminOverride;
 if (override === "essencial") return "essencial";
 if (override === "pro" || override === "enterprise") return "pro";
 if (override === "free") return "legacy";
 const planoId = String(restaurante?.assinatura?.planoId || "").trim().toLowerCase();
 const assinaturaVigente = assinaturaComercialVigente(restaurante?.assinatura, agoraMs);
 const assinaturaProVigente = assinaturaVigente && (planoId.includes("pro") || planoId.includes("patrocinado") || planoId.includes("enterprise"));
 if (assinaturaProVigente) return "pro";
 const fimPatrocinio=parseDateToMillis(restaurante?.patrocinio?.dataExpiracao);
 const patrocinioVigente=restaurante?.patrocinio?.ativo===true&&(fimPatrocinio===null||fimPatrocinio>agoraMs);
 if(patrocinioVigente)return "pro";
 if(assinaturaVigente&&planoId.includes("essencial"))return "essencial";
 const fimTrial=parseDateToMillis(restaurante?.trialFimEm);
 if(fimTrial!==null)return agoraMs<fimTrial?"trial":"trial_expired";
 // Assinatura identificada e vencida não pode cair no fallback do campo plano
 // e reativar indefinidamente um acesso que foi contratado como pré-pago.
 if(planoId&&!assinaturaVigente)return "trial_expired";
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
 const planoId = String(restaurante?.assinatura?.planoId || "").trim().toLowerCase();
 const assinaturaVigente = assinaturaComercialVigente(restaurante?.assinatura);
 const assinaturaProVigente = assinaturaVigente && (planoId.includes("pro") || planoId.includes("enterprise") || planoId.includes("patrocinado"));
 const fimPatrocinio=parseDateToMillis(restaurante?.patrocinio?.dataExpiracao);
 const patrocinioVigente=restaurante?.patrocinio?.ativo===true&&(fimPatrocinio===null||fimPatrocinio>Date.now());
 const maxMesasPersistido=restaurante?.assinatura?.limites?.maxMesas??restaurante?.licenca?.limites?.maxMesas??restaurante?.maxMesas??padrao.maxMesas;
 const maxMesas=status==="trial"?LIMITES_POR_PLANO.pro.maxMesas:status==="pro"&&patrocinioVigente&&!assinaturaProVigente?Math.max(LIMITES_POR_PLANO.pro.maxMesas,Number(maxMesasPersistido)||0):maxMesasPersistido;
 const maxItens=restaurante?.assinatura?.limites?.maxItensMenu??restaurante?.licenca?.limites?.maxItensMenu??restaurante?.licenca?.limites?.maxPratos??restaurante?.maxItensMenu??restaurante?.maxPratos??padrao.maxPratos;
 return {maxMesas,maxPratos:maxItens,maxItensMenu:maxItens,modulosPermitidos:status==="trial"||status==="pro"&&patrocinioVigente&&!assinaturaProVigente?LIMITES_POR_PLANO.pro.modulosPermitidos:restaurante?.assinatura?.limites?.modulosPermitidos};
}

export function getQuantidadeMesasOperacionais(
  restaurante?: (RestauranteComLicenca & {
    configuracoes?: { quantidadeMesasSalao?: number } | null;
  }) | null
): { capacidadeLicenciada: number; quantidadeSalao: number } {
  const { maxMesas } = getLimitesLicenca(restaurante);
  if (maxMesas <= 0) {
    return { capacidadeLicenciada: 0, quantidadeSalao: 0 };
  }
  const configurada = Number(restaurante?.configuracoes?.quantidadeMesasSalao);
  if (Number.isFinite(configurada) && configurada >= 1) {
    return {
      capacidadeLicenciada: maxMesas,
      quantidadeSalao: Math.min(maxMesas, Math.floor(configurada)),
    };
  }
  return {
    capacidadeLicenciada: maxMesas,
    quantidadeSalao: Math.min(maxMesas, 20),
  };
}
