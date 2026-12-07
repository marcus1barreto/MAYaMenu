import { EscPosBuilder } from "@/lib/esc-pos";
import { despacharParaImpressoraSerial } from "@/lib/web-serial";
import type { PedidoKDS } from "@/components/admin/kds-view";

/**
 * Monta o cupom térmico padrão ESC/POS para a comanda de produção da Cozinha/Bar
 */
export function gerarCupomKdsEscPos(pedido: PedidoKDS, nomeRestaurante: string = "MAYaMenu"): Uint8Array {
  const builder = new EscPosBuilder();

  const rotuloEstacao =
    pedido.tipoEstacao === "montagem_acai"
      ? "--- ESTACAO DE MONTAGEM ---"
      : "--- COMANDA DE PRODUCAO ---";

  builder
    .init()
    .align("center")
    .bold(true)
    .size("double")
    .textLine(nomeRestaurante.toUpperCase())
    .size("normal")
    .textLine(rotuloEstacao)
    .feed(1)
    .align("left")
    .bold(true)
    .size("double-height")
    .textLine(`MESA: ${pedido.mesa}`)
    .size("normal")
    .textLine(`CLIENTE: ${pedido.nomeCliente || "Cliente"}`)
    .textLine(`HORARIO: ${pedido.horario || new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`)
    .textLine(`PEDIDO: #${pedido.id.slice(-6).toUpperCase()}`)
    .feed(1)
    .bold(true)
    .textLine("================================")
    .textLine("QTD  ITEM")
    .textLine("================================")
    .bold(false);

  // Lista os itens da rodada
  pedido.itens.forEach((it) => {
    builder
      .bold(true)
      .textLine(`${it.quantidade}x  ${it.nome}`)
      .bold(false);

    const snap = it.composicaoSnapshot;
    const temSnap = Boolean(
      snap &&
        (snap.tamanho ||
          snap.base ||
          (snap.incluidos && snap.incluidos.length > 0) ||
          (snap.adicionaisPagos && snap.adicionaisPagos.length > 0) ||
          (snap.outros && snap.outros.length > 0))
    );

    if (temSnap && snap) {
      if (snap.tamanho) builder.textLine(`    TAMANHO: ${snap.tamanho}`);
      if (snap.base) builder.textLine(`    BASE: ${snap.base}`);
      if (snap.incluidos && snap.incluidos.length > 0) {
        builder.textLine(`    INCLUSOS: ${snap.incluidos.join(", ")}`);
      }
      if (snap.adicionaisPagos && snap.adicionaisPagos.length > 0) {
        const extrasTxt = snap.adicionaisPagos
          .map((a) => (a.quantidade > 1 ? `${a.quantidade}x ${a.nome}` : a.nome))
          .join(", ");
        builder.textLine(`    ADICIONAIS: ${extrasTxt}`);
      }
      if (snap.outros && snap.outros.length > 0) {
        snap.outros.forEach((o) => {
          const q = o.quantidade > 1 ? `${o.quantidade}x ` : "";
          builder.textLine(`    + ${o.grupo}: ${q}${o.opcao}`);
        });
      }
    } else if (it.modificadores && it.modificadores.length > 0) {
      it.modificadores.forEach((m) => {
        const q = m.quantidade && m.quantidade > 1 ? `${m.quantidade}x ` : "";
        builder.textLine(`    + ${m.grupo}: ${q}${m.opcao}`);
      });
    }

    // Observações críticas da cozinha
    if (it.observacoes) {
      builder
        .bold(true)
        .textLine(`    ** OBS: ${it.observacoes} **`)
        .bold(false);
    }

    builder.feed(1);
  });

  builder
    .bold(true)
    .textLine("================================")
    .align("center")
    .feed(2)
    .cut(false);

  return builder.build();
}

/**
 * Despacha o cupom de produção do KDS para a impressora térmica conectada via Web Serial
 */
export async function imprimirComandaKds(
  pedido: PedidoKDS,
  nomeRestaurante: string = "MAYaMenu",
  forcarSelecao: boolean = false
): Promise<{ sucesso: boolean; erro?: string }> {
  try {
    const payload = gerarCupomKdsEscPos(pedido, nomeRestaurante);
    await despacharParaImpressoraSerial(payload, { forcarSelecao });
    return { sucesso: true };
  } catch (err: any) {
    console.warn("Falha ao imprimir comanda de produção KDS:", err);
    return {
      sucesso: false,
      erro: err?.message || "Não foi possível comunicar com a impressora térmica.",
    };
  }
}
