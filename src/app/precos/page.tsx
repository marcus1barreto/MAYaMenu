import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { BotaoFalarEspecialista } from "@/components/suporte/botao-falar-especialista";

export const metadata = {
  title: "Planos & Preços | MAYaMenu",
  description: "Experimente o MAYaMenu Pro por 30 dias grátis. Plano Essencial por R$ 39,90/mês e Plano Pro por R$ 119,90/mês.",
};

const essencial = [
  "Cardápio digital PWA com QR Code",
  "Link direto para WhatsApp",
  "Categorias e itens ilimitados",
  "Identidade visual do estabelecimento",
  "Suporte padrão",
];

const pro = [
  "Tudo do Plano Essencial",
  "Gestão completa de salão e mesas",
  "Terminal do garçom",
  "KDS da cozinha em tempo real",
  "Fechamento de conta com Pix dinâmico",
  "Impressão térmica USB",
  "Elegibilidade ao ecossistema de patrocínio B2B",
];

function ListaRecursos({ itens }: { itens: string[] }) {
  return (
    <ul className="space-y-2.5 text-sm text-neutral-700">
      {itens.map((item) => (
        <li key={item} className="flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function PrecosPage() {
  return (
    <div className="min-h-screen bg-white text-neutral-900 antialiased">
      <header className="border-b border-neutral-200 bg-white/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-bold text-neutral-600 hover:text-neutral-950 transition-colors">
            <ArrowLeft className="w-4 h-4" /><span>Voltar ao Início</span>
          </Link>
          <Link href="/admin" className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors">
            Acessar Painel
          </Link>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-20 space-y-10">
        <div className="text-center space-y-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700">
            <Sparkles className="w-3.5 h-3.5" /> 30 dias grátis com todos os recursos Pro
          </span>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-950">Planos claros para cada etapa do seu negócio</h1>
          <p className="text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto">
            Todo novo cadastro começa com 30 dias de avaliação gratuita, com acesso completo ao Pro. Sem fidelidade ou multa.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <article className="rounded-3xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-sm flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <span className="inline-flex px-2.5 py-1 rounded-full bg-neutral-100 border border-neutral-300 text-xs font-bold uppercase tracking-wider text-neutral-800">Plano Essencial</span>
              <div className="flex items-baseline gap-2"><span className="text-4xl font-extrabold text-neutral-950 tabular-nums">R$ 39,90</span><span className="text-sm text-neutral-600">/mês</span></div>
              <p className="text-sm text-neutral-600">Cardápio digital profissional para apresentar seus produtos e receber pedidos pelo canal direto.</p>
              <ListaRecursos itens={essencial} />
            </div>
            <Link href="/admin" className="w-full min-h-11 py-3 px-5 rounded-xl border border-neutral-300 hover:bg-neutral-50 text-neutral-900 font-bold text-sm flex items-center justify-center gap-2 transition-colors">
              <span>Começar teste grátis</span><ArrowRight className="w-4 h-4" />
            </Link>
          </article>
          <article className="relative rounded-3xl border-2 border-primary bg-white p-6 sm:p-8 shadow-xl flex flex-col justify-between space-y-6">
            <span className="absolute -top-3 right-6 px-3 py-1 rounded-full bg-primary text-primary-foreground text-xs font-black uppercase tracking-wider">30 dias para experimentar</span>
            <div className="space-y-4">
              <span className="inline-flex px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-xs font-bold uppercase tracking-wider text-rose-700">Plano Pro</span>
              <div className="flex items-baseline gap-2"><span className="text-4xl font-extrabold text-neutral-950 tabular-nums">R$ 119,90</span><span className="text-sm text-neutral-600">/mês</span></div>
              <p className="text-sm text-neutral-600">Gestão integrada do salão, equipe e cozinha, com todos os recursos do Essencial.</p>
              <ListaRecursos itens={pro} />
            </div>
            <Link href="/admin" className="w-full min-h-11 py-3 px-5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm flex items-center justify-center gap-2 transition-colors">
              <span>Começar teste grátis de 30 dias</span><ArrowRight className="w-4 h-4" />
            </Link>
          </article>
        </div>
        <p className="text-center text-xs text-neutral-500">
          Sem fidelidade ou multa. A Tarifa Flexível pode ser consultada com a equipe comercial para condições específicas.
        </p>
        <div className="rounded-3xl border border-neutral-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div>
            <h2 className="text-base font-black text-neutral-950">Precisa de condições comerciais específicas?</h2>
            <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
              Fale com nossa equipe para avaliar condições institucionais, múltiplas unidades ou Tarifa Flexível:{" "}
              <a href="mailto:comercial@mayamenu.com.br?subject=Comercial%20MAYaMenu" className="font-semibold text-rose-600 hover:underline">comercial@mayamenu.com.br</a>.
            </p>
          </div>
          <BotaoFalarEspecialista origem="pagina_precos" />
        </div>
      </main>
      <footer className="border-t border-neutral-200 bg-neutral-50 py-8 px-4 sm:px-6 text-xs text-neutral-600">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="font-semibold text-neutral-800">MAYaMenu por MAYaRAnas Sistemas • CNPJ 70.099.118/0001-02</div>
          <div className="flex flex-wrap items-center justify-center gap-5 font-semibold">
            <Link href="/manual" className="hover:text-rose-600 transition-colors">Manual & FAQ</Link>
            <Link href="/termos-de-uso" className="hover:text-rose-600 transition-colors">Termos de Uso</Link>
            <Link href="/politica-de-privacidade" className="hover:text-rose-600 transition-colors">Privacidade (LGPD)</Link>
            <Link href="/" className="hover:text-rose-600 transition-colors">Início</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}