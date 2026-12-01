import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { BotaoFalarEspecialista } from "@/components/suporte/botao-falar-especialista";

export const metadata = {
  title: "Planos & Preços",
  description: "Conheça o Plano Gratuito e o Plano Pro do MAYaMenu, com foco em mesas e cardápio sem limite de itens.",
};

export default function PrecosPage() {
  return (
    <div className="min-h-screen bg-white text-neutral-900 antialiased">
      <header className="border-b border-neutral-200 bg-white/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-bold text-neutral-600 hover:text-neutral-950 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar ao Início</span>
          </Link>
          <Link
            href="/admin"
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors"
          >
            Acessar Painel
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-20 space-y-12">
        <div className="text-center space-y-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Planos & Preços Transparentes</span>
          </span>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-950">
            Cresça no ritmo do seu salão
          </h1>
          <p className="text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto">
            Sem limite de itens no cardápio. Comece grátis com 5 mesas e amplie quando precisar por apenas{" "}
            <strong className="text-neutral-950">R$ 8,00/mês por mesa extra</strong> — isso dá só{" "}
            <strong className="text-rose-600">27 centavos por dia cada mesa extra</strong> para ter cozinha, QR Code, comandas e Pix sob controle total!
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-3xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-sm flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <span className="inline-flex px-2.5 py-0.5 rounded-full bg-neutral-100 border border-neutral-300 text-xs font-bold uppercase tracking-wider text-neutral-800">
                Plano FREE
              </span>
              <div className="text-4xl font-extrabold text-neutral-950 tabular-nums">Grátis</div>
              <p className="text-sm text-neutral-600">
                Ideal para começar a digitalizar seu atendimento sem custos fixos.
              </p>
              <ul className="space-y-2.5 text-sm text-neutral-700">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="tabular-nums">Até 5 mesas (+ extras por R$ 8,00/mês — 27 centavos/dia por mesa)</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Cardápio sem limite de itens</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>QR Code dinâmico, KDS Cozinha e Pix direto</span>
                </li>
              </ul>
            </div>
            <Link
              href="/admin"
              className="w-full min-h-11 py-3 px-5 rounded-xl border border-neutral-300 hover:bg-neutral-50 text-neutral-900 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <span>Começar Grátis</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="rounded-3xl border-2 border-primary bg-white p-6 sm:p-8 shadow-xl flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <span className="inline-flex px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-xs font-bold uppercase tracking-wider text-amber-900">
                Plano PRO
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-extrabold text-neutral-950 tabular-nums">R$ 49,90</span>
                <span className="text-sm text-neutral-600 tabular-nums">/mês (ou R$ 249,00/semestre)</span>
              </div>
              <p className="text-sm text-neutral-600">
                Para salões em crescimento com equipe, garçons e relatórios completos.
              </p>
              <ul className="space-y-2.5 text-sm text-neutral-700">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="tabular-nums">Até 20 mesas (+ extras por R$ 8,00/mês — 27 centavos/dia por mesa)</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Cardápio sem limite de itens</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Módulo Garçom, Taxa de Serviço e Analytics completo</span>
                </li>
              </ul>
            </div>
            <Link
              href="/admin"
              className="w-full min-h-11 py-3 px-5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <span>Contratar no Painel Admin</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        <div className="rounded-3xl border border-neutral-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div>
            <h2 className="text-base font-black text-neutral-950">
              Ficou com dúvida sobre mesas extras, impressora ou versão PRO?
            </h2>
            <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
              Tire dúvidas instantâneas na nossa Central de Ajuda com IA — se precisar de atendimento humano ou proposta comercial, você abre um chamado direto por e-mail ao final (ou escreva para{" "}
              <a
                href="mailto:comercial@mayamenu.com.br?subject=Comercial%20MAYaMenu"
                className="font-semibold text-rose-600 hover:underline"
              >
                comercial@mayamenu.com.br
              </a>
              ).
            </p>
          </div>
          <BotaoFalarEspecialista origem="pagina_precos" />
        </div>
      </main>

      <footer className="border-t border-neutral-200 bg-neutral-50 py-8 px-4 sm:px-6 text-xs text-neutral-600">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="font-semibold text-neutral-800">
            MAYaMenu por MAYaRAnas Sistemas • CNPJ 70.099.118/0001-02
          </div>
          <div className="flex flex-wrap items-center justify-center gap-5 font-semibold">
            <Link href="/manual" className="hover:text-rose-600 transition-colors">
              Manual & FAQ
            </Link>
            <Link href="/termos-de-uso" className="hover:text-rose-600 transition-colors">
              Termos de Uso
            </Link>
            <Link href="/politica-de-privacidade" className="hover:text-rose-600 transition-colors">
              Privacidade (LGPD)
            </Link>
            <Link href="/" className="hover:text-rose-600 transition-colors">
              Início
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
