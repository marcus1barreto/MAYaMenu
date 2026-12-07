import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { Dancing_Script, Rubik } from "next/font/google";

const fonteAcaiteriaScript = Dancing_Script({
  subsets: ["latin"],
  weight: ["700"],
  display: "swap",
});

const fonteAcaiteriaDisplay = Rubik({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  display: "swap",
});
import {
  ArrowRight,
  Headset,
  ShieldCheck,
  Zap,
  ChartNoAxesColumnIncreasing,
  Handshake,
  Store,
  KeyRound,
  Menu,
} from "lucide-react";

export const metadata: Metadata = {
  title: "MAYaMenu | Menu Digital Inteligente",
  description:
    "Conheça o MAYaMenu, solicite seu cartão de acesso ou entre no seu painel.",
};

const benefits = [
  { icon: ShieldCheck, label: "Seguro e confiável" },
  { icon: Zap, label: "Acesso rápido" },
  { icon: ChartNoAxesColumnIncreasing, label: "Gestão eficiente" },
  { icon: Handshake, label: "Suporte especializado" },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen w-full max-w-full overflow-x-clip bg-[#eef4ef] px-0 py-0 text-slate-950 sm:px-4 sm:py-5 lg:px-6 lg:py-6">
      <div className="relative mx-auto min-h-screen w-full max-w-[1340px] overflow-x-clip bg-white shadow-[0_24px_64px_-24px_rgba(6,68,32,0.18)] sm:min-h-0 sm:rounded-[28px] sm:border sm:border-emerald-950/10">
        {/* BLOCO CONTÍNUO TOPO + HERO + ONDA VERDE + PILARES */}
        <div className="relative isolate w-full overflow-hidden bg-[#fafaf6] sm:rounded-t-[28px]">
          {/* Folhagens superiores dissolvidas no topo direito (sem corte seco) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 z-[2] h-48 w-full overflow-hidden sm:h-64 sm:w-[70%] lg:w-[58%]"
            style={{
              maskImage:
                "radial-gradient(ellipse 88% 92% at 88% 10%, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.45) 52%, transparent 88%)",
              WebkitMaskImage:
                "radial-gradient(ellipse 88% 92% at 88% 10%, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.45) 52%, transparent 88%)",
            }}
          >
            <Image
              src="/folhagens-topo.jpg"
              alt=""
              fill
              sizes="(max-width: 1340px) 100vw, 780px"
              className="object-cover object-right-top opacity-75 blur-[0.8px] saturate-115"
            />
          </div>

          {/* HEADER CLARO E CONTÍNUO */}
          <header className="relative z-30 flex h-[76px] w-full items-center justify-between gap-2 bg-gradient-to-r from-white/98 via-white/92 to-white/60 px-3.5 backdrop-blur-[2px] sm:h-[78px] sm:px-8 lg:px-12">
            <Link
              href="/"
              className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A35] focus-visible:ring-offset-2 sm:gap-2.5"
              aria-label="MAYaMenu - início"
            >
              <Image
                src="/mayamenu-marca.svg"
                alt=""
                width={44}
                height={44}
                preload
                className="h-9 w-9 shrink-0 sm:h-11 sm:w-11"
              />
              <span className="min-w-0 leading-tight">
                <strong className="block truncate text-[19px] font-black tracking-tight text-[#065829] sm:text-[23px]">
                  MAYaMenu
                </strong>
                <small className="block truncate text-[11px] font-semibold text-slate-700 sm:text-xs">
                  Menu Digital Inteligente
                </small>
              </span>
            </Link>

            <nav
              aria-label="Navegação principal"
              className="hidden items-center gap-8 text-sm font-semibold text-slate-800 md:flex"
            >
              <a
                href="#inicio"
                className="border-b-2 border-[#087A35] py-2 font-bold text-[#065829]"
              >
                Início
              </a>
              <Link
                href="/cartao-de-acesso"
                className="py-2 transition-colors hover:text-[#087A35]"
              >
                Como funciona
              </Link>
              <Link
                href="/precos"
                className="py-2 transition-colors hover:text-[#087A35]"
              >
                Planos
              </Link>
            </nav>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <a
                href="mailto:suporte@mayamenu.com.br"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-emerald-950/10 bg-white/95 px-3.5 text-xs font-bold text-[#064420] shadow-md shadow-emerald-950/10 transition hover:border-emerald-400 hover:bg-white sm:gap-2 sm:px-4 sm:text-sm"
              >
                <Headset className="h-4 w-4 shrink-0 text-[#087A35]" />
                <span>Suporte</span>
              </a>
              <details className="relative md:hidden">
                <summary
                  aria-label="Abrir menu"
                  className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-xs transition hover:bg-emerald-50"
                >
                  <Menu className="h-5 w-5" />
                </summary>
                <div className="absolute top-12 right-0 z-50 flex min-w-52 flex-col gap-1 rounded-2xl border border-emerald-900/15 bg-white p-2 shadow-xl">
                  <a
                    href="#inicio"
                    className="inline-flex min-h-11 items-center rounded-xl bg-emerald-50/70 px-3 py-2 text-sm font-bold text-[#065829]"
                  >
                    Início
                  </a>
                  <Link
                    href="/cartao-de-acesso"
                    className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-emerald-50 hover:text-[#06652D]"
                  >
                    Como funciona
                  </Link>
                  <Link
                    href="/precos"
                    className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-emerald-50 hover:text-[#06652D]"
                  >
                    Planos
                  </Link>
                </div>
              </details>
            </div>
          </header>

          {/* HERO CLARA, QUENTE E CONTÍNUA */}
          <section id="inicio" className="relative isolate w-full overflow-x-clip">
            {/* Camada 1: Fundo ambiental quente e desfocado do salão */}
            <Image
              src="/hero-salao-fundo_desfoque.jpg"
              alt=""
              fill
              preload
              sizes="(max-width: 1340px) 100vw, 1340px"
              className="object-cover object-center brightness-[1.06] saturate-[1.04]"
            />

            {/* Camada 2: Gradiente claro luminoso à esquerda para máximo contraste da tipografia escura */}
            <div
              aria-hidden="true"
              className="absolute inset-0 z-[1] bg-gradient-to-r from-[#fafaf6]/98 via-[#f7f7f0]/92 via-[52%] to-[#fafaf6]/55 sm:via-[46%] sm:to-transparent"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 z-[1] h-20 bg-gradient-to-b from-white/85 via-white/40 to-transparent"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 z-[1] h-32 bg-gradient-to-t from-white/95 via-white/55 to-transparent"
            />

            {/* CONTEÚDO PRINCIPAL + MÃO/SMARTPHONE RECORTADA */}
            <div className="relative z-10 grid w-full grid-cols-1 items-end gap-7 px-4 pt-7 pb-4 sm:px-8 sm:pt-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-4 lg:px-12 lg:pt-12 lg:pb-0">
              {/* Esquerda: Headline + Subtítulo + 2 Cards integrados */}
              <div className="min-w-0 pb-1 lg:pb-14">
                <h1 className="text-[36px] leading-[1.05] font-black tracking-tight text-[#064420] sm:text-5xl lg:text-[56px]">
                  Bem-vindo ao
                  <br />
                  MAYaMenu!
                </h1>
                <p className="mt-3.5 max-w-[520px] text-[15px] leading-snug font-medium text-[#163824] sm:mt-4 sm:text-lg lg:text-[20px]">
                  Transforme a experiência do seu restaurante com um menu digital
                  moderno e interativo.
                </p>

                {/* DOIS CARDS INTEGRADOS NA HERO (VERDE EXTERNO + AZUL ACESSO) */}
                <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-7 sm:grid-cols-2">
                  {/* CARD 1: CONHECER / EXPERIMENTAR (VERDE) */}
                  <article className="flex min-w-0 flex-col justify-between gap-4 rounded-[22px] border border-white/90 bg-[#eef7e6]/94 p-5 shadow-[0_18px_38px_-16px_rgba(6,68,32,0.22)] backdrop-blur-md transition hover:border-emerald-300">
                    <div>
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#087A35] text-white shadow-md shadow-emerald-900/20">
                          <Store className="h-6 w-6" />
                        </div>
                        <h2 className="min-w-0 text-[17px] leading-tight font-extrabold tracking-tight text-[#064420] sm:text-lg">
                          Quero conhecer o MAYaMenu
                        </h2>
                      </div>
                      <p className="mt-3 text-sm leading-relaxed text-[#224430]">
                        Descubra todas as vantagens e solicite seu cartão de
                        acesso.
                      </p>
                    </div>
                    <Link
                      href="/cartao-de-acesso"
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#087A35] px-5 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#06652D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A35] focus-visible:ring-offset-2"
                    >
                      <span>Experimentar MAYaMenu</span>
                      <ArrowRight className="h-4 w-4 shrink-0" />
                    </Link>
                  </article>

                  {/* CARD 2: JÁ TENHO ACESSO (AZUL FUNCIONAL) */}
                  <article className="flex min-w-0 flex-col justify-between gap-4 rounded-[22px] border border-white/90 bg-[#ebf3fe]/94 p-5 shadow-[0_18px_38px_-16px_rgba(11,87,208,0.18)] backdrop-blur-md transition hover:border-blue-300">
                    <div>
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#0B57D0] text-white shadow-md shadow-blue-900/20">
                          <KeyRound className="h-6 w-6" />
                        </div>
                        <h2 className="min-w-0 text-[17px] leading-tight font-extrabold tracking-tight text-[#0a3678] sm:text-lg">
                          Já tenho acesso ao MAYaMenu
                        </h2>
                      </div>
                      <p className="mt-3 text-sm leading-relaxed text-[#264369]">
                        Acesse seu painel, consulte seus dados e muito mais.
                      </p>
                    </div>
                    <Link
                      href="/admin"
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0B57D0] px-5 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#0842A0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B57D0] focus-visible:ring-offset-2"
                    >
                      <span>Acessar MAYaMenu</span>
                      <ArrowRight className="h-4 w-4 shrink-0" />
                    </Link>
                  </article>
                </div>
              </div>

              {/* Direita: Mão + Smartphone recortada (sem caixa branca, sem cartão QR extra) */}
              <div className="relative flex min-w-0 items-end justify-center self-end pt-1 lg:justify-end lg:pt-0">
                <Image
                  src="/mao-celular-menu-cutout.webp"
                  alt="Mão segurando smartphone com o menu digital MAYaMenu"
                  width={900}
                  height={1213}
                  preload
                  sizes="(max-width: 640px) 235px, (max-width: 1024px) 320px, 430px"
                  className="pointer-events-none h-auto w-[230px] max-w-full select-none drop-shadow-[0_22px_34px_rgba(15,23,42,0.3)] sm:w-[310px] lg:-mb-5 lg:w-[390px] xl:w-[430px]"
                />
              </div>
            </div>

            {/* BARRA INFERIOR DE 4 PILARES + ONDA VERDE ORGÂNICA CONTÍNUA */}
            <div className="relative z-20 w-full pt-3 sm:pt-4">
              <div className="relative z-10 mx-auto max-w-[1220px] px-4 pb-5 sm:px-8 sm:pb-6 lg:px-10">
                <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 rounded-2xl border border-emerald-950/10 bg-white/95 px-4 py-4 shadow-[0_14px_34px_-14px_rgba(6,68,32,0.2)] backdrop-blur-md sm:grid sm:grid-cols-4 sm:gap-x-0 sm:rounded-full sm:px-4 sm:py-4">
                  {benefits.map(({ icon: Icon, label }, index) => (
                    <div
                      key={label}
                      className={`flex items-center justify-center gap-2 border-emerald-900/15 px-2 text-center text-xs font-bold text-[#0f3620] sm:gap-2.5 sm:px-3 sm:text-sm ${index < 3 ? "sm:border-r" : ""
                        }`}
                    >
                      <Icon className="h-5 w-5 shrink-0 text-[#087A35] sm:h-6 sm:w-6" />
                      <span>{label}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Onda verde dupla com fechamento orgânico suave para o rodapé branco */}
              <div aria-hidden="true" className="pointer-events-none -mt-9 w-full overflow-hidden sm:-mt-12">
                <svg
                  viewBox="0 0 1440 110"
                  preserveAspectRatio="none"
                  className="block h-14 w-full sm:h-20"
                >
                  <path
                    d="M0,42 C260,82 540,10 860,46 C1120,74 1310,34 1440,16 L1440,110 L0,110 Z"
                    fill="#52be4f"
                    fillOpacity="0.42"
                  />
                  <path
                    d="M0,58 C300,18 620,84 980,52 C1200,34 1340,44 1440,32 L1440,110 L0,110 Z"
                    fill="#06652D"
                  />
                  <path
                    d="M0,98 C360,80 760,112 1140,94 C1290,87 1380,92 1440,96 L1440,110 L0,110 Z"
                    fill="#ffffff"
                  />
                </svg>
              </div>
            </div>
          </section>
        </div>

        {/* CARD DE DIVULGAÇÃO DA PRIMEIRA ESPECIALIZAÇÃO: MAYaMenu Açaiteria */}
        <section
          aria-label="Especialização MAYaMenu Açaiteria"
          className="bg-white px-4 pt-2 pb-6 sm:px-8 lg:px-12"
        >
          <div
            className={`${fonteAcaiteriaDisplay.className} relative mx-auto max-w-[1160px] overflow-hidden rounded-[24px] border border-[#54236F]/15 shadow-[0_18px_44px_-20px_rgba(62,24,85,0.24)]`}
            style={{
              background:
                "radial-gradient(ellipse 60% 85% at 16% 30%, #ffffff 0%, #faf5fc 55%, #f3ebf7 100%)",
            }}
          >
            {/* Imagem full-bleed contínua ponta a ponta no desktop: sem corte vertical, 100% nítida à direita */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0 hidden lg:block"
            >
              <Image
                src="/images/mayamenu-acaiteria-card-v2.webp"
                alt=""
                fill
                unoptimized
                sizes="(max-width: 1200px) 100vw, 1160px"
                className="object-cover object-[right_top]"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "radial-gradient(ellipse 48% 78% at 18% 44%, rgba(255,255,255,0.44) 0%, rgba(250,245,252,0.18) 60%, transparent 100%)",
                }}
              />
            </div>

            <div className="relative z-10 grid grid-cols-1 items-center lg:min-h-[315px] lg:grid-cols-[0.84fr_1.16fr] xl:min-h-[336px]">
              {/* Esquerda: Tipografia fiel ao modelo (Rubik 800 + Dancing Script 700 + Swoosh afilado) */}
              <div className="flex flex-col items-start justify-center space-y-2.5 p-6 sm:p-8 lg:py-7 lg:pr-4 lg:pl-10">
                <span className="inline-flex items-center rounded-full border border-[#54236F]/20 bg-[#F1E8F5] px-3 py-1 text-[11px] font-bold tracking-wider text-[#54236F] uppercase">
                  Especialização MAYaMenu
                </span>

                <div className="inline-block pr-4">
                  <h2 className="leading-none">
                    <span className="block bg-gradient-to-b from-[#0b8a3f] to-[#05612b] bg-clip-text text-[34px] font-extrabold tracking-[-0.03em] text-transparent sm:text-[42px]">
                      MAYaMenu
                    </span>
                    <span
                      className={`${fonteAcaiteriaScript.className} -mt-0.5 -mr-4 block origin-left -rotate-[3.5deg] -skew-x-[7deg] pl-[27%] text-[42px] font-bold leading-[0.98] tracking-[0.01em] text-[#52146b] sm:-mt-0.5 sm:-mr-5 sm:text-[50px]`}
                      style={{
                        WebkitTextStroke: "1.2px #52146b",
                        paintOrder: "stroke fill",
                      }}
                    >
                      Açaiteria
                    </span>
                  </h2>
                  <svg
                    viewBox="0 0 220 20"
                    className="mt-0.5 ml-[36%] h-4 w-36 sm:w-44"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="acaiCardSwoosh" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#05662b" />
                        <stop offset="50%" stopColor="#2fae35" />
                        <stop offset="100%" stopColor="#7ed63c" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M3 16 C 64 2, 154 0, 215 10 C 220 11, 218 16, 212 15 C 150 9, 66 11, 6 17 Z"
                      fill="url(#acaiCardSwoosh)"
                    />
                  </svg>
                </div>

                <p className="max-w-[390px] text-base leading-snug font-bold text-[#56166d] sm:text-[18px]">
                  Uma experiência especializada para a gestão da sua açaiteria.
                </p>

                <div className="pt-1">
                  <Link
                    href="/acaiteria"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#54236F] px-6 text-sm font-bold text-white shadow-md shadow-purple-950/15 transition hover:-translate-y-0.5 hover:bg-[#3E1855] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54236F] focus-visible:ring-offset-2"
                  >
                    <span>Conheça a solução</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </Link>
                </div>
              </div>

              {/* Mobile/Tablet: imagem 100% nítida ponta a ponta com fade curto no topo */}
              <div className="relative lg:hidden">
                <div
                  className="relative aspect-[976/482] w-full overflow-hidden"
                  style={{
                    maskImage:
                      "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.88) 7%, black 14%)",
                    WebkitMaskImage:
                      "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.88) 7%, black 14%)",
                  }}
                >
                  <Image
                    src="/images/mayamenu-acaiteria-mobile-v2.webp"
                    alt="MAYaMenu Açaiteria — tablet com cardápio digital de açaí e copo de açaí personalizado"
                    fill
                    unoptimized
                    sizes="100vw"
                    className="object-cover object-center"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RODAPÉ */}
        <footer className="bg-white px-5 py-5 text-center text-xs text-slate-600 sm:rounded-b-[28px] sm:px-8">
          <div className="flex items-center justify-center gap-2">
            <Image
              src="/mayamenu-marca.svg"
              alt=""
              width={20}
              height={20}
              className="h-5 w-5"
            />
            <strong className="text-sm font-extrabold text-[#087A35]">
              MAYaMenu
            </strong>
          </div>
          <p className="mt-1 text-slate-600">
            Menu Digital Inteligente • MAYaRAnas Sistemas
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-slate-600">
            <Link
              href="/termos-de-uso"
              className="inline-flex min-h-11 items-center transition-colors hover:text-[#087A35]"
            >
              Termos de Uso
            </Link>
            <span aria-hidden="true">•</span>
            <Link
              href="/politica-de-privacidade"
              className="inline-flex min-h-11 items-center transition-colors hover:text-[#087A35]"
            >
              Privacidade
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
