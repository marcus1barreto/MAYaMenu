import Link from "next/link";
import Image from "next/image";
import { moduloAtivo } from "@/lib/modules";
import type { Metadata } from "next";
import {
  ArrowRight,
  Sparkles,
  Smartphone,
  ChefHat,
  TrendingUp,
  CheckCircle2,
  HelpCircle,
  LogIn,
  Zap,
  Printer,
  QrCode,
  ShieldCheck,
  Boxes,
  Cpu,
  FileSpreadsheet,
  Lock,
} from "lucide-react";

export const metadata: Metadata = {
  title: "MAYaMenu | Menus Inteligentes para Restaurantes, Bares e Lanchonetes",
  description:
    "Tecnologia de grandes restaurantes acessível para o seu negócio. Cardápio digital PWA e gestão de pedidos ágil, limpo e direto.",
  openGraph: {
    title: "MAYaMenu | Menus Inteligentes para Restaurantes, Bares e Lanchonetes",
    description:
      "Tecnologia de grandes restaurantes acessível para o seu negócio. Cardápio digital PWA e gestão de pedidos ágil, limpo e direto.",
    type: "website",
    locale: "pt_BR",
    siteName: "MAYaMenu",
  },
  twitter: {
    card: "summary_large_image",
    title: "MAYaMenu | Menus Inteligentes para Restaurantes, Bares e Lanchonetes",
    description:
      "Tecnologia para restaurantes com 30 dias grátis de acesso completo ao MAYaMenu Pro. Depois, escolha o plano Essencial ou Pro.",
  },
};

function HeroMockup() {
  return (
    <div className="relative mx-auto w-full max-w-[440px] lg:max-w-lg pt-2 pb-10 sm:pb-14">
      {/* Painel Principal ao Fundo (Salão ao Vivo) */}
      <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-xl">
        <Image
          src="/salao-ao-vivo.webp"
          alt="Painel Salão ao Vivo do MAYaMenu"
          width={800}
          height={1085}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 440px, 512px"
          className="h-auto w-full object-cover"
          priority
        />
      </div>

      {/* Tela Flutuante à Frente (Celular - Cardápio do Cliente) */}
      <div className="absolute -bottom-2 right-2 w-36 overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-[0_20px_50px_rgba(0,0,0,0.18)] sm:-right-4 sm:w-44 lg:w-48">
        <Image
          src="/cardapio-cliente.webp"
          alt="Cardápio Digital no Celular do Cliente"
          width={707}
          height={1343}
          sizes="(max-width: 640px) 144px, (max-width: 1024px) 176px, 192px"
          className="h-auto w-full object-cover"
        />
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-neutral-900 flex flex-col selection:bg-primary selection:text-white antialiased font-sans overflow-x-clip">
      {/* 1. NAVBAR CLARA & PROFISSIONAL */}
      <header className="sticky top-0 z-50 w-full border-b border-neutral-200/80 bg-white/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 shrink-0 group">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-rose-600 to-red-600 flex items-center justify-center shadow-md shadow-rose-600/20 group-hover:scale-105 transition-transform duration-300">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </div>
            <div className="flex flex-col">
              <span className="font-black text-base sm:text-lg tracking-tight text-neutral-950 flex items-center gap-1.5">
                MAYaMenu
                <span className="text-xs uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                  B2B
                </span>
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-neutral-600">
            <a href="#pilares" className="hover:text-rose-600 transition-colors">
              Como Funciona
            </a>
            <a href="#novidades" className="hover:text-rose-600 transition-colors flex items-center gap-1.5">
              <span>Novidades</span>
              <span className="px-1.5 py-0.5 rounded text-xs font-black uppercase tracking-wider bg-rose-100 text-rose-700 border border-rose-200">
                NOVO
              </span>
            </a>
            <a href="#perguntas" className="hover:text-rose-600 transition-colors">
              Dúvidas
            </a>
            <Link href="/manual" className="hover:text-rose-600 transition-colors">
              Manual & FAQ
            </Link>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-neutral-800 hover:text-neutral-950 rounded-xl hover:bg-neutral-100 border border-neutral-200/90 transition-all shadow-xs"
            >
              <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-neutral-500" />
              <span>Acessar Painel</span>
            </Link>
          </div>
        </div>

        {/* Navegação rápida mobile */}
        <nav
          aria-label="Atalhos da página"
          className="md:hidden border-t border-neutral-100 bg-white/95 px-3.5 py-2 flex items-center gap-4 overflow-x-auto no-scrollbar text-xs font-semibold text-neutral-600"
        >
          <a href="#pilares" className="shrink-0 py-1 hover:text-rose-600">
            Como Funciona
          </a>
          <a href="#novidades" className="shrink-0 py-1 hover:text-rose-600">
            Novidades
          </a>
          <a href="#perguntas" className="shrink-0 py-1 hover:text-rose-600">
            Dúvidas
          </a>
          <Link href="/manual" className="shrink-0 py-1 hover:text-rose-600">
            Manual & FAQ
          </Link>
        </nav>
      </header>

      <main className="flex-1 overflow-x-clip">
        {/* 2. HERO SECTION (M3 DISPLAY & HEADLINE ESCANEÁVEL EM SMARTPHONES) */}
        <section className="relative overflow-hidden pt-8 sm:pt-16 md:pt-20 pb-14 md:pb-24 border-b border-neutral-200/70 bg-gradient-to-b from-rose-50/30 via-white to-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            {/* Texto à Esquerda (7 cols) */}
            <div className="lg:col-span-7 flex flex-col items-start text-left z-10">
              {/* Badge Superior */}
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 mb-4 sm:mb-5 shadow-xs">
                <Sparkles className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>30 dias grátis com todos os recursos Pro</span>
              </div>

              {/* Título H1 M3 Headline */}
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-neutral-950 leading-[1.15]">
                Quanto custa um guardanapo extra?{" "}
                <span className="text-rose-600 block sm:inline">
                  MAYaMenu custa menos.
                </span>
              </h1>

              {/* Subtítulo M3 Body Large */}
              <p className="mt-4 sm:mt-5 text-base sm:text-lg lg:text-xl text-neutral-600 max-w-2xl font-normal leading-relaxed">
                Organize a sua cozinha, acabe com a confusão nos pedidos e controle todo o salão sem dor de cabeça.{" "}
                <strong className="text-neutral-950 font-bold">
                  Experimente todos os recursos do Pro por 30 dias grátis
                </strong>
                . Depois, escolha o Essencial por R$ 39,90/mês ou o Pro por R$ 119,90/mês, sem fidelidade ou multa.
              </p>

              {/* CTAs de Conversão (Áreas de toque mínimas de 44px) */}
              <div className="mt-7 sm:mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                <Link
                  href="/admin"
                  className="inline-flex items-center justify-center gap-2 px-6 sm:px-7 py-3.5 text-sm sm:text-base font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-lg shadow-rose-600/25 active:scale-95 transition-all group text-center"
                >
                  <span>Comece seu teste grátis de 30 dias</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
                </Link>
              </div>

              {/* Micro-aviso de confiança (M3 Label) */}
              <div className="mt-6 flex flex-wrap items-center gap-3 sm:gap-4 text-xs font-medium text-neutral-600">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  Sem fidelidade ou multas
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  Funciona no celular do cliente
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  Tarifa Flexível sob consulta comercial
                </span>
              </div>
            </div>

            {/* Mockup do Produto à Direita (5 cols) */}
            <div className="lg:col-span-5 relative flex items-center justify-center w-full">
              <HeroMockup />
            </div>
          </div>
        </section>

        {/* 3. SEÇÃO PILARES (TECNOLOGIA DE GIGANTE, PREÇO DE BAIRRO) */}
        <section id="pilares" className="py-16 md:py-24 max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
            <h2 className="text-xs sm:text-sm uppercase tracking-widest font-black text-rose-600 mb-2.5">
              Tecnologia de Gigante, Preço de Guardanapo
            </h2>
            <p className="text-2xl sm:text-4xl font-black text-neutral-950 tracking-tight">
              Tudo o que seu salão precisa para rodar sem atrito e com zero complicação
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Card 1: PWA */}
            <article className="p-7 sm:p-8 rounded-3xl bg-white border border-neutral-200 shadow-xs hover:shadow-lg hover:border-neutral-300 transition-all duration-300 flex flex-col justify-between group">
              <div>
                <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <Smartphone className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-neutral-950 mb-2.5">Acesso Imediato (PWA)</h3>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Nenhum app pesado para baixar. O cliente senta à mesa, aponta a câmera do celular e pede na hora.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-neutral-100 flex items-center gap-2 text-xs text-neutral-600 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Zero atrito na entrada do cliente</span>
              </div>
            </article>

            {/* Card 2: KDS */}
            <article className="p-7 sm:p-8 rounded-3xl bg-white border border-neutral-200 shadow-xs hover:shadow-lg hover:border-neutral-300 transition-all duration-300 flex flex-col justify-between group">
              <div>
                <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <ChefHat className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-neutral-950 mb-2.5">Cozinha em Paz (KDS)</h3>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Fim dos papéis perdidos ou ilegíveis. O pedido sai da mesa diretamente para a tela da cozinha em ordem cronológica.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-neutral-100 flex items-center gap-2 text-xs text-neutral-600 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Organização instantânea por rodadas</span>
              </div>
            </article>

            {/* Card 3: Vendas */}
            <article className="p-7 sm:p-8 rounded-3xl bg-white border border-neutral-200 shadow-xs hover:shadow-lg hover:border-neutral-300 transition-all duration-300 flex flex-col justify-between group">
              <div>
                <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                  <TrendingUp className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-neutral-950 mb-2.5">Aumento de Vendas</h3>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  O sistema sinaliza o salão sobre o ritmo de consumo de cada mesa. A tecnologia trabalhando para elevar o ticket médio.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-neutral-100 flex items-center gap-2 text-xs text-neutral-600 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Radar proativo de salão e mesas</span>
              </div>
            </article>
          </div>
        </section>

        {/* 3.1 SEÇÃO NOVIDADES & ATUALIZAÇÕES TECNOLÓGICAS (LANÇAMENTOS RECENTES) */}
        <section id="novidades" className="py-16 md:py-24 border-t border-neutral-200/80 bg-gradient-to-b from-neutral-50/70 via-white to-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-black uppercase tracking-wider mb-3 shadow-2xs">
                <Sparkles className="w-3.5 h-3.5 text-rose-600" />
                <span>Lançamentos & Inovações 2026</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-black text-neutral-950 tracking-tight">
                O MAYaMenu está sempre um passo à frente no seu salão
              </h2>
              <p className="mt-3 text-neutral-600 text-sm sm:text-base max-w-2xl mx-auto">
                Tecnologias recém-lançadas para acelerar o fechamento de contas, cortar custos com equipamentos caros e blindar a segurança financeira do seu restaurante.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Card 1: Web Serial USB */}
              <article className="p-6 sm:p-7 rounded-3xl bg-white border border-neutral-200/90 shadow-sm hover:shadow-md hover:border-rose-300 transition-all flex flex-col justify-between group">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Printer className="w-5 h-5" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-100 text-rose-700 border border-rose-200">
                      NOVO
                    </span>
                  </div>
                  <h3 className="text-lg font-black text-neutral-950 mb-2">
                    Impressão Térmica USB (Sem Drivers)
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    Conecte impressoras térmicas USB de 58mm ou 80mm direto no Google Chrome ou Edge. O sistema memoriza o dispositivo e corta o papel automaticamente sem instalar drivers locais.
                  </p>
                </div>
                <div className="mt-5 pt-3 border-t border-neutral-100 flex items-center gap-1.5 text-xs font-bold text-primary">
                  <Cpu className="w-3.5 h-3.5" />
                  <span>Epson, Elgin, Bematech e pos80</span>
                </div>
              </article>

              {/* Card 2: Pix ESC/POS */}
              <article className="p-6 sm:p-7 rounded-3xl bg-white border border-neutral-200/90 shadow-sm hover:shadow-md hover:border-emerald-300 transition-all flex flex-col justify-between group">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-300">
                      NOVO
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-neutral-950 mb-2">
                    QR Code Pix Impresso no Papel
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    O cupom impresso sai com o QR Code Pix no valor exato da mesa, seguindo o padrão oficial do Banco Central. O cliente aponta o celular e paga na hora da entrega da conta.
                  </p>
                </div>
                <div className="mt-5 pt-3 border-t border-neutral-100 flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Zero taxa • Direto na sua conta</span>
                </div>
              </article>

              {/* Card 3: Fechamento Blindado */}
              <article className="p-6 sm:p-7 rounded-3xl bg-white border border-neutral-200/90 shadow-sm hover:shadow-md hover:border-sky-300 transition-all flex flex-col justify-between group">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-sky-50 text-sky-900 border border-sky-300">
                      SEGURANÇA
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-neutral-950 mb-2">
                    Fechamento Blindado no Caixa
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    Mesas pagas são seladas de forma definitiva no sistema. Clientes jamais conseguem reabrir comandas ou adicionar itens a contas já encerradas.
                  </p>
                </div>
                <div className="mt-5 pt-3 border-t border-neutral-100 flex items-center gap-1.5 text-xs font-bold text-sky-800">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Fechamento à prova de adulterações</span>
                </div>
              </article>

              {/* Card 4: Fábrica de Licenças */}
              <article className="p-6 sm:p-7 rounded-3xl bg-white border border-neutral-200/90 shadow-sm hover:shadow-md hover:border-amber-300 transition-all flex flex-col justify-between group">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-300 text-amber-800 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Boxes className="w-5 h-5" />
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-50 text-amber-900 border border-amber-300">
                      B2B / REDES
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-neutral-950 mb-2">
                    Fábrica de Licenças & Lotes CSV
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    Emita pacotes de 5 a 50 licenças com 1 clique para redes de franquias, eventos ou parceiros comerciais, com exportação instantânea para planilha e disparo direto no WhatsApp.
                  </p>
                </div>
                <div className="mt-5 pt-3 border-t border-neutral-100 flex items-center gap-1.5 text-xs font-bold text-amber-800">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Onboarding em menos de 1 minuto</span>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* 4. PLANOS COMERCIAIS */}
        <section id="precos" className="py-16 md:py-24 border-t border-neutral-200 bg-neutral-50/60">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <div className="text-center mb-10 sm:mb-12">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 mb-3.5">
                <Sparkles className="w-3.5 h-3.5" /> 30 dias grátis • Acesso completo ao Pro
              </span>
              <h2 className="text-3xl sm:text-5xl font-black text-neutral-950 tracking-tight">
                Comece com liberdade. Cresça com previsibilidade.
              </h2>
              <p className="mt-4 text-neutral-600 text-base sm:text-lg max-w-2xl mx-auto">
                Teste todos os recursos do MAYaMenu Pro durante 30 dias. Depois, escolha a estrutura que faz sentido para a operação do seu estabelecimento.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <article className="rounded-3xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-sm flex flex-col">
                <span className="text-xs font-black uppercase tracking-wider text-neutral-500">Plano Essencial</span>
                <div className="mt-3 flex items-baseline gap-1">
                  <strong className="text-4xl font-black text-neutral-950 tabular-nums">R$ 39,90</strong>
                  <span className="text-sm text-neutral-500">/mês</span>
                </div>
                <p className="mt-3 text-sm text-neutral-600">Cardápio digital profissional para apresentar seus produtos e receber pedidos pelo canal direto.</p>
                <ul className="mt-5 space-y-2.5 text-sm text-neutral-700">
                  {["Cardápio digital PWA com QR Code","Link direto para WhatsApp","Categorias e itens ilimitados","Identidade visual do estabelecimento","Suporte padrão"].map((item) => (
                    <li key={item} className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />{item}</li>
                  ))}
                </ul>
                <Link href="/admin" className="mt-7 inline-flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 px-5 py-3 text-sm font-bold text-neutral-900 hover:bg-neutral-50">Começar teste grátis</Link>
              </article>
              <article className="relative rounded-3xl border-2 border-primary bg-white p-6 sm:p-8 shadow-xl flex flex-col">
                <span className="absolute -top-3 right-6 rounded-full bg-primary px-3 py-1 text-xs font-black uppercase tracking-wider text-primary-foreground">Experimente por 30 dias</span>
                <span className="text-xs font-black uppercase tracking-wider text-rose-600">Plano Pro</span>
                <div className="mt-3 flex items-baseline gap-1">
                  <strong className="text-4xl font-black text-neutral-950 tabular-nums">R$ 119,90</strong>
                  <span className="text-sm text-neutral-500">/mês</span>
                </div>
                <p className="mt-3 text-sm text-neutral-600">Gestão integrada do salão, equipe e cozinha, com todos os recursos do Essencial.</p>
                <ul className="mt-5 space-y-2.5 text-sm text-neutral-700">
                  {["Tudo do Essencial","Gestão completa de salão e mesas","Terminal do garçom","KDS da cozinha em tempo real","Fechamento de conta com Pix dinâmico","Impressão térmica USB","Elegibilidade ao ecossistema de patrocínio B2B"].map((item) => (
                    <li key={item} className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />{item}</li>
                  ))}
                </ul>
                <Link href="/admin" className="mt-7 inline-flex min-h-11 items-center justify-center rounded-xl bg-rose-600 px-5 py-3 text-sm font-bold text-white hover:bg-rose-700">Começar teste grátis de 30 dias</Link>
              </article>
            </div>
            <p className="mt-6 text-center text-xs text-neutral-500">
              Sem fidelidade ou multa. A Tarifa Flexível pode ser consultada com a equipe comercial para condições específicas.
            </p>
          </div>
        </section>

        {/* 5. SEÇÃO PERGUNTAS FREQUENTES (FAQ) */}
        <section id="perguntas" className="py-16 md:py-24 max-w-4xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-10 sm:mb-12">
            <h2 className="text-2xl sm:text-3xl font-black text-neutral-950">Dúvidas Frequentes</h2>
            <p className="text-neutral-600 text-sm mt-2">
              Respostas diretas e sem enrolação para o seu dia a dia.
            </p>
          </div>

          <div className="space-y-4">
            <div className="p-6 rounded-2xl bg-white border border-neutral-200 shadow-xs">
              <h3 className="font-bold text-neutral-950 text-base flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-rose-600 shrink-0" />
                Preciso comprar máquinas ou tablets especiais?
              </h3>
              <p className="text-sm text-neutral-600 mt-2 leading-relaxed">
                Não. O MAYaMenu é 100% web e PWA. Funciona em qualquer celular com câmera (Android e iPhone) dos seus clientes, e nos aparelhos que você e sua equipe já utilizam.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-neutral-200 shadow-xs">
              <h3 className="font-bold text-neutral-950 text-base flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-rose-600 shrink-0" />
                E se a internet do meu estabelecimento oscilar?
              </h3>
              <p className="text-sm text-neutral-600 mt-2 leading-relaxed">
                Nossa tecnologia conta com modo de contingência offline via QR Code. Se o sinal oscilar, o garçom e o cliente continuam registrando e conferindo pedidos pelo celular sem depender de conexão contínua.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-neutral-200 shadow-xs">
              <h3 className="font-bold text-neutral-950 text-base flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-rose-600 shrink-0" />
                E se eu precisar de mais mesas do que o meu plano atual?
              </h3>
              <p className="text-sm text-neutral-600 mt-2 leading-relaxed">
                O Plano Essencial oferece o cardápio digital e os recursos de apresentação. O Plano Pro acrescenta gestão de salão e mesas, terminal do garçom, KDS em tempo real, Pix dinâmico, impressão térmica USB e elegibilidade ao patrocínio B2B. Todo novo cadastro começa com 30 dias de acesso completo ao Pro.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* 6. FOOTER CLARO & MINIMALISTA */}
      <footer className="border-t border-neutral-200 bg-neutral-50 py-12 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6 text-sm text-neutral-600">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg bg-rose-600 flex items-center justify-center text-white">
              <Sparkles className="w-4 h-4" />
            </div>
            <span className="font-black text-neutral-950 tracking-tight">MAYaMenu</span>
            <span className="text-neutral-500 text-xs">por MAYaRAnas Sistemas</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 text-xs font-semibold text-neutral-600">
            <Link href="/historico" className="hover:text-rose-600 transition-colors">
              Meus Recibos
            </Link>
            <Link href="/admin" className="hover:text-rose-600 transition-colors">
              Acesso Restaurante
            </Link>
            <a href="#pilares" className="hover:text-rose-600 transition-colors">
              PWA e KDS
            </a>
            <Link href="/manual" className="hover:text-rose-600 transition-colors">
              Manual & FAQ
            </Link>
            {moduloAtivo("mod.vendas_assinaturas") ? (
              <Link href="/precos" className="hover:text-rose-600 transition-colors">
                Planos & Preços
              </Link>
            ) : (
              <a href="#precos" className="hover:text-rose-600 transition-colors">
                Pré-lançamento Grátis
              </a>
            )}
            <Link href="/termos-de-uso" className="hover:text-rose-600 transition-colors">
              Termos de Uso
            </Link>
            <Link href="/politica-de-privacidade" className="hover:text-rose-600 transition-colors">
              Privacidade (LGPD)
            </Link>
          </div>

          <div className="text-xs text-neutral-600 text-center md:text-right space-y-1">
            <div className="font-semibold text-neutral-800">
              MAYaMenu por MAYaRAnas Sistemas • 70.099.118/0001-02
            </div>
            <div className="flex flex-wrap items-center justify-center md:justify-end gap-x-2 gap-y-1 text-xs text-neutral-600">
              <a
                href="mailto:suporte@mayamenu.com.br"
                className="hover:text-rose-600 transition-colors underline underline-offset-2"
              >
                suporte@mayamenu.com.br
              </a>
              <span aria-hidden="true">•</span>
              <a
                href="mailto:comercial@mayamenu.com.br"
                className="hover:text-rose-600 transition-colors underline underline-offset-2"
              >
                comercial@mayamenu.com.br
              </a>
            </div>
            <div className="text-xs text-neutral-500">
              © 2026 MAYARANAS SISTEMAS INOVA SIMPLES (I.S.) • CNPJ 70.099.118/0001-02
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
