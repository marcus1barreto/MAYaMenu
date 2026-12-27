const assert = require("node:assert/strict");
const { detectarDuplicados } = require("../src/lib/menu-duplicados.ts");

const atuais = [{ nome: "Açaí 500ml", categoria: "Açaís", precoBase: 18 }];
const item = (tempId, name, category, price) => ({ tempId, name, category, price });

const r = detectarDuplicados(
  [
    item("igual", "  ACAI  500ML ", "acais", 18),
    item("preco", "Açaí 500ml", "Açaís", 20),
    item("outraCat", "Açaí 500ml", "Sobremesas", 18),
    item("outraCatPreco", "Açaí 500ml", "Combos", 30),
    item("novo", "Suco de Uva", "Bebidas", 8),
    item("repetido", "Suco de uva", "Bebidas", 8),
    item("tamanho", "Suco de Uva", "Bebidas", 12),
    item("vazio", "   ", "Bebidas", 1),
  ],
  atuais
);

assert.equal(r.get("igual").desmarcar, true);
assert.match(r.get("preco").motivo, /18,00/);
assert.equal(r.get("outraCat").desmarcar, true);
assert.equal(r.get("outraCatPreco").desmarcar, false);
assert.equal(r.get("repetido").desmarcar, true);
for (const id of ["novo", "tamanho", "vazio"]) assert.equal(r.has(id), false, id);
assert.equal(detectarDuplicados([], atuais).size, 0);

console.log("menu-duplicados: ok");
