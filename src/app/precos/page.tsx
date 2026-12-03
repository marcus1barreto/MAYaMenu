import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { BotaoFalarEspecialista } from "@/components/suporte/botao-falar-especialista";

export const metadata = {
  title: "Planos & Preços | MAYaMenu",
  description:
    "Experimente o MAYaMenu Pro por 30 dias. Depois, escolha Essencial por R$ 39,90/mês ou Pro por R$ 119,90/mês.",
};

const Check = ({ children }: { children: ReactNode }) => (
  <li className="flex items-start gap-2 text-sm text-neutral-700">
    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#087A35]" />
    <span>{children}</span>
  </li>
);

export default function PrecosPage() {
  return (
    <div className="min-h-screen bg-[#f6faf7] text-neutral-900 antialiased">
      <header className="border-b border-emerald-950/10 bg-white/95">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 text-xs font-bold text-neutral-700 transition hover:text-[#06652D]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Voltar ao Início</span>
          </Link>
          <Link
            href="/admin"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0B57D0] px-4 text-xs font-bold text-white shadow-xs transition hover:bg-[#0842A0]"
          >
            Acessar MAYaMenu
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6 sm:py-20">
        <div className="space-y-3 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-[#06652D] tabular-nums">
            <Sparkles className="h-3.5 w-3.5 text-[#087A35]" />
            <span>30 dias para experimentar</span>
          </span>
          <h1 className="text-3xl font-black tracking-tight text-slate-950 sm:text-5xl">
            Comece com tudo. Escolha depois.
          </h1>
          <p className="mx-auto max-w-2xl text-sm text-neutral-600 sm:text-base">
            Experimente todos os recursos do Pro por 30 dias, sem fidelidade ou
            multa. Ao final, escolha Essencial ou Pro. Não há cobrança automática
            nem conversão de plano.
          </p>
        </div>

        <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-6 text-center sm:p-8">
          <div className="text-xs font-black tracking-wider text-[#06652D] uppercase">
            Avaliação gratuita
          </div>
          <div className="mt-2 text-4xl font-black text-slate-950 tabular-nums">
            30 dias grátis
          </div>
          <p className="mt-2 text-sm text-neutral-600">
            Acesso a todos os recursos do Pro durante 30 dias, sem fidelidade,
            multa ou cobrança automática.
          </p>
          <Link
            href="/cartao-de-acesso"
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#087A35] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#06652D]"
          >
            <span>Solicitar cartão de acesso</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <section className="flex flex-col justify-between gap-6 rounded-3xl border border-emerald-900/15 bg-white p-6 shadow-sm sm:p-8">
            <div className="space-y-4">
              <span className="inline-flex rounded-full border border-neutral-300 bg-neutral-100 px-2.5 py-1 text-xs font-bold text-neutral-800 uppercase">
                Essencial
              </span>
              <div>
                <span className="text-4xl font-black text-slate-950 tabular-nums">
                  R$ 39,90
                </span>
                <span className="text-sm text-neutral-600"> / mês</span>
              </div>
              <p className="text-sm text-neutral-600">
                Para estabelecimentos que precisam de um cardápio digital
                profissional. Tarifa flexível: mensal, pré-paga e sem renovação
                automática.
              </p>
              <ul className="space-y-3">
                <Check>Cardápio digital PWA com QR Code</Check>
                <Check>Link direto para WhatsApp e compartilhamento</Check>
                <Check>Categorias e itens ilimitados</Check>
                <Check>Identidade visual da casa e suporte padrão</Check>
                <Check>Sem operação de mesas, comandas ou pedidos</Check>
              </ul>
            </div>
            <Link
              href="/admin"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-emerald-900/20 bg-white px-4 py-3 text-center text-sm font-bold text-slate-900 transition hover:border-[#087A35] hover:bg-emerald-50/50 hover:text-[#06652D]"
            >
              Escolher Essencial no painel
            </Link>
          </section>

          <section className="flex flex-col justify-between gap-6 rounded-3xl border-2 border-[#087A35] bg-white p-6 shadow-xl sm:p-8">
            <div className="space-y-4">
              <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-[#06652D] uppercase">
                Pro • Operação completa
              </span>
              <div>
                <span className="text-4xl font-black text-slate-950 tabular-nums">
                  R$ 119,90
                </span>
                <span className="text-sm text-neutral-600"> / mês</span>
              </div>
              <p className="text-sm text-neutral-600">
                Para operar o restaurante com equipe, salão e cozinha
                integrados. Tarifa flexível: mensal, pré-paga e sem renovação
                automática.
              </p>
              <ul className="space-y-3">
                <Check>Tudo do Essencial, com até 20 mesas</Check>
                <Check>Gestão completa de salão, pedidos e comandas</Check>
                <Check>Terminal do garçom e KDS em tempo real</Check>
                <Check>Fechamento de conta com Pix dinâmico</Check>
                <Check>Impressão térmica USB</Check>
                <Check>Relatórios, histórico e elegibilidade ao patrocínio B2B</Check>
              </ul>
            </div>
            <Link
              href="/admin"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#087A35] px-4 py-3 text-center text-sm font-bold text-white shadow-sm transition hover:bg-[#06652D]"
            >
              Escolher Pro no painel
            </Link>
          </section>
        </div>

        <p className="text-center text-xs text-neutral-600">
          A avaliação termina após 30 dias. Para continuar usando recursos
          operacionais, é necessário contratar um plano. Nenhuma cobrança é
          feita automaticamente.
        </p>

        <div className="flex flex-col justify-between gap-4 rounded-3xl border border-emerald-900/15 bg-white p-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-black text-slate-950">
              Precisa de condições especiais?
            </h2>
            <p className="mt-1 text-xs text-neutral-600">
              Fale com a equipe comercial: comercial@mayamenu.com.br.
            </p>
          </div>
          <BotaoFalarEspecialista origem="pagina_precos" />
        </div>
      </main>

      <footer className="border-t border-emerald-950/10 bg-white px-4 py-8 text-xs text-neutral-600 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="font-semibold">
            MAYaMenu por MAYaRAnas Sistemas • CNPJ 70.099.118/0001-02
          </div>
          <div className="flex flex-wrap gap-5 font-semibold">
            <Link href="/manual" className="inline-flex min-h-11 items-center hover:text-[#087A35]">
              Manual &amp; FAQ
            </Link>
            <Link href="/termos-de-uso" className="inline-flex min-h-11 items-center hover:text-[#087A35]">
              Termos de Uso
            </Link>
            <Link href="/politica-de-privacidade" className="inline-flex min-h-11 items-center hover:text-[#087A35]">
              Privacidade (LGPD)
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
