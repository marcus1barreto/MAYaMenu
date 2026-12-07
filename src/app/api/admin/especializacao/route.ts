import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import {
  ESPECIALIZACOES_VALIDAS,
  obterConfigEspecializacao,
} from "@/lib/especializacoes";
import { resolverTenantModulos } from "@/lib/taxonomia-canonica";
import type { EspecializacaoId } from "@/types";

function extrairBearerToken(request: Request): string {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return "";
  return header.slice(7).trim();
}

/**
 * PATCH /api/admin/especializacao
 * Permite à Nave-Mãe (proprietário) definir a especialização operacional do estabelecimento
 * (ex.: 'padrao' | 'acaiteria'), aplicando travas coerentes nos módulos e espelhando no perfil público.
 */
export async function PATCH(request: Request) {
  const token = extrairBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let uid = "";
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    uid = decoded.uid;
    if (decoded.firebase?.sign_in_provider === "anonymous") {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });
  }

  if (uid.startsWith("qr_setor_") || uid.startsWith("pin_")) {
    return NextResponse.json(
      { error: "Apenas a sessão principal (Nave-Mãe) pode alterar a especialização." },
      { status: 403 }
    );
  }

  let body: { especializacao?: unknown } = {};
  try {
    body = (await request.json()) as { especializacao?: unknown };
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const rawEsp = String(body.especializacao || "").trim() as EspecializacaoId;
  if (!ESPECIALIZACOES_VALIDAS.includes(rawEsp)) {
    return NextResponse.json(
      { error: "Especialização inválida." },
      { status: 400 }
    );
  }

  const restRef = adminDb.collection("restaurantes").doc(uid);
  const restSnap = await restRef.get();
  if (!restSnap.exists) {
    return NextResponse.json(
      { error: "Estabelecimento não encontrado." },
      { status: 404 }
    );
  }

  const restData = restSnap.data() || {};
  if (restData.ownerId && restData.ownerId !== uid) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const configEsp = obterConfigEspecializacao(rawEsp);
  const modulosAtuais = resolverTenantModulos(restData.modulos);
  const modulosAjustados = configEsp.permiteCozinhaGenerica
    ? modulosAtuais
    : { ...modulosAtuais, laboratorioChef: false };

  const agoraIso = new Date().toISOString();
  await Promise.all([
    restRef.set(
      {
        especializacao: rawEsp,
        modulos: modulosAjustados,
        atualizadoEm: agoraIso,
      },
      { merge: true }
    ),
    adminDb
      .collection("restaurantes_publicos")
      .doc(uid)
      .set({ especializacao: rawEsp }, { merge: true }),
  ]);

  return NextResponse.json(
    {
      ok: true,
      especializacao: rawEsp,
      modulos: modulosAjustados,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
