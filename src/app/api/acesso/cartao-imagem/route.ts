import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { URL_BASE_PADRAO, VALIDADE_CARTAO_DIAS } from "@/lib/acesso-rapido";
import { gerarPngCartaoPersonalizado } from "@/lib/cartao-imagem";

/**
 * GET /api/acesso/cartao-imagem?formato=padrao|impressao&download=1
 * Gera sob demanda o cartão personalizado em PNG para o estabelecimento autenticado.
 * Exige Firebase ID Token válido (bloqueia usuários anônimos e acessos sem autenticação).
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    return NextResponse.json(
      { error: "Autenticação obrigatória para baixar o cartão." },
      { status: 401 }
    );
  }

  let uid = "";
  let restauranteId = "";
  try {
    const decoded = await adminAuth.verifyIdToken(match[1].trim());
    if (decoded.firebase?.sign_in_provider === "anonymous") {
      return NextResponse.json(
        { error: "Sessão anônima não autorizada." },
        { status: 403 }
      );
    }
    uid = decoded.uid;
    restauranteId =
      typeof decoded.restauranteId === "string" && decoded.restauranteId
        ? decoded.restauranteId
        : uid;
  } catch {
    return NextResponse.json(
      { error: "Token de autenticação inválido ou expirado." },
      { status: 401 }
    );
  }

  try {
    const restSnap = await adminDb
      .collection("restaurantes")
      .doc(restauranteId)
      .get();

    if (!restSnap.exists) {
      return NextResponse.json(
        { error: "Estabelecimento não encontrado." },
        { status: 404 }
      );
    }

    const rest = restSnap.data() || {};
    const urlObj = new URL(request.url);
    const formato = urlObj.searchParams.get("formato") || "padrao";
    const download = urlObj.searchParams.get("download") === "1";
    const altaResolucao = formato === "impressao";

    const nomeEstabelecimento = String(rest.nome || "Estabelecimento MAYaMenu");
    const identidadeEstabelecimento = String(
      rest.identidadeEstabelecimento ||
        rest.licenca?.id ||
        `MY-${restauranteId.slice(0, 8).toUpperCase()}`
    );
    const slug = String(rest.slug || "");
    const urlBase =
      (process.env.NEXT_PUBLIC_APP_URL || URL_BASE_PADRAO)
        .trim()
        .replace(/\/+$/, "") || URL_BASE_PADRAO;
    const urlAcesso = slug ? `${urlBase}/r/${slug}?mesa=1` : `${urlBase}/acesso`;
    const codigoExibido = String(
      rest.licenca?.id || identidadeEstabelecimento
    ).toUpperCase();

    const dataEmissaoFormatada = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
    }).format(
      rest.trialInicioEm ? new Date(String(rest.trialInicioEm)) : new Date()
    );

    const planoNome =
      rest.plano === "essencial"
        ? "Plano Essencial"
        : rest.plano === "enterprise"
          ? "Plano Enterprise"
          : `Plano Pro • ${VALIDADE_CARTAO_DIAS} dias`;

    const png = await gerarPngCartaoPersonalizado({
      nomeEstabelecimento,
      identidadeEstabelecimento,
      codigoExclusivo: codigoExibido,
      urlAcesso,
      dataEmissaoFormatada,
      validadeLabel: `${VALIDADE_CARTAO_DIAS} dias`,
      planoNome,
      statusBadge: "Cartão ativo",
      altaResolucao,
    });

    return new NextResponse(new Uint8Array(png.buffer), {
      status: 200,
      headers: {
        "Content-Type": png.contentType,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${png.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[cartao-imagem] Falha ao gerar PNG:", err);
    return NextResponse.json(
      { error: "Não foi possível gerar a imagem do cartão agora." },
      { status: 503 }
    );
  }
}
