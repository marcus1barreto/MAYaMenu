import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Headset, ShieldCheck, Zap, ChartNoAxesColumnIncreasing, Handshake, Store, KeyRound, Menu } from "lucide-react";

export const metadata: Metadata = {
  title: "MAYaMenu | Menu Digital Inteligente",
  description: "Conheça o MAYaMenu, solicite seu cartão de acesso ou entre no seu painel.",
};

const benefits = [
  { icon: ShieldCheck, label: "Seguro e confiável" },
  { icon: Zap, label: "Acesso rápido" },
  { icon: ChartNoAxesColumnIncreasing, label: "Gestão eficiente" },
  { icon: Handshake, label: "Suporte especializado" },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-[#071b11] px-0 py-0 text-slate-950 sm:px-4 sm:py-5 lg:px-6">
      <div className="mx-auto min-h-screen max-w-[1440px] overflow-hidden bg-white shadow-2xl sm:min-h-0 sm:rounded-[28px]">
        <header className="relative z-20 flex h-[76px] items-center justify-between border-b border-slate-100 bg-white px-5 sm:px-8 lg:px-12">
          <Link href="/" className="flex items-center gap-2.5" aria-label="MAYaMenu - início">
            <Image src="/mayamenu-marca.svg" alt="" width={48} height={48} priority className="h-11 w-11" />
            <span className="leading-tight"><strong className="block text-[22px] font-black tracking-tight text-emerald-900">MAYaMenu</strong><small className="block text-[11px] font-medium text-slate-600">Menu Digital Inteligente</small></span>
          </Link>
          <nav className="hidden items-center gap-8 text-sm font-semibold text-slate-700 md:flex">
            <a href="#inicio" className="hover:text-emerald-700">Início</a>
            <Link href="/cartao-de-acesso" className="hover:text-emerald-700">Como funciona</Link>
            <Link href="/precos" className="hover:text-emerald-700">Planos</Link>
          </nav>
          <div className="flex items-center gap-3">
            <a href="mailto:suporte@mayamenu.com.br" className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-sm transition hover:border-emerald-300 sm:text-sm">
              <Headset className="h-4 w-4 text-emerald-800" /><span>Suporte</span>
            </a>
            <details className="relative md:hidden">
              <summary aria-label="Abrir menu" className="list-none cursor-pointer rounded-full p-2 text-slate-700"><Menu className="h-5 w-5"/></summary>
              <div className="absolute right-0 top-12 z-50 flex min-w-48 flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                <a href="#inicio" className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-emerald-50">Início</a>
                <Link href="/cartao-de-acesso" className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-emerald-50">Como funciona</Link>
                <Link href="/precos" className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-emerald-50">Planos</Link>
              </div>
            </details>
          </div>
        </header>

        <section id="inicio" className="relative isolate min-h-[300px] overflow-hidden bg-[#42220f] sm:min-h-[340px] lg:min-h-[370px]">
          <Image src="/salao-ao-vivo.webp" alt="Ambiente acolhedor de restaurante" fill priority sizes="100vw" className="object-cover object-center" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/40 to-black/5"/>
          <div className="relative z-10 flex min-h-[300px] items-center px-7 py-9 sm:min-h-[340px] sm:px-12 lg:min-h-[370px] lg:px-16">
            <div className="max-w-[570px] text-white">
              <h1 className="text-4xl font-black leading-[1.02] tracking-tight drop-shadow-md sm:text-5xl lg:text-[58px]">Bem-vindo ao<br/>MAYaMenu!</h1>
              <p className="mt-5 max-w-[540px] text-base font-medium leading-snug text-white/95 drop-shadow sm:text-xl">Transforme a experiência do seu restaurante com um menu digital moderno e interativo.</p>
              <div className="mt-5 flex items-center gap-2 text-sm font-semibold text-white/90"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/> Mais praticidade para o cliente. Mais organização para sua equipe.</div>
            </div>
            <div className="absolute bottom-3 right-[5%] hidden h-[88%] w-[42%] items-end justify-center gap-5 sm:flex">
              <div className="relative h-[92%] w-[145px] rotate-[7deg] overflow-hidden rounded-[25px] border-[5px] border-slate-950 bg-slate-950 shadow-2xl">
                <div className="absolute inset-[3px] overflow-hidden rounded-[19px] bg-white"><Image src="/cardapio-cliente.webp" alt="Prévia do cardápio MAYaMenu no celular" fill sizes="145px" className="object-cover object-top"/></div>
              </div>
              <div className="mb-8 flex h-[180px] w-[145px] rotate-[5deg] flex-col items-center justify-center rounded-md border border-slate-200 bg-white p-3 text-center shadow-2xl">
                <div className="mb-2 h-20 w-20 border-[5px] border-slate-950 bg-[repeating-conic-gradient(#111_0_25%,white_0_50%)] [background-size:12px_12px]"/>
                <strong className="text-sm text-emerald-900">MAYaMenu</strong><span className="text-[10px] text-slate-600">Aponte a câmera</span>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 bg-white px-4 py-5 sm:grid-cols-2 sm:gap-5 sm:px-7 sm:py-7 lg:px-8">
          <article className="relative flex min-h-[255px] flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200 bg-slate-50 p-6 shadow-sm sm:min-h-[280px] sm:p-7">
            <Image src="/salao-ao-vivo.webp" alt="" fill sizes="(max-width: 640px) 100vw, 50vw" className="object-cover opacity-20"/>
            <div className="absolute inset-0 bg-gradient-to-r from-white via-white/95 to-white/35"/>
            <div className="relative z-10 max-w-[72%]">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg"><Store className="h-7 w-7"/></div>
              <h2 className="text-xl font-black leading-tight text-slate-950 sm:text-2xl">Quero conhecer o MAYaMenu</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-800 sm:text-base">Descubra todas as vantagens e solicite seu cartão de acesso.</p>
            </div>
            <div className="relative z-10 mt-5">
              <Link href="/cartao-de-acesso" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 text-sm font-bold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-emerald-800">Experimentar MAYaMenu <ArrowRight className="h-4 w-4"/></Link>
            </div>
            <div className="absolute bottom-3 right-3 hidden h-[88%] w-[34%] rotate-[7deg] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white/95 p-3 shadow-xl sm:flex">
              <Image src="/mayamenu-marca.svg" alt="" width={42} height={42}/>
              <div className="my-2 h-20 w-20 border-[5px] border-slate-950 bg-[repeating-conic-gradient(#111_0_25%,white_0_50%)] [background-size:12px_12px]"/>
              <span className="text-xs font-black text-emerald-900">MAYaMenu</span>
            </div>
          </article>

          <article className="relative flex min-h-[255px] flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200 bg-slate-50 p-6 shadow-sm sm:min-h-[280px] sm:p-7">
            <Image src="/salao-ao-vivo.webp" alt="" fill sizes="(max-width: 640px) 100vw, 50vw" className="object-cover opacity-15"/>
            <div className="absolute inset-0 bg-gradient-to-r from-white via-white/95 to-white/25"/>
            <div className="relative z-10 max-w-[72%]">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg"><KeyRound className="h-7 w-7"/></div>
              <h2 className="text-xl font-black leading-tight text-slate-950 sm:text-2xl">Já tenho acesso ao MAYaMenu</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-800 sm:text-base">Acesse seu painel, consulte seus dados e muito mais.</p>
            </div>
            <div className="relative z-10 mt-5">
              <Link href="/admin" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-blue-700 px-5 text-sm font-bold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-blue-800">Acessar MAYaMenu <ArrowRight className="h-4 w-4"/></Link>
            </div>
            <div className="absolute bottom-5 right-3 hidden w-[38%] sm:block">
              <div className="rounded-t-lg border-[5px] border-slate-900 bg-white p-2 shadow-xl">
                <div className="flex flex-col items-center rounded bg-slate-50 px-2 py-3">
                  <Image src="/mayamenu-marca.svg" alt="" width={30} height={30}/>
                  <strong className="mt-1 text-[10px] text-emerald-900">MAYaMenu</strong>
                  <div className="mt-2 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[8px] text-slate-500">E-mail ou usuário</div>
                  <div className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[8px] text-slate-500">Senha</div>
                  <div className="mt-2 rounded-full bg-emerald-700 px-5 py-1 text-[8px] font-bold text-white">Entrar</div>
                </div>
              </div>
              <div className="mx-auto h-2 w-[110%] rounded-b-lg bg-slate-400"/>
            </div>
          </article>
        </section>

        <section className="px-4 pb-7 sm:px-7 sm:pb-9 lg:px-8">
          <div className="grid grid-cols-2 gap-y-4 rounded-[20px] bg-[#f2f2fb] px-3 py-5 sm:grid-cols-4 sm:py-6">
            {benefits.map(({icon: Icon,label}, index) => <div key={label} className={`flex items-center justify-center gap-2 border-slate-300 px-2 text-center text-xs font-semibold text-slate-800 sm:text-sm ${index < 3 ? "sm:border-r" : ""}`}><Icon className="h-6 w-6 shrink-0 text-emerald-700 sm:h-7 sm:w-7"/><span>{label}</span></div>)}
          </div>
        </section>
        <footer className="border-t border-slate-100 bg-white px-4 py-5 text-center text-xs text-slate-500">
          <div className="flex items-center justify-center gap-2"><Image src="/mayamenu-marca.svg" alt="" width={22} height={22}/><strong className="text-sm text-emerald-900">MAYaMenu</strong></div>
          <p className="mt-1">Menu Digital Inteligente • MAYaRAnas Sistemas</p>
        </footer>
      </div>
    </main>
  );
}
