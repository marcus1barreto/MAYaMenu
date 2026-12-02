import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  Check,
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
    <main className="min-h-screen bg-[#eef2ef] px-0 py-0 text-slate-950 sm:px-4 sm:py-5 lg:px-6 lg:py-7">
      <div className="mx-auto min-h-screen max-w-[1280px] overflow-x-clip bg-white shadow-[0_24px_64px_-24px_rgba(15,23,42,0.18)] sm:min-h-0 sm:rounded-[28px] sm:border sm:border-slate-200/80">
        {/* HEADER */}
        <header className="relative z-20 flex h-[76px] items-center justify-between border-b border-slate-100 bg-white px-5 sm:rounded-t-[28px] sm:px-8 lg:px-10">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A35] focus-visible:ring-offset-2"
            aria-label="MAYaMenu - início"
          >
            <Image
              src="/mayamenu-marca.svg"
              alt=""
              width={44}
              height={44}
              preload
              className="h-11 w-11 shrink-0"
            />
            <span className="leading-tight">
              <strong className="block text-[22px] font-black tracking-tight text-[#087A35]">
                MAYaMenu
              </strong>
              <small className="block text-xs font-medium text-slate-600">
                Menu Digital Inteligente
              </small>
            </span>
          </Link>

          <nav
            aria-label="Navegação principal"
            className="hidden items-center gap-8 text-sm font-semibold text-slate-700 md:flex"
          >
            <a href="#inicio" className="transition-colors hover:text-[#087A35]">
              Início
            </a>
            <Link href="/cartao-de-acesso" className="transition-colors hover:text-[#087A35]">
              Como funciona
            </Link>
            <Link href="/precos" className="transition-colors hover:text-[#087A35]">
              Planos
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <a
              href="mailto:suporte@mayamenu.com.br"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 shadow-xs transition hover:border-emerald-300 hover:text-[#087A35] sm:text-sm"
            >
              <Headset className="h-4 w-4 text-[#087A35]" />
              <span>Suporte</span>
            </a>
            <details className="relative md:hidden">
              <summary
                aria-label="Abrir menu"
                className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-full text-slate-700 transition hover:bg-slate-100"
              >
                <Menu className="h-5 w-5" />
              </summary>
              <div className="absolute right-0 top-12 z-50 flex min-w-48 flex-col gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                <a
                  href="#inicio"
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-emerald-50 hover:text-[#087A35]"
                >
                  Início
                </a>
                <Link
                  href="/cartao-de-acesso"
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-emerald-50 hover:text-[#087A35]"
                >
                  Como funciona
                </Link>
                <Link
                  href="/precos"
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-emerald-50 hover:text-[#087A35]"
                >
                  Planos
                </Link>
              </div>
            </details>
          </div>
        </header>

        {/* HERO BANNER */}
        <section
          id="inicio"
          className="relative isolate overflow-hidden bg-[#2b160a]"
        >
          <Image
            src="/images/demo/coquetel.webp"
            alt=""
            fill
            preload
            sizes="(max-width: 1280px) 100vw, 1280px"
            className="scale-110 object-cover object-top blur-[3px] brightness-[0.62]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#1f1007]/92 via-[#2b160a]/72 to-[#1f1007]/38"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#3a200f]/80 via-[#3a200f]/25 to-transparent"
          />

          <div className="relative z-10 grid items-center gap-8 px-6 py-9 sm:px-10 sm:py-10 lg:grid-cols-[1.05fr_0.95fr] lg:px-12 lg:py-11">
            {/* Texto editorial com contraste limpo à esquerda */}
            <div className="max-w-[520px] text-white">
              <h1 className="text-4xl font-black leading-[1.04] tracking-tight text-white drop-shadow-sm sm:text-5xl lg:text-[56px]">
                Bem-vindo ao
                <br />
                MAYaMenu!
              </h1>
              <p className="mt-4 max-w-[470px] text-base font-medium leading-snug text-white/95 drop-shadow-xs sm:text-lg lg:text-[20px]">
                Transforme a experiência do seu restaurante com um menu digital
                moderno e interativo.
              </p>
            </div>

            {/* Palco visual à direita: Smartphone com prato real + Display QR de mesa */}
            <div
              aria-hidden="true"
              className="flex items-end justify-center gap-4 pt-2 sm:gap-6 lg:justify-end lg:pt-0"
            >
              {/* Smartphone com cardápio digital real */}
              <div className="relative w-[176px] -rotate-[5deg] rounded-[28px] border-[5px] border-neutral-900 bg-white p-2 shadow-[0_26px_54px_-12px_rgba(0,0,0,0.68)] ring-1 ring-white/20 sm:w-[198px]">
                <div className="mx-auto mb-1.5 h-1.5 w-10 rounded-full bg-neutral-800/85" />
                <div className="relative h-[88px] w-full overflow-hidden rounded-xl bg-slate-100 sm:h-[100px]">
                  <Image
                    src="/images/demo/pizza.webp"
                    alt=""
                    fill
                    sizes="200px"
                    className="object-cover"
                  />
                </div>
                <div className="px-1.5 pt-2.5 pb-1.5 text-left">
                  <p className="truncate text-xs font-extrabold text-slate-900 sm:text-sm">
                    Pizza Pepperoni
                  </p>
                  <p className="mt-0.5 text-xs font-bold tabular-nums text-slate-700">
                    R$ 59,90
                  </p>
                  <div className="mt-2 rounded-full bg-[#087A35] py-1.5 text-center text-xs font-bold text-white shadow-xs">
                    Ver detalhes
                  </div>
                </div>
                <div className="relative mt-1.5 h-10 w-full overflow-hidden rounded-lg bg-slate-100">
                  <Image
                    src="/images/demo/hamburger.webp"
                    alt=""
                    fill
                    sizes="200px"
                    className="object-cover object-center"
                  />
                </div>
              </div>

              {/* Display acrílico de mesa com QR Code ilustrativo */}
              <div className="relative mb-1 w-[134px] rotate-[3deg] rounded-2xl border border-white/90 bg-white/95 p-3.5 text-center shadow-[0_22px_44px_-10px_rgba(0,0,0,0.6)] sm:w-[152px] sm:p-4">
                <div className="mx-auto flex w-fit items-center justify-center rounded-xl bg-white p-1.5 ring-1 ring-slate-200/80">
                  <QRCodeSVG
                    value="https://mayamenu.com.br/cartao-de-acesso"
                    size={90}
                    level="M"
                    bgColor="#ffffff"
                    fgColor="#111827"
                    className="h-[82px] w-[82px] sm:h-[94px] sm:w-[94px]"
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-center gap-1">
                  <Image
                    src="/mayamenu-marca.svg"
                    alt=""
                    width={16}
                    height={16}
                    className="h-4 w-4"
                  />
                  <span className="text-xs font-black tracking-tight text-slate-900">
                    MAYaMenu
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-semibold text-slate-600">
                  Aponte a câmera
                </p>
                <div className="mx-auto mt-2 h-1 w-14 rounded-full bg-slate-200" />
              </div>
            </div>
          </div>
        </section>

        {/* DOIS CAMINHOS PRINCIPAIS (ZERO SOBREPOSIÇÃO DE TEXTO E ARTE) */}
        <section className="grid gap-5 bg-white px-5 py-6 sm:px-8 sm:py-7 lg:grid-cols-2 lg:px-10">
          {/* CARD 1: CONHECER / EXPERIMENTAR */}
          <article className="group grid overflow-hidden rounded-[22px] border border-slate-200/90 bg-white shadow-[0_10px_30px_-14px_rgba(15,23,42,0.12)] transition hover:border-emerald-300 sm:grid-cols-[1.18fr_0.82fr]">
            <div className="flex flex-col justify-between gap-5 p-6 sm:p-7">
              <div>
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#087A35] text-white shadow-md shadow-emerald-900/20">
                  <Store className="h-7 w-7" />
                </div>
                <h2 className="text-xl font-black leading-tight tracking-tight text-slate-950 sm:text-[22px]">
                  Quero conhecer o MAYaMenu
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                  Descubra todas as vantagens e solicite seu cartão de acesso.
                </p>
              </div>
              <div>
                <Link
                  href="/cartao-de-acesso"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#087A35] px-5 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#06652D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A35] focus-visible:ring-offset-2"
                >
                  <span>Experimentar MAYaMenu</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            {/* Palco visual isolado à direita */}
            <div
              aria-hidden="true"
              className="relative flex min-h-[190px] items-center justify-center overflow-hidden bg-[#f6efe6] p-5 sm:min-h-full"
            >
              <Image
                src="/images/demo/coquetel.webp"
                alt=""
                fill
                sizes="(max-width: 1024px) 100vw, 320px"
                className="object-cover object-bottom opacity-35 blur-[2px]"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-white via-white/35 to-transparent" />
              <div className="relative z-10 w-[136px] rotate-[5deg] rounded-2xl border border-slate-200/90 bg-white p-3.5 text-center shadow-[0_18px_36px_-10px_rgba(15,23,42,0.28)] transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-[2deg]">
                <div className="flex flex-col items-center">
                  <Image
                    src="/mayamenu-marca.svg"
                    alt=""
                    width={24}
                    height={24}
                    className="h-6 w-6"
                  />
                  <span className="mt-1 text-xs font-black tracking-tight text-[#087A35]">
                    MAYaMenu
                  </span>
                </div>
                <div className="mx-auto mt-2.5 flex w-fit items-center justify-center rounded-lg bg-white p-1 ring-1 ring-slate-200/80">
                  <QRCodeSVG
                    value="https://mayamenu.com.br/cartao-de-acesso"
                    size={78}
                    level="M"
                    bgColor="#ffffff"
                    fgColor="#111827"
                    className="h-[78px] w-[78px]"
                  />
                </div>
              </div>
            </div>
          </article>

          {/* CARD 2: JÁ TENHO ACESSO */}
          <article className="group grid overflow-hidden rounded-[22px] border border-slate-200/90 bg-white shadow-[0_10px_30px_-14px_rgba(15,23,42,0.12)] transition hover:border-blue-300 sm:grid-cols-[1.15fr_0.85fr]">
            <div className="flex flex-col justify-between gap-5 p-6 sm:p-7">
              <div>
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#0B57D0] text-white shadow-md shadow-blue-900/20">
                  <KeyRound className="h-7 w-7" />
                </div>
                <h2 className="text-xl font-black leading-tight tracking-tight text-slate-950 sm:text-[22px]">
                  Já tenho acesso ao MAYaMenu
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                  Acesse seu painel, consulte seus dados e muito mais.
                </p>
              </div>
              <div>
                <Link
                  href="/admin"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#0B57D0] px-5 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#0842A0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B57D0] focus-visible:ring-offset-2"
                >
                  <span>Acessar MAYaMenu</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            {/* Palco visual isolado à direita: Notebook + Smartphone */}
            <div
              aria-hidden="true"
              className="relative flex min-h-[190px] items-center justify-center overflow-hidden bg-gradient-to-br from-[#f4f6f9] via-[#eef1f5] to-[#e4ddd4] p-4 sm:min-h-full"
            >
              <div className="absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-white to-transparent" />
              <div className="relative z-10 flex items-end justify-center">
                {/* Notebook */}
                <div className="w-[158px] transition-transform duration-300 group-hover:-translate-y-0.5 sm:w-[172px]">
                  <div className="rounded-t-xl border-[4px] border-neutral-800 bg-white px-3 py-2.5 shadow-lg">
                    <div className="flex flex-col items-center">
                      <Image
                        src="/mayamenu-marca.svg"
                        alt=""
                        width={20}
                        height={20}
                        className="h-5 w-5"
                      />
                      <span className="mt-0.5 text-xs font-black text-[#087A35]">
                        MAYaMenu
                      </span>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      <div className="h-4 rounded border border-slate-200 bg-slate-50 px-1.5 py-1">
                        <div className="h-1.5 w-16 rounded-full bg-slate-300" />
                      </div>
                      <div className="h-4 rounded border border-slate-200 bg-slate-50 px-1.5 py-1">
                        <div className="h-1.5 w-12 rounded-full bg-slate-300" />
                      </div>
                      <div className="rounded-full bg-[#087A35] py-1 text-center text-xs font-bold leading-none text-white">
                        Entrar
                      </div>
                    </div>
                  </div>
                  <div className="mx-[-10px] h-2.5 rounded-b-lg bg-gradient-to-b from-slate-200 to-slate-400 shadow-md">
                    <div className="mx-auto h-1 w-8 rounded-b bg-slate-400/80" />
                  </div>
                </div>

                {/* Smartphone com QR + selo de verificação */}
                <div className="-ml-4 flex w-[58px] translate-y-1 flex-col items-center gap-1.5 rounded-xl border-[3px] border-neutral-900 bg-white p-1.5 shadow-xl transition-transform duration-300 group-hover:translate-y-0 sm:w-[64px]">
                  <div className="h-0.5 w-5 rounded-full bg-neutral-300" />
                  <QRCodeSVG
                    value="https://mayamenu.com.br/admin"
                    size={42}
                    level="L"
                    bgColor="#ffffff"
                    fgColor="#111827"
                    className="h-[40px] w-[40px] sm:h-[44px] sm:w-[44px]"
                  />
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#087A35] text-white shadow-xs">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                </div>
              </div>
            </div>
          </article>
        </section>

        {/* FAIXA DE CONFIANÇA */}
        <section className="px-5 pb-7 sm:px-8 sm:pb-8 lg:px-10">
          <div className="grid grid-cols-2 gap-y-4 rounded-[18px] border border-slate-200/70 bg-[#f4f5fa] px-3 py-4 sm:grid-cols-4 sm:py-5">
            {benefits.map(({ icon: Icon, label }, index) => (
              <div
                key={label}
                className={`flex items-center justify-center gap-2.5 border-slate-300/80 px-3 text-center text-xs font-semibold text-slate-800 sm:text-sm ${
                  index < 3 ? "sm:border-r" : ""
                }`}
              >
                <Icon className="h-5 w-5 shrink-0 text-[#087A35] sm:h-6 sm:w-6" />
                <span>{label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* RODAPÉ */}
        <footer className="border-t border-slate-100 bg-white px-5 py-5 text-center text-xs text-slate-600 sm:rounded-b-[28px] sm:px-8">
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
          <p className="mt-1 text-slate-500">
            Menu Digital Inteligente • MAYaRAnas Sistemas
          </p>
          <div className="mt-2 flex items-center justify-center gap-4 text-xs font-medium text-slate-500">
            <Link
              href="/termos-de-uso"
              className="transition-colors hover:text-[#087A35]"
            >
              Termos de Uso
            </Link>
            <span aria-hidden="true">•</span>
            <Link
              href="/politica-de-privacidade"
              className="transition-colors hover:text-[#087A35]"
            >
              Privacidade
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
