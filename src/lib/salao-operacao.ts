import { parseDateToMillis } from "@/lib/datas";
import type { ComandaCliente, StatusPedido } from "@/types";

export const TEMPO_TOLERANCIA_SALAO_MINUTOS = 15;

export interface ItemComandaOperacional {
  nome: string;
  quantidade: number;
  precoFinal: number;
  modificadores?: { grupo: string; opcao: string; precoAdicional?: number }[];
  refPath?: string;
  statusPedido?: StatusPedido;
}

export interface ComandaOperacionalResumo {
  id: string;
  nomeCliente: string;
  subtotal: number;
  status: "pedindo" | "aguardando_pratos" | "conta_pedida" | "pago";
  metodoPagamento?: "pix" | "cartao_garcom" | "dinheiro_garcom" | "balcao";
  itens: ItemComandaOperacional[];
  chamadoGarcom?: {
    ativo: boolean;
    solicitadoEm?: any;
    motivo?: string;
  };
}

export interface MesaOperacionalConsolidada {
  numero: number;
  status: "livre" | "ocupada" | "conta_pedida" | "paga_ocupada";
  comandas: ComandaOperacionalResumo[];
  chamandoGarcom?: boolean;
  pagoEm?: number;
  alertaUpsell?: boolean;
}

/**
 * Consolida a lista de comandas ativas (não arquivadas) no mapa de mesas do salão em O(M + C).
 * Compartilhado entre AdminDashboard e GarcomView para eliminar divergência de regras de estado.
 */
export function construirMapaMesasSalao(
  comandasAtivas: Array<ComandaCliente & { refPath?: string; arquivada?: boolean }>,
  maxMesas: number,
  agoraMs = Date.now()
): Map<number, MesaOperacionalConsolidada> {
  const mapa = new Map<number, MesaOperacionalConsolidada>();
  const limite = Math.max(1, Math.floor(maxMesas || 1));

  for (let i = 1; i <= limite; i += 1) {
    mapa.set(i, { numero: i, status: "livre", comandas: [] });
  }

  for (const c of comandasAtivas) {
    if (c.arquivada === true) continue;
    const numMesa = Number(c.mesa) || 1;
    const mesaAtual = mapa.get(numMesa) || {
      numero: numMesa,
      status: "livre" as const,
      comandas: [],
    };
    const garcomChamadoAtivo = Boolean(c.chamadoGarcom?.ativo);

    mesaAtual.comandas.push({
      id: c.id,
      nomeCliente: c.nomeCliente,
      subtotal: c.subtotal || 0,
      status: c.status,
      metodoPagamento: c.metodoPagamento,
      itens: [],
      chamadoGarcom: c.chamadoGarcom,
    });

    if (garcomChamadoAtivo) {
      mesaAtual.chamandoGarcom = true;
    }

    if (c.status === "conta_pedida") {
      mesaAtual.status = "conta_pedida";
    } else if (c.status === "pago") {
      const todasPagas = mesaAtual.comandas.every((cmd) => cmd.status === "pago");
      if (todasPagas && mesaAtual.status !== "conta_pedida") {
        mesaAtual.status = "paga_ocupada";

        const millisPago = parseDateToMillis(c.atualizadoEm);
        if (millisPago) {
          if (!mesaAtual.pagoEm || millisPago > mesaAtual.pagoEm) {
            mesaAtual.pagoEm = millisPago;
          }
        }

        if (mesaAtual.pagoEm) {
          const minutosPassados = (agoraMs - mesaAtual.pagoEm) / (1000 * 60);
          if (minutosPassados >= TEMPO_TOLERANCIA_SALAO_MINUTOS) {
            mesaAtual.alertaUpsell = true;
          }
        }
      }
    } else if (
      mesaAtual.status !== "conta_pedida" &&
      mesaAtual.status !== "paga_ocupada"
    ) {
      mesaAtual.status = "ocupada";
    }

    mapa.set(numMesa, mesaAtual);
  }

  return mapa;
}
