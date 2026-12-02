import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Headset, ShieldCheck, Zap, ChartNoAxesColumnIncreasing, Handshake, Store, KeyRound, Menu, QrCode, Smartphone } from "lucide-react";

export const metadata: Metadata = {
  title: "MAYaMenu | Menu Digital Inteligente",
  description: "Cardápio digital e gestão simples para restaurantes. Conheça o MAYaMenu ou acesse seu painel.",
};

const benefits = [
  { icon: ShieldCheck, label: "Seguro e confiável" },
  { icon: Zap, label: "Acesso rápido" },
  { icon: ChartNoAxesColumnIncreasing, label: "Gestão eficiente" },
  { icon: Handshake, label: "Suporte especializado" },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-[#f5f7f8] text-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2" aria-label="MAYaMenu - início">
            <Image src="/mayamenu-marca.svg" alt="" width={42} height={42} priority className="h-10 w-10" />
            <span className="leading-tight"><strong className="block text-[21px] font-black tracking-tight text-emerald-900">MAYaMenu</strong><small className="block text-[10px] font-medium text-slate-600">Menu Digital Inteligente</small></span>
          </Link>
          <nav className="hidden items-center gap-9 text-[13px] font-semibold text-slate-700 md:flex">
            <a href="#inicio" className="transition hover:text-emerald-700">Início</a>
            <Link href="/cartao-de-acesso" className="transition hover:text-emerald-700">Como funciona</Link>
            <Link href="/precos" className="transition hover:text-emerald-700">Planos</Link>
          </nav>
          <div className="flex items-center gap-2">
            <a href="mailto:suporte@mayamenu.com.br" className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 shadow-sm transition hover:border-emerald-300">
              <Headset className="h-4 w-4 text-emerald-700" /> Suporte
            </a>
            <details className="relative md:hidden">
              <summary aria-label="Abrir menu" className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full border border-slate-200 text-slate-700"><Menu className="h-5 w-5" /></summary>
              <div className="absolute right-0 top-11 z-50 grid min-w-48 gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                <a href="#inicio" className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50">Início</a>
                <Link href="/cartao-de-acesso" className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50">Como funciona</Link>
                <Link href="/precos" className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-50">Planos</Link>
              </div>
            </details>
          </div>
        </div>
      </header>

      <section id="inicio" className="relative isolate min-h-[330px] overflow-hidden bg-slate-950 sm:min-h-[370px] lg:min-h-[410px]">
        <Image src="/salao-ao-vivo.webp" alt="" fill priority sizes="100vw" className="absolute inset-0 -z-20 object-cover object-center" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/55 to-black/20" />
        <div className="mx-auto grid min-h-[330px] max-w-[1440px] items-center gap-7 px-5 py-10 sm:min-h-[370px] sm:px-8 lg:min-h-[410px] lg:grid-cols-[1.05fr_.95fr] lg:px-12">
          <div className="max-w-[620px] text-white">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-sm"><span className="h-2 w-2 rounded-full bg-emerald-400" /> Tecnologia simples para o seu negócio</span>
            <h1 className="mt-4 text-4xl font-black leading-[1.02] tracking-tight drop-shadow sm:text-5xl lg:text-[58px]">Bem-vindo ao<br />MAYaMenu!</h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-white/95 sm:text-lg">Transforme a experiência do seu restaurante com um menu digital moderno e interativo.</p>
            <p className="mt-2 text-xs font-semibold text-emerald-100 sm:text-sm">Mais praticidade para o cliente. Mais organização para sua equipe.</p>
          </div>
          <div className="relative mx-auto hidden w-full max-w-[470px] items-center justify-center lg:flex">
            <div className="relative flex items-center gap-4 rounded-[2rem] border border-white/30 bg-white/95 p-3 shadow-2xl shadow-black/40">
              <div className="relative h-[245px] w-[132px] overflow-hidden rounded-[1.4rem] border-[5px] border-slate-900 bg-white shadow-xl">
                <Image src="/cardapio-cliente.webp" alt="Exemplo do cardápio digital MAYaMenu no celular" fill sizes="132px" className="object-cover object-top" />
              </div>
              <div className="w-[132px] rounded-xl border border-slate-200 bg-white p-3 text-center shadow-sm">
                <Image src="/mayamenu-marca.svg" alt="" width={34} height={34} className="mx-auto" />
                <strong className="mt-1 block text-[11px] text-emerald-900">MAYaMenu</strong>
                <div className="mx-auto my-3 flex h-[82px] w-[82px] items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50"><QrCode className="h-14 w-14 text-slate-700" /></div>
                <span className="block text-[9px] font-bold text-slate-600">APONTE A CÂMERA</span>
                <span className="mt-1 block text-[8px] text-slate-400">Imagem demonstrativa</span>
              </div>
            </div>
            <div className="absolute -bottom-4 left-5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-emerald-900 shadow-xl"><Smartphone className="mr-1 inline h-4 w-4" /> Cardápio no celular, sem complicação</div>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1440px] gap-4 px-4 py-6 sm:px-6 sm:py-7 lg:grid-cols-2 lg:gap-5 lg:px-8">
        <article className="group relative isolate flex min-h-[205px] overflow-hidden rounded-[1.35rem] border border-emerald-200 bg-emerald-950 shadow-md sm:min-h-[225px]">
          <Image src="/cardapio-cliente.webp" alt="" fill sizes="(min-width: 1024px) 50vw, 100vw" className="absolute inset-0 -z-20 object-cover object-center transition duration-500 group-hover:scale-[1.03]" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-white/95 via-white/90 to-white/45" />
          <div className="flex w-full flex-col items-start justify-between p-5 sm:p-7">
            <div>
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-700 text-white shadow-lg ring-4 ring-white/70"><Store className="h-6 w-6" /></div>
              <h2 className="text-xl font-black tracking-tight text-slate-950 sm:text-2xl">Quero conhecer o MAYaMenu</h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-700 sm:text-sm">Descubra todas as vantagens, entenda como funciona e solicite seu cartão de acesso.</p>
            </div>
            <Link href="/cartao-de-acesso" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-emerald-700 px-5 text-xs font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-emerald-800">Experimentar MAYaMenu <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </article>

        <article className="group relative isolate flex min-h-[205px] overflow-hidden rounded-[1.35rem] border border-blue-200 bg-blue-950 shadow-md sm:min-h-[225px]">
          <Image src="/salao-ao-vivo.webp" alt="" fill sizes="(min-width: 1024px) 50vw, 100vw" className="absolute inset-0 -z-20 object-cover object-center transition duration-500 group-hover:scale-[1.03]" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-white/95 via-white/90 to-white/40" />
          <div className="flex w-full flex-col items-start justify-between p-5 sm:p-7">
            <div>
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-blue-700 text-white shadow-lg ring-4 ring-white/70"><KeyRound className="h-6 w-6" /></div>
              <h2 className="text-xl font-black tracking-tight text-slate-950 sm:text-2xl">Já tenho acesso ao MAYaMenu</h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-700 sm:text-sm">Acesse seu painel, consulte seus dados e acompanhe a operação do estabelecimento.</p>
            </div>
            <Link href="/admin" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-blue-700 px-5 text-xs font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-blue-800">Acessar MAYaMenu <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </article>
      </section>

      <section className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-4 shadow-sm sm:grid-cols-4 sm:px-5">
          {benefits.map(({ icon: Icon, label }, index) => <div key={label} className={`flex items-center justify-center gap-2 px-1 text-center text-[11px] font-semibold text-slate-700 sm:text-xs ${index < 3 ? "sm:border-r sm:border-slate-200" : ""}`}><Icon className="h-5 w-5 shrink-0 text-emerald-700 sm:h-6 sm:w-6" /><span>{label}</span></div>)}
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white px-4 py-5 text-center text-[11px] text-slate-500">
        <div className="mb-1 flex items-center justify-center gap-2"><Image src="/mayamenu-marca.svg" alt="" width={22} height={22} /><strong className="text-sm text-emerald-900">MAYaMenu</strong></div>
        <p>Menu Digital Inteligente • MAYaRAnas Sistemas</p>
        <div className="mt-2 flex flex-wrap justify-center gap-4 font-semibold"><Link href="/cartao-de-acesso" className="hover:text-emerald-800">Como funciona</Link><Link href="/precos" className="hover:text-emerald-800">Planos</Link><Link href="/manual" className="hover:text-emerald-800">Manual & FAQ</Link><a href="mailto:suporte@mayamenu.com.br" className="hover:text-emerald-800">Suporte</a></div>
      </footer>
    </main>
  );
}
