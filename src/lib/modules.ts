/**
 * Registro central de módulos (Feature Flags) do MAYaMenu.
 *
 * O catálogo de módulos fica ativo por padrão. A disponibilidade comercial é
 * controlada pelo plano e validada também no backend.
 * Para desativar módulos globalmente em uma homologação fechada, defina
 * NEXT_PUBLIC_PRELAUNCH_MODE=true.
 */
export const PRELAUNCH_MODE =
  process.env.NEXT_PUBLIC_PRELAUNCH_MODE === "true";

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
  "core.chef": true, // O acesso efetivo é limitado pelo plano e pelas permissões do backend
  "core.atendimento": true,
  "core.pagamento_pix": true,
  "mod.garcom_salao": !PRELAUNCH_MODE,
  "mod.taxa_servico": !PRELAUNCH_MODE,
  "mod.vendas_assinaturas": !PRELAUNCH_MODE,
  "mod.b2b_patrocinios": !PRELAUNCH_MODE,
  "mod.analytics_historico": !PRELAUNCH_MODE,
};

export function moduloAtivo(modulo: ModuloId): boolean {
  return MODULOS_ATIVOS[modulo] === true;
}
