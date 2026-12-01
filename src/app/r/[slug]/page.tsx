import { Suspense } from "react";
import Link from "next/link";
import { obterRestaurantePorSlugValido, obterCardapioDoRestaurante } from "@/lib/restaurante-service";
import { resolverClasseTemaRestaurante } from "@/lib/tema";
import { MenuView } from "@/components/cliente/menu-view";
import { CartProvider } from "@/context/cart-context";
import { Store, ArrowLeft } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cardápio Digital",
  description: "Faça seu pedido diretamente na mesa sem filas ou esperas.",
};

async function MenuContent({
  paramsPromise,
  searchParamsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
  searchParamsPromise: Promise<{ mesa?: string; qr?: string }>;
}) {
  const { slug } = await paramsPromise;
  const { mesa, qr } = await searchParamsPromise;
  const numeroMesa = mesa ? Number(mesa) || mesa : 1;

  // Tenant Existence Guard: bloqueia renderização de apps fantasmas se o restaurante não existir
  const restaurante = await obterRestaurantePorSlugValido(slug);

  if (!restaurante) {
    return (
      <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-6 text-center antialiased">
        <div className="max-w-md w-full bg-card border border-border p-6 sm:p-8 rounded-3xl shadow-sm flex flex-col items-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
            <Store className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
              Cardápio Temporariamente Indisponível
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              O estabelecimento solicitado não foi encontrado ou está em processo de ativação. Por favor, solicite o QR Code atualizado ao garçom ou à equipe do balcão.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-muted hover:bg-neutral-200 text-sm font-semibold text-foreground transition-colors border border-border"
          >
            <ArrowLeft className="w-4 h-4 text-muted-foreground" />
            <span>Voltar ao Início</span>
          </Link>
        </div>
      </main>
    );
  }

  // Guard de Suspensão de Estabelecimento: bloqueia pedidos nas mesas se o restaurante estiver suspenso
  if (restaurante.suspenso || restaurante.configuracoes?.suspenso) {
    return (
      <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-6 text-center antialiased">
        <div className="max-w-md w-full bg-card border border-border p-6 sm:p-8 rounded-3xl shadow-sm flex flex-col items-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-200 text-red-700 flex items-center justify-center">
            <Store className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
              {restaurante.nome}
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              O atendimento digital deste estabelecimento está temporariamente pausado. Por favor, solicite atendimento diretamente à equipe no local.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const cardapio = await obterCardapioDoRestaurante(restaurante.id);
  const classeTema = resolverClasseTemaRestaurante(restaurante);

  return (
    <div className={`min-h-screen ${classeTema} bg-background text-foreground transition-colors duration-200`}>
      <CartProvider slug={slug} mesaInicial={numeroMesa}>
        <MenuView
          restaurante={restaurante}
          cardapio={cardapio}
          numeroMesa={numeroMesa}
          qrCredencial={qr}
        />
      </CartProvider>
    </div>
  );
}

export default function PublicMenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mesa?: string; qr?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background flex items-center justify-center text-foreground">
          <div className="animate-pulse text-sm font-semibold tracking-wider uppercase text-muted-foreground">
            Carregando Cardápio...
          </div>
        </div>
      }
    >
      <MenuContent paramsPromise={params} searchParamsPromise={searchParams} />
    </Suspense>
  );
}
