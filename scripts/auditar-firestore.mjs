#!/usr/bin/env node
/**
 * Script de auditoria SOMENTE LEITURA para o Firestore (mayamenu-bd).
 * Uso:
 *   GOOGLE_APPLICATION_CREDENTIALS=/caminho/chave.json node scripts/auditar-firestore.mjs
 *   (ou após `gcloud auth application-default login`)
 */

import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

initializeApp({
  credential: applicationDefault(),
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "mayaranas-8ad9f",
});

const db = getFirestore("mayamenu-bd");

async function auditar() {
  const restSnap = await db.collection("restaurantes").get();
  console.log(`\n=== Auditoria MAYaMenu (${restSnap.size} restaurante(s)) ===\n`);

  for (const restDoc of restSnap.docs) {
    const restData = restDoc.data();
    console.log(`Restaurante: ${restData.nome || restDoc.id} (${restDoc.id})`);

    const mesasSnap = await restDoc.ref.collection("mesas").get();
    for (const mesaDoc of mesasSnap.docs) {
      const m = mesaDoc.data();
      const comandasSnap = await mesaDoc.ref
        .collection("comandas_abertas")
        .where("arquivada", "==", false)
        .get();

      const ocupadaSemComanda =
        m.statusEstrutural === "ocupada" && comandasSnap.empty;

      if (ocupadaSemComanda || !comandasSnap.empty) {
        console.log(
          `  - Mesa ${mesaDoc.id}: statusEstrutural="${m.statusEstrutural}", comandas_abertas=${comandasSnap.size}${
            ocupadaSemComanda ? " [INCONSISTÊNCIA: ocupada sem comanda]" : ""
          }`
        );
      }
    }

    const movSnap = await restDoc.ref.collection("movimentacoes_caixa").get();
    console.log(`  - Movimentações no ledger: ${movSnap.size}\n`);
  }
}

auditar().catch((err) => {
  console.error("Erro na auditoria:", err.message);
  process.exit(1);
});
