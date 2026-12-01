/**
 * Registro central de módulos (Feature Flags) do MAYaMenu.
 *
 * Os flags globais continuam controlando o rollout geral. Quando o plano do
 * restaurante é informado, os módulos exclusivos do Pro são liberados para
 * Pro/Enterprise e bloqueados no Essencial. O Free legado preserva o rollout
 * histórico para não alterar concessões já existentes.
 */
import type { PlanoTipo } from "@/types";

export const PRELAUNCH_MODE =
  process.env.NEXT_PUBLIC_PRELAUNCH_MODE !== "false";

export type ModuloId =
  | "core.auth"
  | "core.cardapio"
  | "core.mesas_qr"
  | "core.cozinha"
  | "core.chef"
  | "core.atendimento"
  | "core.pagamento_pix"
  | "mod.garcom_salao"
  | "mod.taxa_servico"
  | "mod.vendas_assinaturas"
  | "mod.b2b_patrocinios"
  | "mod.analytics_historico";

export const MODULOS_ATIVOS: Record<ModuloId, boolean> = {
  "core.auth": true,
  "core.cardapio": true,
  "core.mesas_qr": true,
  "core.cozinha": true,
  "core.chef": true,
  "core.atendimento": true,
  "core.pagamento_pix": true,
  "mod.garcom_salao": !PRELAUNCH_MODE,
  "mod.taxa_servico": !PRELAUNCH_MODE,
  "mod.vendas_assinaturas": !PRELAUNCH_MODE,
  "mod.b2b_patrocinios": !PRELAUNCH_MODE,
  "mod.analytics_historico": !PRELAUNCH_MODE,
};

const MODULOS_EXCLUSIVOS_PRO = new Set<ModuloId>([
  "core.cozinha",
  "core.chef",
  "core.atendimento",
  "core.pagamento_pix",
  "mod.garcom_salao",
  "mod.taxa_servico",
  "mod.b2b_patrocinios",
  "mod.analytics_historico",
]);

export function moduloAtivo(modulo: ModuloId, plano?: PlanoTipo): boolean {
  if (plano === "pro" || plano === "enterprise") {
    if (MODULOS_EXCLUSIVOS_PRO.has(modulo)) return true;
  }
  if (plano === "essencial" && MODULOS_EXCLUSIVOS_PRO.has(modulo)) {
    return false;
  }
  return MODULOS_ATIVOS[modulo] === true;
}
