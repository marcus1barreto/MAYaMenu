import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { Dancing_Script, Mali, Rubik } from "next/font/google";
import {
  ArrowRight,
  ChartNoAxesColumnIncreasing,
  Headset,
  Home,
  Leaf,
  Menu,
  Rocket,
  ShieldCheck,
  UserCircle2,
  Zap,
} from "lucide-react";

const fonteScript = Dancing_Script({
  subsets: ["latin"],
  weight: ["700"],
  display: "swap",
  variable: "--font-acaiteria-script",
});

const fonteDisplay = Rubik({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-acaiteria-display",
});

const fonteRodape = Mali({
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["italic"],
  display: "swap",
  variable: "--font-acaiteria-footer",
});

export const metadata: Metadata = {
  title: "MAYaMenu Açaiteria | Tecnologia e Sabor",
  description:
    "O sistema completo para sua açaiteria encantar seus clientes e crescer mais: cardápio digital, montador inteligente, cozinha organizada e relatórios detalhados.",
};

const beneficios = [
  { icon: Zap, label: "Implantação Rápida" },
  { icon: ChartNoAxesColumnIncreasing, label: "Gestão Inteligente" },
  { icon: ShieldCheck, label: "Segurança Garantida" },
  { icon: Headset, label: "Suporte Especializado" },
];

type TipoIconeRecurso = "cardapio" | "montador" | "cozinha" | "relatorios";

const recursos: Array<{
  titulo: string;
  subtitulo: string;
  imagem: string;
  alt: string;
  icone: TipoIconeRecurso;
}> = [
  {
    titulo: "Cardápio Personalizado",
    subtitulo: "Crie combinações únicas",
    imagem: "/images/mayamenu-acaiteria-feat-1.webp",
    alt: "Tigela de açaí com banana, morango e granola",
    icone: "cardapio",
  },
  {
    titulo: "Montador Inteligente",
    subtitulo: "Deixe o cliente montar",
    imagem: "/images/mayamenu-acaiteria-feat-2.webp",
    alt: "Bancada organizada com acompanhamentos e frutas para açaí",
    icone: "montador",
  },
  {
    titulo: "Cozinha Organizada",
    subtitulo: "Pedidos bem definidos",
    imagem: "/images/mayamenu-acaiteria-feat-3.webp",
    alt: "Tela KDS da cozinha exibindo pedidos organizados em tempo real",
    icone: "cozinha",
  },
  {
    titulo: "Relatórios Detalhados",
    subtitulo: "Conheça seu negócio",
    imagem: "/images/mayamenu-acaiteria-feat-4.webp",
    alt: "Gráficos de crescimento e desempenho do negócio",
    icone: "relatorios",
  },
];

function IconeRecurso({ tipo }: { tipo: TipoIconeRecurso }) {
  if (tipo === "cardapio") {
    return (
      <svg
        viewBox="0 0 48 48"
        className="h-10 w-10 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        {/* Folhinhas/colher saindo da tigela */}
        <path
          d="M24 22.5 C23.2 17, 19.8 11.2, 14.5 9.2 C16.5 14, 19.6 18.2, 23 20.6"
          fill="#4c1169"
        />
        <path
          d="M20.5 18.2 C16.2 17.8, 12.6 15.6, 11.2 13 C14.6 12.6, 18.2 14.4, 20.5 18.2 Z"
          fill="#4c1169"
        />
        <path
          d="M24.2 21.5 L31.2 10.6 C32 9.4, 33.8 10.5, 32.9 11.8 L25.6 22.4"
          fill="#4c1169"
        />
        {/* Tigela roxa de açaí */}
        <path
          d="M8.5 23.5 C8.5 33.8, 15.2 40.5, 24 40.5 C32.8 40.5, 39.5 33.8, 39.5 23.5 Z"
          fill="#4c1169"
        />
        {/* Base da tigela */}
        <rect x="17" y="38.5" width="14" height="3.5" rx="1.75" fill="#4c1169" />
        {/* Borda oval clara no topo da tigela */}
        <ellipse
          cx="24"
          cy="23.5"
          rx="15.5"
          ry="4.2"
          fill="#ffffff"
          stroke="#4c1169"
          strokeWidth="2.4"
        />
        {/* Destaque verde no centro da tigela (fiel ao modelo) */}
        <ellipse cx="24" cy="24.2" rx="5.6" ry="2.1" fill="#4ea82e" />
      </svg>
    );
  }

  if (tipo === "montador") {
    return (
      <svg
        viewBox="0 0 48 48"
        className="h-10 w-10 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <g transform="rotate(45 24 24)">
          <path
            d="M14 14 H20.5 C20.5 10.8, 27.5 10.8, 27.5 14 H34 V20.5 C30.8 20.5, 30.8 27.5, 34 27.5 V34 H27.5 C27.5 37.2, 20.5 37.2, 20.5 34 H14 V27.5 C17.2 27.5, 17.2 20.5, 14 20.5 Z"
            stroke="#4c1169"
            strokeWidth="2.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    );
  }

  if (tipo === "cozinha") {
    return (
      <svg
        viewBox="0 0 48 48"
        className="h-10 w-10 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M14 28.5 C9.4 27.6, 7.5 22.8, 9.6 18.6 C11.2 15.4, 14.8 14.2, 17.8 15.2 C19.1 11.4, 22.4 9.5, 24 9.5 C25.6 9.5, 28.9 11.4, 30.2 15.2 C33.2 14.2, 36.8 15.4, 38.4 18.6 C40.5 22.8, 38.6 27.6, 34 28.5 V38.5 C34 39.6, 33.1 40.5, 32 40.5 H16 C14.9 40.5, 14 39.6, 14 38.5 Z"
          stroke="#4c1169"
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="14"
          y1="34.5"
          x2="34"
          y2="34.5"
          stroke="#4c1169"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <line
          x1="20"
          y1="26"
          x2="20"
          y2="31"
          stroke="#4c1169"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <line
          x1="24"
          y1="25"
          x2="24"
          y2="31"
          stroke="#4c1169"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <line
          x1="28"
          y1="26"
          x2="28"
          y2="31"
          stroke="#4c1169"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 48 48"
      className="h-10 w-10 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      {/* Linha crescente com seta */}
      <path
        d="M9 26.5 L18.5 18.5 L24.5 22.5 L36.5 11"
        stroke="#4c1169"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M30.5 10.5 L37.2 10.5 L36.8 17.2"
        stroke="#4c1169"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 3 barras sólidas crescentes */}
      <rect x="11" y="30" width="5.8" height="10.5" rx="1.6" fill="#4c1169" />
      <rect x="20.6" y="25.5" width="5.8" height="15" rx="1.6" fill="#4c1169" />
      <rect x="30.2" y="20" width="5.8" height="20.5" rx="1.6" fill="#4c1169" />
    </svg>
  );
}

export default function AcaiteriaPage() {
  return (
    <main
      data-maya-theme="acaiteria"
      className={`${fonteDisplay.className} ${fonteDisplay.variable} ${fonteScript.variable} ${fonteRodape.variable} min-h-screen w-full max-w-full overflow-x-clip bg-[#f3eef7] px-0 py-0 text-slate-950 sm:px-4 sm:py-5 lg:px-6 lg:py-6`}
    >
      <div className="relative mx-auto min-h-screen w-full max-w-[1340px] overflow-hidden bg-white shadow-[0_24px_64px_-24px_rgba(62,24,85,0.22)] sm:min-h-0 sm:rounded-[28px] sm:border sm:border-[#54236F]/15">
        {/* HEADER FIEL À ARTE APROVADA + LINHA CURVA ROXA TRANSPARENTE (SEM COBRIR O TOPO DA HERO) */}
        <div className="relative z-30">
          <header className="flex h-[78px] w-full items-center justify-between gap-2 bg-white px-4 sm:px-8 lg:px-12">
            <Link
              href="/"
              className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54236F] focus-visible:ring-offset-2"
              aria-label="MAYaMenu Açaiteria - voltar ao início"
            >
              <Image
                src="/mayamenu-marca.svg"
                alt=""
                width={48}
                height={48}
                preload
                className="h-10 w-10 shrink-0 sm:h-12 sm:w-12"
              />
              <span className="min-w-0 leading-none">
                <strong className="block truncate text-[22px] font-extrabold tracking-[-0.025em] text-[#087A3B] sm:text-[26px]">
                  MAYaMenu
                </strong>
                <span
                  className={`${fonteScript.className} mt-0 block -rotate-[3deg] -skew-x-[6deg] pl-[26%] text-[22px] font-bold leading-none text-[#52146b] sm:text-[26px]`}
                  style={{
                    WebkitTextStroke: "0.75px #52146b",
                    paintOrder: "stroke fill",
                  }}
                >
                  Açaiteria
                </span>
              </span>
            </Link>

            <nav
              aria-label="Navegação principal"
              className="hidden items-center gap-6 text-sm font-bold text-[#3E1855] md:flex"
            >
              <Link
                href="/"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#54236F] px-4 py-1.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#3E1855]"
              >
                <Home className="h-4 w-4 shrink-0" />
                <span>Início</span>
              </Link>
              <Link
                href="/cartao-de-acesso"
                className="py-2 transition-colors hover:text-[#087A3B]"
              >
                Conheça a Solução
              </Link>
              <a
                href="#recursos"
                className="py-2 transition-colors hover:text-[#087A3B]"
              >
                Benefícios
              </a>
              <Link
                href="/precos"
                className="py-2 transition-colors hover:text-[#087A3B]"
              >
                Planos
              </Link>
              <Link
                href="/manual"
                className="py-2 transition-colors hover:text-[#087A3B]"
              >
                Manual
              </Link>
            </nav>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/acesso"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#54236F] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#3E1855] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#54236F] focus-visible:ring-offset-2 sm:px-5 sm:text-sm"
              >
                <UserCircle2 className="h-4 w-4 shrink-0" />
                <span>Fazer Login</span>
              </Link>

              <details className="relative md:hidden">
                <summary
                  aria-label="Abrir menu"
                  className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-full border border-[#54236F]/20 bg-[#F1E8F5]/70 text-[#3E1855] transition hover:bg-[#F1E8F5]"
                >
                  <Menu className="h-5 w-5" />
                </summary>
                <div className="absolute top-12 right-0 z-50 flex min-w-52 flex-col gap-1 rounded-2xl border border-[#54236F]/15 bg-white p-2 shadow-xl">
                  <Link
                    href="/"
                    className="inline-flex min-h-11 items-center rounded-xl bg-[#F1E8F5] px-3 py-2 text-sm font-bold text-[#3E1855]"
                  >
                    Início
                  </Link>
                  <Link
                    href="/cartao-de-acesso"
                    className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-[#F1E8F5] hover:text-[#3E1855]"
                  >
                    Conheça a Solução
                  </Link>
                  <a
                    href="#recursos"
                    className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-[#F1E8F5] hover:text-[#3E1855]"
                  >
                    Benefícios
                  </a>
                  <Link
                    href="/precos"
                    className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-[#F1E8F5] hover:text-[#3E1855]"
                  >
                    Planos
                  </Link>
                  <Link
                    href="/manual"
                    className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-[#F1E8F5] hover:text-[#3E1855]"
                  >
                    Manual
                  </Link>
                </div>
              </details>
            </div>
          </header>

          {/* Curva roxa sutil flutuante sem faixa branca opaca sobre o topo da Hero */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-full z-30 -mt-0.5 w-full overflow-hidden"
          >
            <svg
              viewBox="0 0 1440 16"
              preserveAspectRatio="none"
              className="block h-2.5 w-full"
            >
              <path
                d="M0,4 Q420,14 900,7 T1440,2"
                fill="none"
                stroke="#54236F"
                strokeOpacity="0.48"
                strokeWidth="2.2"
              />
            </svg>
          </div>
        </div>

        {/* HERO FULL-BLEED: FUNDO CONTÍNUO PONTA A PONTA (MESA + BOKEH + TABLET + AÇAÍ) COM TRANSIÇÃO SUAVE ATRÁS DOS TEXTOS */}
        <section
          className="relative isolate overflow-hidden"
          style={{
            background:
              "radial-gradient(ellipse 65% 80% at 18% 30%, #ffffff 0%, #faf5fc 55%, #f3ebf7 100%)",
          }}
        >
          {/* Camada de imagem full-bleed contínua no desktop: margem superior limpa acima de "Tecnologia que" */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 hidden lg:block"
          >
            <Image
              src="/images/mayamenu-acaiteria-hero-v2.webp"
              alt=""
              fill
              unoptimized
              preload
              sizes="(max-width: 1340px) 100vw, 1340px"
              className="object-cover object-[right_top]"
            />
            {/* Névoa luminosa ultra-suave apenas atrás dos textos (some antes das folhas e do tablet) */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse 46% 74% at 17% 42%, rgba(255,255,255,0.42) 0%, rgba(250,245,252,0.18) 58%, transparent 100%)",
              }}
            />
          </div>

          <div className="relative z-10 grid grid-cols-1 items-center gap-6 px-4 pt-7 pb-6 sm:px-8 sm:pt-9 lg:min-h-[410px] lg:grid-cols-[0.84fr_1.16fr] lg:px-10 lg:pt-6 lg:pb-10 xl:min-h-[432px] xl:px-12 xl:pt-7 xl:pb-11">
            {/* Esquerda: Lockup MAYaMenu (Rubik 800) + Açaiteria (Dancing Script 700 encorpada) + Swoosh verde */}
            <div className="min-w-0 space-y-2.5 sm:space-y-3">
              <div className="inline-block pr-4 sm:pr-8">
                <h1 className="leading-none">
                  <span className="block bg-gradient-to-b from-[#0b8a3f] to-[#05612b] bg-clip-text text-[46px] font-extrabold tracking-[-0.03em] text-transparent sm:text-[58px] lg:text-[54px] xl:text-[64px]">
                    MAYaMenu
                  </span>
                  <span
                    className={`${fonteScript.className} -mt-0.5 -mr-4 block origin-left -rotate-[3.5deg] -skew-x-[7deg] pl-[27%] text-[54px] font-bold leading-[0.98] tracking-[0.01em] text-[#52146b] sm:-mt-1 sm:-mr-6 sm:text-[70px] lg:-mt-1 lg:-mr-6 lg:text-[66px] xl:-mr-8 xl:text-[78px]`}
                    style={{
                      WebkitTextStroke: "1.8px #52146b",
                      paintOrder: "stroke fill",
                    }}
                  >
                    Açaiteria
                  </span>
                </h1>
                {/* Swoosh verde encorpado em gradiente (fiel ao modelo) */}
                <svg
                  viewBox="0 0 264 24"
                  className="mt-0.5 ml-[36%] h-4.5 w-48 sm:h-5 sm:w-56 xl:w-60"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="acaiHeroSwoosh" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#05662b" />
                      <stop offset="50%" stopColor="#2fae35" />
                      <stop offset="100%" stopColor="#7ed63c" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M3 19 C 72 2, 184 0, 257 12 C 263 13, 261 19, 254 18 C 180 10, 78 13, 6 21 Z"
                    fill="url(#acaiHeroSwoosh)"
                  />
                </svg>
              </div>

              <p className="max-w-[465px] text-xl font-bold leading-[1.2] text-[#56166d] sm:text-[22px] lg:text-[20px] xl:text-[23px]">
                O sistema completo para sua açaiteria encantar seus clientes e crescer mais!
              </p>

              <p className="max-w-[410px] text-base font-medium leading-snug text-slate-700 sm:text-[16.5px] lg:text-[15px] xl:text-[16.5px]">
                Cardápio digital, pedidos personalizados, controle fácil e muito mais.
              </p>

              <div className="pt-1.5">
                <Link
                  href="/cartao-de-acesso"
                  className="inline-flex min-h-11 items-center justify-center gap-2.5 rounded-full bg-[#087A3B] px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-950/20 transition hover:-translate-y-0.5 hover:bg-[#064B2D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A3B] focus-visible:ring-offset-2 sm:px-7 sm:text-[15px]"
                >
                  <Rocket className="h-4 w-4 shrink-0" />
                  <span>Conheça o MAYaMenu Açaiteria</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>
              </div>
            </div>

            {/* Mobile/Tablet: imagem 100% nítida ponta a ponta com fade suave apenas no topo */}
            <div className="relative -mx-4 mt-1 sm:-mx-8 lg:hidden">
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
                  alt="Tablet exibindo o cardápio MAYaMenu Açaiteria ao lado de um copo de açaí com banana, morango e granola"
                  fill
                  unoptimized
                  preload
                  sizes="100vw"
                  className="object-cover object-center"
                />
              </div>
            </div>
          </div>
        </section>

        {/* FAIXA HORIZONTAL FLUTUANTE COM OS 4 BENEFÍCIOS */}
        <div className="relative z-20 -mt-3 bg-gradient-to-b from-transparent via-white to-white px-4 pb-2 sm:-mt-3.5 sm:px-8 lg:px-10">
          <div className="mx-auto max-w-[1220px]">
            <div className="grid grid-cols-2 gap-y-3 rounded-2xl border border-[#54236F]/12 bg-white/98 px-4 py-4 shadow-[0_16px_38px_-14px_rgba(62,24,85,0.2)] backdrop-blur-md sm:grid-cols-4 sm:gap-y-0 sm:rounded-full sm:px-4 sm:py-4">
              {beneficios.map(({ icon: Icon, label }, idx) => (
                <div
                  key={label}
                  className={`flex items-center justify-center gap-2 border-slate-200 px-2 text-center text-xs font-bold text-[#3E1855] sm:gap-2.5 sm:px-3 sm:text-sm ${
                    idx < 3 ? "sm:border-r" : ""
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0 text-[#087A3B] sm:h-6 sm:w-6" />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* SEÇÃO DE RECURSOS: CHAMADA LATERAL + 4 CARDS COM ÍCONES FIÉIS AO MODELO */}
        <section
          id="recursos"
          className="bg-gradient-to-b from-white via-[#fcf9fe] to-[#f7f2fb] px-4 py-8 sm:px-8 sm:py-10 lg:px-12 lg:py-12"
        >
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[0.82fr_2.18fr] lg:gap-7">
            {/* Chamada lateral esquerda: Rubik ExtraBold Italic (fiel ao modelo, diferente da cursiva de Açaiteria) */}
            <div className="space-y-2 text-center lg:text-left">
              <h2 className="origin-left -rotate-[2deg] text-[24px] font-extrabold italic leading-[1.12] tracking-[-0.02em] text-[#52146b] sm:text-[28px]">
                Tudo o que sua açaiteria precisa, em um só lugar!
              </h2>
              <svg
                viewBox="0 0 220 20"
                className="mx-auto h-4 w-44 lg:mx-0"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="acaiSecSwoosh" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#05662b" />
                    <stop offset="55%" stopColor="#2fae35" />
                    <stop offset="100%" stopColor="#7ed63c" />
                  </linearGradient>
                </defs>
                <path
                  d="M3 16 C 64 2, 154 0, 215 10 C 220 11, 218 16, 212 15 C 150 9, 66 11, 6 17 Z"
                  fill="url(#acaiSecSwoosh)"
                />
              </svg>
            </div>

            {/* 4 Cards de funcionalidades com fotos nítidas e ícones vetoriais fiéis ao modelo */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {recursos.map(({ titulo, subtitulo, imagem, alt, icone }) => (
                <article
                  key={titulo}
                  className="overflow-hidden rounded-[22px] border border-[#54236F]/12 bg-white shadow-[0_14px_32px_-16px_rgba(62,24,85,0.22)] transition hover:-translate-y-0.5 hover:border-[#54236F]/30"
                >
                  <div className="relative aspect-[236/112] w-full overflow-hidden bg-[#F1E8F5]">
                    <Image
                      src={imagem}
                      alt={alt}
                      fill
                      unoptimized
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 240px"
                      className="object-cover"
                    />
                  </div>
                  <div className="relative z-10 -mt-2 flex items-center gap-3 rounded-t-[16px] bg-white px-3.5 py-3.5">
                    <IconeRecurso tipo={icone} />
                    <div className="min-w-0">
                      <h3 className="text-[13.5px] font-extrabold leading-tight text-[#3E1855] sm:text-[14px]">
                        {titulo}
                      </h3>
                      <p className="mt-0.5 text-[11.5px] font-medium leading-snug text-[#54236F]/85 sm:text-[12px]">
                        {subtitulo}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* RODAPÉ ROXO ONDULADO COM ASSINATURA by MAYaRAnas */}
        <footer className="relative overflow-hidden bg-gradient-to-r from-[#3E1855] via-[#54236F] to-[#4a1d63] text-white sm:rounded-b-[28px]">
          <div aria-hidden="true" className="pointer-events-none w-full overflow-hidden">
            <svg
              viewBox="0 0 1440 44"
              preserveAspectRatio="none"
              className="block h-6 w-full sm:h-8"
            >
              <path
                d="M0,0 L1440,0 L1440,18 C1180,46 820,4 480,26 C240,42 90,26 0,14 Z"
                fill="#f7f2fb"
              />
            </svg>
          </div>

          <div className="flex flex-col items-center justify-between gap-4 px-5 pt-2 pb-6 text-center sm:flex-row sm:px-8 sm:text-left lg:px-12">
            <div>
              <div className="inline-flex items-center gap-1.5 text-base font-extrabold tracking-tight text-white">
                <span className="font-normal text-purple-200">by</span>
                <span>MAYaRAnas</span>
                <Leaf className="h-4 w-4 text-[#52be4f]" aria-hidden="true" />
              </div>
              <p className="text-xs text-purple-200/90">Tecnologia que aproxima</p>
            </div>

            <div className="flex flex-col items-center text-center">
              <p
                className={`${fonteRodape.className} -rotate-[0.8deg] text-[19px] font-semibold italic tracking-[0.005em] text-white sm:text-[22px] lg:text-[24px]`}
              >
                MAYaMenu Açaiteria — Mais sabor para o seu negócio!
              </p>
              {/* Swoosh curvo verde sob "Mais sabor para o seu negócio!" (fiel ao modelo) */}
              <svg
                viewBox="0 0 220 18"
                className="-mt-0.5 ml-16 h-3.5 w-40 sm:ml-36 sm:w-48 lg:ml-44"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="acaiFooterSwoosh" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#8ce030" />
                    <stop offset="55%" stopColor="#4dbb34" />
                    <stop offset="100%" stopColor="#2c8f2b" stopOpacity="0.15" />
                  </linearGradient>
                </defs>
                <path
                  d="M4 15 C 62 2, 146 1, 214 10 C 148 7, 68 9, 8 17 Z"
                  fill="url(#acaiFooterSwoosh)"
                />
              </svg>
            </div>

            <Link
              href="/cartao-de-acesso"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/55 bg-white/10 px-5 text-xs font-bold text-white transition hover:bg-white/20 sm:text-sm"
            >
              <span>Saiba mais</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
