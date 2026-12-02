import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Headset, ShieldCheck, Zap, ChartNoAxesColumnIncreasing, Handshake, Store, KeyRound, Menu, QrCode } from "lucide-react";

export const metadata: Metadata = {
  title: "MAYaMenu | Menu Digital Inteligente",
  description: "Cardápio digital e gestão inteligente para restaurantes. Conheça o MAYaMenu e solicite seu cartão de acesso.",
};

const benefits = [
  { icon: ShieldCheck, label: "Seguro e confiável" },
  { icon: Zap, label: "Acesso rápido" },
  { icon: ChartNoAxesColumnIncreasing, label: "Gestão eficiente" },
  { icon: Handshake, label: "Suporte especializado" },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#f5f8f6] text-slate-900">
      <div className="border-b border-emerald-100 bg-[#f8fbf9] px-4 py-2 text-center text-[11px] font-medium text-slate-600">
        Plataforma em evolução contínua. Precisa de ajuda? <Link href="/manual" className="font-bold text-emerald-800 underline underline-offset-2">Abrir Central de Ajuda com IA</Link>
      </div>
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto flex h-[74px] max-w-[1440px] items-center justify-between px-4 sm:px-7 lg:px-10">
          <Link href="/" className="flex items-center gap-2.5" aria-label="MAYaMenu - início">
            <Image src="/mayamenu-marca.svg" alt="" width={46} height={46} priority className="h-11 w-11" />
            <span className="leading-tight"><strong className="block text-[22px] font-black tracking-tight text-emerald-900">MAYaMenu</strong><small className="block text-[10px] font-semibold tracking-wide text-slate-500">MENU DIGITAL INTELIGENTE</small></span>
          </Link>
          <nav className="hidden items-center gap-9 text-[13px] font-bold text-slate-700 md:flex">
            <a href="#inicio" className="transition hover:text-emerald-700">Início</a>
            <Link href="/cartao-de-acesso" className="transition hover:text-emerald-700">Como funciona</Link>
            <Link href="/precos" className="transition hover:text-emerald-700">Planos</Link>
          </nav>
          <div className="flex items-center gap-2">
            <a href="mailto:suporte@mayamenu.com.br" className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition hover:border-emerald-300 hover:text-emerald-800"><Headset className="h-4 w-4 text-emerald-800" /><span>Suporte</span></a>
            <details className="relative md:hidden"><summary aria-label="Abrir menu" className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full text-slate-700 hover:bg-slate-100"><Menu className="h-5 w-5"/></summary><div className="absolute right-0 top-12 z-50 flex min-w-48 flex-col gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"><a href="#inicio" className="rounded-xl px-3 py-2.5 text-sm font-bold text-slate-700 hover:bg-emerald-50">Início</a><Link href="/cartao-de-acesso" className="rounded-xl px-3 py-2.5 text-sm font-bold text-slate-700 hover:bg-emerald-50">Como funciona</Link><Link href="/precos" className="rounded-xl px-3 py-2.5 text-sm font-bold text-slate-700 hover:bg-emerald-50">Planos</Link></div></details>
          </div>
        </div>
      </header>

      <section id="inicio" className="relative isolate min-h-[500px] overflow-hidden bg-[#102c20] sm:min-h-[570px] lg:min-h-[610px]">
        <Image src="/salao-ao-vivo.webp" alt="Ambiente de restaurante preparado para receber clientes" fill priority sizes="100vw" className="absolute inset-0 -z-20 object-cover object-center" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#092719]/95 via-[#0b2c1d]/80 to-[#092719]/15" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#071d14]/45 via-transparent to-transparent" />
        <div className="mx-auto grid min-h-[500px] max-w-[1440px] items-center gap-8 px-5 py-14 sm:min-h-[570px] sm:px-8 lg:min-h-[610px] lg:grid-cols-[1.05fr_.95fr] lg:px-12">
          <div className="relative z-10 max-w-2xl text-white">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[.16em] text-emerald-50 backdrop-blur"><span className="h-2 w-2 rounded-full bg-emerald-300"/> Tecnologia simples para o seu negócio</span>
            <h1 className="mt-6 text-5xl font-black leading-[.98] tracking-[-.045em] sm:text-6xl lg:text-[4.6rem]">Bem-vindo ao<br/><span className="text-emerald-200">MAYaMenu!</span></h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/90 sm:text-xl">Transforme a experiência do seu restaurante com um menu digital moderno e interativo.</p>
            <p className="mt-4 text-sm font-semibold text-emerald-100">Mais praticidade para o cliente. Mais organização para sua equipe.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/cartao-de-acesso" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-6 text-sm font-extrabold text-white shadow-xl shadow-black/20 transition hover:-translate-y-0.5 hover:bg-emerald-500">Conhecer o MAYaMenu <ArrowRight className="h-4 w-4"/></Link>
              <Link href="/precos" className="inline-flex min-h-12 items-center rounded-full border border-white/40 bg-white/10 px-6 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20">Ver planos</Link>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[530px] lg:mt-8">
            <div className="absolute -inset-5 rounded-[3rem] bg-emerald-300/20 blur-3xl"/>
            <div className="relative mx-auto flex max-w-[460px] items-center justify-center">
              <div className="relative z-10 w-[67%] rotate-[4deg] overflow-hidden rounded-[2.2rem] border-[7px] border-[#18221d] bg-white shadow-2xl shadow-black/50">
                <Image src="/cardapio-cliente.webp" alt="Exemplo de cardápio digital MAYaMenu em um celular" width={707} height={1343} className="h-auto w-full object-cover"/>
              </div>
              <div className="absolute -right-1 top-[16%] z-20 w-[42%] -rotate-[5deg] rounded-2xl border border-white/80 bg-white p-3 shadow-2xl sm:-right-2">
                <div className="flex items-center gap-2"><Image src="/mayamenu-marca.svg" alt="" width={24} height={24}/><span className="text-[10px] font-black text-emerald-900">MAYaMenu</span></div>
                <div className="mt-2 flex aspect-square items-center justify-center rounded-lg border border-slate-200 bg-slate-50"><QrCode className="h-3/4 w-3/4 text-slate-900"/></div>
                <p className="mt-1 text-center text-[9px] font-bold text-slate-700">Prévia ilustrativa</p>
              </div>
              <div className="absolute -bottom-2 -left-2 z-20 rounded-2xl border border-emerald-100 bg-white px-4 py-3 shadow-xl sm:-left-8"><span className="block text-[10px] font-semibold text-slate-500">Uma experiência</span><strong className="text-sm text-emerald-900">simples e inteligente</strong></div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1440px] gap-5 px-4 py-8 sm:px-7 sm:py-10 lg:grid-cols-2 lg:px-10">
        <article className="group relative isolate flex min-h-[280px] flex-col justify-end overflow-hidden rounded-[1.8rem] border border-emerald-200 bg-[#eaf8ef] p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-xl sm:min-h-[310px] sm:p-8">
          <Image src="/salao-ao-vivo.webp" alt="" fill sizes="(max-width: 1024px) 100vw, 50vw" className="absolute inset-0 -z-20 object-cover opacity-25 transition duration-700 group-hover:scale-105"/>
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#f0fff5]/95 via-[#e8faef]/90 to-[#d8f5e4]/75"/>
          <div className="mb-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-lg shadow-emerald-900/20"><Store className="h-7 w-7"/></div>
          <div className="max-w-lg"><span className="text-[10px] font-black uppercase tracking-[.18em] text-emerald-800">Para novos estabelecimentos</span><h2 className="mt-2 text-2xl font-black tracking-tight text-emerald-950 sm:text-3xl">Quero conhecer o MAYaMenu</h2><p className="mt-2 max-w-md text-sm leading-relaxed text-slate-700">Descubra todas as vantagens, entenda como funciona e solicite seu cartão de acesso.</p></div>
          <Link href="/cartao-de-acesso" className="mt-6 inline-flex min-h-12 w-fit items-center gap-2 rounded-full bg-emerald-700 px-6 text-sm font-extrabold text-white shadow-lg transition hover:bg-emerald-800">Experimentar MAYaMenu <ArrowRight className="h-4 w-4"/></Link>
        </article>
        <article className="group relative isolate flex min-h-[280px] flex-col justify-end overflow-hidden rounded-[1.8rem] border border-blue-200 bg-[#eaf2fc] p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-xl sm:min-h-[310px] sm:p-8">
          <Image src="/cardapio-cliente.webp" alt="" fill sizes="(max-width: 1024px) 100vw, 50vw" className="absolute inset-0 -z-20 object-cover opacity-20 transition duration-700 group-hover:scale-105"/>
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#f1f7ff]/96 via-[#eaf3ff]/92 to-[#dceaff]/82"/>
          <div className="mb-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-700 text-white shadow-lg shadow-blue-900/20"><KeyRound className="h-7 w-7"/></div>
          <div className="max-w-lg"><span className="text-[10px] font-black uppercase tracking-[.18em] text-blue-800">Para quem já possui acesso</span><h2 className="mt-2 text-2xl font-black tracking-tight text-blue-950 sm:text-3xl">Já tenho acesso ao MAYaMenu</h2><p className="mt-2 max-w-md text-sm leading-relaxed text-slate-700">Acesse seu painel para administrar o estabelecimento, consultar pedidos e acompanhar sua operação.</p></div>
          <Link href="/admin" className="mt-6 inline-flex min-h-12 w-fit items-center gap-2 rounded-full bg-blue-700 px-6 text-sm font-extrabold text-white shadow-lg transition hover:bg-blue-800">Acessar MAYaMenu <ArrowRight className="h-4 w-4"/></Link>
        </article>
      </section>

      <section className="mx-auto max-w-[1440px] px-4 pb-12 sm:px-7 lg:px-10">
        <div className="grid grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-5 shadow-sm md:grid-cols-4 md:px-8">
          {benefits.map(({icon: Icon,label},index) => <div key={label} className={`flex items-center justify-center gap-2.5 px-2 text-xs font-bold text-slate-700 sm:text-sm ${index < 3 ? "md:border-r md:border-slate-200" : ""}`}><Icon className="h-5 w-5 shrink-0 text-emerald-700"/><span>{label}</span></div>)}
        </div>
      </section>
      <footer className="border-t border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-500">
        <div className="mb-2 flex items-center justify-center gap-2"><Image src="/mayamenu-marca.svg" alt="" width={26} height={26}/><strong className="text-sm text-emerald-900">MAYaMenu</strong></div>
        <p>Menu Digital Inteligente • MAYaRAnas Sistemas</p>
        <div className="mt-3 flex flex-wrap justify-center gap-5 font-semibold"><Link href="/cartao-de-acesso" className="hover:text-emerald-800">Como funciona</Link><Link href="/precos" className="hover:text-emerald-800">Planos</Link><Link href="/manual" className="hover:text-emerald-800">Manual & FAQ</Link><a href="mailto:suporte@mayamenu.com.br" className="hover:text-emerald-800">Suporte</a></div>
      </footer>
    </main>
  );
}
