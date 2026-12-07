import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { resolverTenantModulos } from "@/lib/taxonomia-canonica";
import { obterConfigEspecializacao } from "@/lib/especializacoes";
import type { TenantModulos } from "@/types";

const MODULOS_OPCIONAIS_PERMITIDOS: Array<keyof TenantModulos> = [
  "pedidosMesaKds",
  "laboratorioChef",
  "importadorIa",
  "helpContextualIa",
];

function extrairBearerToken(request: Request): string {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return "";
  return header.slice(7).trim();
}

/**
 * Permite à Nave-Mãe (proprietário) ativar ou inativar módulos opcionais do estabelecimento.
 * Pilares obrigatórios (como cardapioDigital) permanecem sempre ativos.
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
      { error: "Apenas a sessão principal (Nave-Mãe) pode gerenciar módulos." },
      { status: 403 }
    );
  }

  let body: { modulos?: Partial<TenantModulos> } = {};
  try {
    body = (await request.json()) as { modulos?: Partial<TenantModulos> };
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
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

  const configEsp = obterConfigEspecializacao(restData.especializacao);
  const atuais = resolverTenantModulos(restData.modulos);
  const entrada = body.modulos || {};
  if (!configEsp.permiteCozinhaGenerica && entrada.laboratorioChef === true) {
    return NextResponse.json(
      {
        error: `A especialização ${configEsp.nome} não habilita produção genérica de cozinha.`,
      },
      { status: 400 }
    );
  }
  const atualizados: TenantModulos = {
    ...atuais,
    cardapioDigital: true, // Pilar fixo: nunca pode ser desativado
  };

  for (const chave of MODULOS_OPCIONAIS_PERMITIDOS) {
    if (typeof entrada[chave] === "boolean") {
      atualizados[chave] = entrada[chave] as boolean;
    }
  }

  await restRef.set(
    {
      modulos: atualizados,
    },
    { merge: true }
  );

  return NextResponse.json(
    {
      ok: true,
      modulos: atualizados,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
