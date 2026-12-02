import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, BadgeCheck, CalendarClock, CheckCircle2, CircleUserRound, ClipboardList, KeyRound, QrCode, ShieldCheck, Store } from "lucide-react";

export const metadata: Metadata = {
  title: "Seu cartão de acesso | MAYaMenu",
  description: "Entenda como solicitar, receber e ativar seu cartão de acesso MAYaMenu.",
};

const steps = [
  { icon: ClipboardList, title: "1. Você solicita", text: "Informe seus dados e os dados básicos do estabelecimento. A solicitação registra seu interesse — ainda não cria uma conta nem publica um cardápio." },
  { icon: ShieldCheck, title: "2. A solicitação é analisada", text: "As regras de concessão verificam as informações, a elegibilidade e a modalidade de acesso. Se necessário, a equipe poderá analisar uma exceção." },
  { icon: BadgeCheck, title: "3. Seu cartão é emitido", text: "Quando a concessão é aprovada, você recebe um cartão digital com a identidade do estabelecimento, modalidade, validade e instruções de ativação." },
  { icon: KeyRound, title: "4. Você ativa seu acesso", text: "Use o QR Code ou informe o código de ativação na página oficial. Depois, confirme sua identidade e conclua a configuração do estabelecimento." },
];

export default function CartaoDeAcessoPage() {
  return (
    <main className="min-h-screen bg-[#f7faf7] text-slate-900">
      <header className="border-b border-emerald-950/10 bg-white">
        <div className="mx-auto flex h-[76px] max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5"><Image src="/mayamenu-marca.svg" alt="" width={44} height={44}/><span className="leading-tight"><strong className="block text-xl font-black text-emerald-900">MAYaMenu</strong><small className="text-[11px] text-slate-600">Menu Digital Inteligente</small></span></Link>
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-emerald-800"><ArrowLeft className="h-4 w-4"/> Voltar ao início</Link>
        </div>
      </header>

      <section className="relative isolate overflow-hidden bg-[#092719] text-white">
        <Image src="/salao-ao-vivo.webp" alt="" fill priority sizes="100vw" className="absolute inset-0 -z-20 object-cover opacity-45" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#082719]/95 via-[#0b3522]/90 to-[#0b3522]/55" />
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1fr_.9fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-emerald-50"><BadgeCheck className="h-4 w-4"/> Seu acesso começa com clareza</span>
            <h1 className="mt-5 text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl">Seu estabelecimento,<br/><span className="text-emerald-200">com identidade própria.</span></h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-emerald-50/90 sm:text-lg">O cartão digital reúne a identidade permanente do estabelecimento e os dados da concessão. Ele orienta a ativação com clareza — sem confundir solicitação, autorização e criação da conta.</p>
            <a href="mailto:comercial@mayamenu.com.br?subject=Solicita%C3%A7%C3%A3o%20de%20cart%C3%A3o%20de%20acesso%20MAYaMenu" className="mt-7 inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-emerald-950 shadow-lg transition hover:-translate-y-0.5 hover:bg-emerald-50">Tenho interesse em solicitar <ArrowRight className="h-4 w-4"/></a>
            <p className="mt-3 text-xs text-emerald-100/75">A solicitação, a concessão e a ativação são etapas distintas. O contato não emite uma licença automaticamente.</p>
          </div>
          <div className="relative mx-auto w-full max-w-[430px]">
            <div className="rotate-[-2deg] rounded-[2rem] border border-white/30 bg-white p-4 text-slate-900 shadow-2xl shadow-black/30">
              <div className="rounded-[1.4rem] border border-emerald-100 bg-gradient-to-br from-white to-emerald-50 p-5">
                <div className="flex items-center gap-3 border-b border-emerald-100 pb-4"><Image src="/mayamenu-marca.svg" alt="" width={44} height={44}/><div><strong className="block text-lg font-black text-emerald-900">MAYaMenu</strong><span className="text-[10px] font-medium text-slate-500">IDENTIDADE DO ESTABELECIMENTO</span></div></div>
                <div className="mt-5 flex items-center justify-between"><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">CARTÃO DIGITAL</span><BadgeCheck className="h-6 w-6 text-emerald-700"/></div>
                <div className="mt-5 space-y-1"><p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Identificador permanente</p><p className="font-mono text-2xl font-black tracking-tight text-emerald-950">MAY-••••••••</p></div>
                <div className="mt-5 grid grid-cols-[1fr_auto] items-end gap-3 border-t border-dashed border-slate-300 pt-4"><div><p className="text-[10px] font-bold uppercase text-slate-500">Modalidade</p><p className="font-bold text-slate-800">Conforme concessão</p><p className="mt-2 text-[10px] font-bold uppercase text-slate-500">Validade</p><p className="text-sm font-semibold text-slate-800">Informada na emissão</p></div><div className="flex h-24 w-24 items-center justify-center rounded-xl border border-emerald-200 bg-white"><QrCode className="h-16 w-16 text-emerald-800"/></div></div>
                <div className="mt-4 rounded-xl bg-emerald-800 px-4 py-3 text-center text-xs font-bold text-white">Prévia ilustrativa • dados reais no cartão emitido</div>
              </div>
            </div>
            <div className="absolute -bottom-4 -left-3 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-emerald-900 shadow-lg"><ShieldCheck className="mr-1 inline h-4 w-4"/> Identidade que permanece</div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mx-auto mb-10 max-w-2xl text-center"><span className="text-xs font-black uppercase tracking-[.2em] text-emerald-700">Simples, seguro e organizado</span><h2 className="mt-3 text-3xl font-black tracking-tight text-emerald-950 sm:text-4xl">Como funciona, passo a passo</h2><p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">Cada etapa tem uma finalidade. Assim, você sabe exatamente quando está solicitando, quando recebeu uma concessão e quando o estabelecimento foi ativado.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          {steps.map(({icon:Icon,title,text})=><article key={title} className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm sm:p-7"><div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><Icon className="h-6 w-6"/></div><h3 className="text-lg font-black text-emerald-950">{title}</h3><p className="mt-2 text-sm leading-relaxed text-slate-600">{text}</p></article>)}
        </div>
      </section>

      <section className="border-y border-emerald-100 bg-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3">
          <div><CircleUserRound className="h-7 w-7 text-emerald-700"/><h3 className="mt-3 font-black text-emerald-950">Solicitação</h3><p className="mt-1 text-sm leading-relaxed text-slate-600">É o pedido inicial de acesso. Seus dados são recebidos para análise.</p></div>
          <div><BadgeCheck className="h-7 w-7 text-emerald-700"/><h3 className="mt-3 font-black text-emerald-950">Concessão</h3><p className="mt-1 text-sm leading-relaxed text-slate-600">É a autorização emitida, com modalidade, validade e identificador próprio.</p></div>
          <div><Store className="h-7 w-7 text-emerald-700"/><h3 className="mt-3 font-black text-emerald-950">Ativação</h3><p className="mt-1 text-sm leading-relaxed text-slate-600">É quando o responsável valida o acesso e conclui a criação do estabelecimento.</p></div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-6 sm:py-20">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-800"><CalendarClock className="h-7 w-7"/></div>
        <h2 className="mt-5 text-3xl font-black text-emerald-950">Seu cartão acompanha a história do estabelecimento.</h2>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">O identificador permanente representa o estabelecimento dentro do MAYaMenu. A modalidade e a validade podem mudar conforme novas concessões; o código de ativação, por sua vez, é temporário e não substitui essa identidade.</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row"><a href="mailto:comercial@mayamenu.com.br?subject=Solicita%C3%A7%C3%A3o%20de%20cart%C3%A3o%20de%20acesso%20MAYaMenu" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-emerald-700 px-6 text-sm font-bold text-white hover:bg-emerald-800">Falar sobre meu cartão <ArrowRight className="h-4 w-4"/></a><Link href="/" className="inline-flex min-h-12 items-center justify-center rounded-full border border-slate-200 bg-white px-6 text-sm font-bold text-slate-700 hover:border-emerald-300">Voltar ao início</Link></div>
      </section>
      <footer className="border-t border-emerald-100 bg-white px-4 py-7 text-center text-xs text-slate-500">MAYaMenu • Menu Digital Inteligente • MAYaRAnas Sistemas</footer>
    </main>
  );
}
