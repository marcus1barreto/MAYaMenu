import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Headset, ShieldCheck, Zap, ChartNoAxesColumnIncreasing, Handshake, Store, KeyRound } from "lucide-react";

export const metadata: Metadata = {
  title: "MAYaMenu | Menu Digital Inteligente",
  description: "Conheça o MAYaMenu e solicite seu cartão de acesso. Cardápio digital e gestão simples para restaurantes.",
};

const benefits = [
  { icon: ShieldCheck, label: "Seguro e confiável" },
  { icon: Zap, label: "Acesso rápido" },
  { icon: ChartNoAxesColumnIncreasing, label: "Gestão eficiente" },
  { icon: Handshake, label: "Suporte especializado" },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-[#f7faf7] text-slate-900">
      <header className="sticky top-0 z-40 border-b border-emerald-950/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="MAYaMenu - início">
            <Image src="/mayamenu-marca.svg" alt="" width={48} height={48} priority className="h-11 w-11" />
            <span className="leading-tight"><strong className="block text-[22px] font-black tracking-tight text-emerald-900">MAYaMenu</strong><small className="block text-[11px] font-medium text-slate-600">Menu Digital Inteligente</small></span>
          </Link>
          <nav className="hidden items-center gap-8 text-sm font-semibold text-slate-700 md:flex">
            <a href="#inicio" className="hover:text-emerald-700">Início</a>
            <Link href="/cartao-de-acesso" className="hover:text-emerald-700">Como funciona</Link>
            <Link href="/precos" className="hover:text-emerald-700">Planos</Link>
          </nav>
          <a href="mailto:suporte@mayamenu.com.br" className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-sm hover:border-emerald-300">
            <Headset className="h-4 w-4 text-emerald-800" /><span className="hidden sm:inline">Suporte</span>
          </a>
        </div>
      </header>

      <section id="inicio" className="relative isolate overflow-hidden bg-emerald-950">
        <div className="absolute inset-0 -z-20">
          <Image src="/salao-ao-vivo.webp" alt="" fill priority sizes="100vw" className="object-cover opacity-10" />
        </div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-white via-white/98 to-white/90" />
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-8 sm:px-6 sm:py-10 lg:grid-cols-[1.02fr_.98fr] lg:py-12">
          <div className="max-w-2xl">
            <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white/90 px-3.5 py-1.5 text-xs font-bold text-emerald-800 shadow-sm"><span className="h-2 w-2 rounded-full bg-emerald-600" /> Tecnologia simples para o seu negócio</span>
            <h1 className="text-4xl font-black leading-[1.05] tracking-tight text-emerald-950 sm:text-6xl">Bem-vindo ao<br/>MAYaMenu!</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-700 sm:text-xl">Transforme a experiência do seu restaurante com um menu digital moderno e interativo.</p>
            <p className="mt-3 text-sm font-semibold tracking-wide text-emerald-800">Mais praticidade para o cliente. Mais organização para sua equipe.</p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href="/cartao-de-acesso" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-emerald-700 px-6 text-sm font-bold text-white shadow-lg shadow-emerald-900/15 transition hover:-translate-y-0.5 hover:bg-emerald-800">
                Experimentar MAYaMenu <ArrowRight className="h-4 w-4"/>
              </Link>
              <Link href="/admin" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-emerald-800/20 bg-white px-6 text-sm font-bold text-emerald-950 shadow-sm transition hover:border-emerald-700 hover:bg-emerald-50">
                Acessar MAYaMenu <KeyRound className="h-4 w-4"/>
              </Link>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[570px]">
            <div className="overflow-hidden rounded-[2rem] border border-white/70 bg-white p-2 shadow-2xl shadow-emerald-950/20">
              <Image src="/cardapio-cliente.webp" alt="Exemplo do cardápio digital MAYaMenu em um celular" width={707} height={1343} className="mx-auto max-h-[380px] w-auto rounded-[1.5rem] object-contain" priority />
            </div>
            <div className="absolute -bottom-5 -left-4 rounded-2xl border border-emerald-100 bg-white px-4 py-3 shadow-xl sm:-left-8"><span className="block text-xs font-semibold text-slate-500">Uma experiência</span><strong className="text-lg text-emerald-900">simples e inteligente</strong></div>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-5 px-4 py-10 sm:px-6 md:grid-cols-2 md:py-14">
        <article className="relative flex min-h-[270px] flex-col justify-between overflow-hidden rounded-[1.75rem] border border-emerald-200 bg-gradient-to-br from-white via-emerald-50 to-emerald-100 p-6 shadow-sm sm:p-8">
          <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-200/40 blur-2xl" />
          <div className="relative">
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700 text-white shadow-lg"><Store className="h-7 w-7"/></div>
            <h2 className="text-2xl font-black text-emerald-950">Quero conhecer o MAYaMenu</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-700">Descubra as vantagens, entenda como funciona e solicite seu cartão de acesso.</p>
          </div>
          <Link href="/cartao-de-acesso" className="relative mt-6 inline-flex min-h-12 w-fit items-center justify-center gap-2 rounded-full bg-emerald-700 px-6 text-sm font-bold text-white shadow-lg shadow-emerald-900/15 transition hover:-translate-y-0.5 hover:bg-emerald-800">Experimentar MAYaMenu <ArrowRight className="h-4 w-4"/></Link>
        </article>
        <article className="relative flex min-h-[270px] flex-col justify-between overflow-hidden rounded-[1.75rem] border border-emerald-200 bg-gradient-to-br from-white via-emerald-50 to-emerald-100 p-6 shadow-sm sm:p-8">
          <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-200/40 blur-2xl" />
          <div className="relative">
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700 text-white shadow-lg"><KeyRound className="h-7 w-7"/></div>
            <h2 className="text-2xl font-black text-slate-900">Já tenho acesso ao MAYaMenu</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-700">Entre no seu painel para administrar o estabelecimento, consultar pedidos e acompanhar sua operação.</p>
          </div>
          <Link href="/admin" className="relative mt-6 inline-flex min-h-12 w-fit items-center justify-center gap-2 rounded-full bg-emerald-700 px-6 text-sm font-bold text-white shadow-lg shadow-emerald-900/15 transition hover:-translate-y-0.5 hover:bg-emerald-800">Acessar MAYaMenu <ArrowRight className="h-4 w-4"/></Link>
        </article>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-emerald-100 bg-white px-4 py-5 shadow-sm md:grid-cols-4 md:px-7">
          {benefits.map(({icon: Icon,label}) => <div key={label} className="flex items-center justify-center gap-2.5 border-slate-200 px-2 text-sm font-semibold text-slate-700 md:border-r md:last:border-0"><Icon className="h-6 w-6 shrink-0 text-emerald-700"/><span>{label}</span></div>)}
        </div>
      </section>

      <footer className="border-t border-emerald-100 bg-white px-4 py-7 text-center text-xs text-slate-500">
        <div className="mb-2 flex items-center justify-center gap-2"><Image src="/mayamenu-marca.svg" alt="" width={24} height={24}/><strong className="text-sm text-emerald-900">MAYaMenu</strong></div>
        <p>Menu Digital Inteligente • MAYaRAnas Sistemas</p>
        <div className="mt-3 flex flex-wrap justify-center gap-5 font-semibold"><Link href="/cartao-de-acesso" className="hover:text-emerald-800">Como funciona</Link><Link href="/precos" className="hover:text-emerald-800">Planos</Link><Link href="/manual" className="hover:text-emerald-800">Manual & FAQ</Link><a href="mailto:suporte@mayamenu.com.br" className="hover:text-emerald-800">Suporte</a></div>
      </footer>
    </main>
  );
}
