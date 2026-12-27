// Detecta, sem IA, itens importados que já existem no cardápio ou se repetem no arquivo.

export interface ItemParaComparar {
  tempId: string;
  name: string;
  category: string;
  price: number;
}

export interface ItemExistente {
  nome: string;
  categoria?: string;
  precoBase: number;
}

export interface Duplicidade {
  motivo: string;
  /** true = a linha deve vir desmarcada na revisão */
  desmarcar: boolean;
}

export function normalizarTexto(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const centavos = (valor: number) => Math.round(valor * 100);
const reais = (valor: number) => `R$ ${valor.toFixed(2).replace(".", ",")}`;

export function detectarDuplicados(
  importados: ItemParaComparar[],
  existentes: ItemExistente[]
): Map<string, Duplicidade> {
  const resultado = new Map<string, Duplicidade>();
  const cadastrados = existentes.map((e) => ({
    nome: normalizarTexto(e.nome),
    categoria: normalizarTexto(e.categoria || "Geral"),
    preco: e.precoBase,
  }));
  const vistos = new Set<string>();

  for (const item of importados) {
    const nome = normalizarTexto(item.name);
    if (!nome) continue;
    const categoria = normalizarTexto(item.category || "Geral");
    const mesmoNome = cadastrados.filter((c) => c.nome === nome);
    const mesmaCategoria = mesmoNome.filter((c) => c.categoria === categoria);
    // Mesmo nome e preço no mesmo arquivo na mesma categoria = linha repetida
    const chave = `${categoria}|${nome}|${centavos(item.price)}`;

    if (mesmaCategoria.length > 0) {
      const mesmoPreco = mesmaCategoria.some((c) => centavos(c.preco) === centavos(item.price));
      resultado.set(item.tempId, {
        motivo: mesmoPreco
          ? "Já existe no cardápio"
          : `Já existe no cardápio por ${reais(mesmaCategoria[0].preco)}`,
        desmarcar: true,
      });
    } else if (vistos.has(chave)) {
      resultado.set(item.tempId, { motivo: "Repetido neste arquivo", desmarcar: true });
    } else if (mesmoNome.length > 0) {
      const mesmoPreco = mesmoNome.some((c) => centavos(c.preco) === centavos(item.price));
      resultado.set(item.tempId, {
        motivo: "Há um item com este nome em outra categoria",
        desmarcar: mesmoPreco,
      });
    }
    vistos.add(chave);
  }

  return resultado;
}
