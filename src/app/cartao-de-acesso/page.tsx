import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CircleUserRound,
  ClipboardList,
  KeyRound,
  ShieldCheck,
  Store,
} from "lucide-react";
import { PreCadastroCartaoForm } from "@/components/cartao/pre-cadastro-cartao-form";
import { BotaoFalarEspecialista } from "@/components/suporte/botao-falar-especialista";

export const metadata: Metadata = {
  title: "Seu cartão de acesso | MAYaMenu",
  description:
    "Cadastre-se em segundos, receba seu cartão digital MAYaMenu por e-mail e entre apenas com seu código exclusivo.",
};

const steps = [
  {
    icon: ClipboardList,
    title: "1. Pré-cadastro rápido",
    text: "Informe apenas o nome do estabelecimento e o seu e-mail. Sem cartão de crédito e sem burocracia.",
  },
  {
    icon: BadgeCheck,
    title: "2. Cartão enviado por e-mail",
    text: "Você recebe automaticamente o cartão digital com a identidade do estabelecimento, validade de 30 dias, QR Code e código exclusivo.",
  },
  {
    icon: KeyRound,
    title: "3. Acesso somente pelo código",
    text: "Ao escanear o QR Code ou abrir o link do cartão, informe apenas o código exclusivo — sem precisar digitar e-mail, CPF ou senha.",
  },
  {
    icon: Store,
    title: "4. Importe o cardápio e use",
    text: "Importe seu cardápio por foto ou PDF com IA (ou cadastre rapidamente) e coloque seu restaurante no ar em poucos minutos.",
  },
];

export default function CartaoDeAcessoPage() {
  return (
    <main className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f5faf6] text-slate-900">
      <header className="border-b border-emerald-950/10 bg-white">
        <div className="mx-auto flex h-[76px] max-w-6xl items-center justify-between gap-2 px-3.5 sm:gap-3 sm:px-6">
          <Link
            href="/"
            className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A35] focus-visible:ring-offset-2 sm:gap-2.5"
          >
            <Image
              src="/mayamenu-marca.svg"
              alt=""
              width={44}
              height={44}
              preload
              className="h-9 w-9 shrink-0 sm:h-11 sm:w-11"
            />
            <span className="min-w-0 leading-tight">
              <strong className="block truncate text-lg font-black tracking-tight text-[#087A35] sm:text-xl">
                MAYaMenu
              </strong>
              <small className="block truncate text-[11px] font-medium text-slate-600">
                Menu Digital Inteligente
              </small>
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-emerald-50 hover:text-[#06652D] sm:gap-2 sm:px-3 sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Voltar ao início</span>
              <span className="sm:hidden">Início</span>
            </Link>
            <Link
              href="/acesso"
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-[#06652D] transition hover:bg-emerald-100 sm:px-4 sm:text-sm"
            >
              Tenho um código
            </Link>
            <Link
              href="/admin"
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#0B57D0] px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0842A0] sm:px-4 sm:text-sm"
            >
              Acessar
            </Link>
          </div>
        </div>
      </header>

      {/* SEÇÃO SUPERIOR COM /belo-banner.png LIMPO + PRÉ-CADASTRO RÁPIDO LOGO ABAIXO */}
      <section className="border-b border-emerald-950/10 bg-gradient-to-b from-white via-[#f3f9f4] to-[#ebf5ed] px-3.5 py-6 sm:px-6 sm:py-10">
        <div className="mx-auto max-w-6xl space-y-6">
          <h1 className="sr-only">
            Seu acesso, com um QR Code — Cartão de acesso MAYaMenu
          </h1>

          <div className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-[0_22px_54px_-22px_rgba(6,68,32,0.28)] sm:rounded-[28px]">
            <Image
              src="/belo-banner.png"
              alt="Seu acesso com um QR Code — Cartão de concessão MAYaMenu com identidade do estabelecimento, validade de 30 dias e código de ativação"
              width={1536}
              height={1024}
              preload
              sizes="(max-width: 1280px) 100vw, 1152px"
              className="block h-auto w-full"
            />
          </div>

          <PreCadastroCartaoForm />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <span className="text-xs font-black tracking-[0.2em] text-[#087A35] uppercase">
            Simples, seguro e organizado
          </span>
          <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">
            Como funciona, passo a passo
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
            Do pré-cadastro ao primeiro cardápio no ar em poucos minutos, sem
            cobrança automática ao fim dos 30 dias de avaliação.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {steps.map(({ icon: Icon, title, text }) => (
            <article
              key={title}
              className="rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm sm:p-7"
            >
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-[#087A35]">
                <Icon className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-black text-slate-950">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {text}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-emerald-900/10 bg-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3">
          <div>
            <CircleUserRound className="h-7 w-7 text-[#087A35]" />
            <h3 className="mt-3 font-black text-slate-950">Pré-cadastro</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Apenas nome do estabelecimento e e-mail para emissão imediata do
              seu cartão digital.
            </p>
          </div>
          <div>
            <ShieldCheck className="h-7 w-7 text-[#087A35]" />
            <h3 className="mt-3 font-black text-slate-950">Código exclusivo</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Validado no servidor com proteção contra uso indevido, liberando o
              acesso sem pedir e-mail, nome ou senha novamente.
            </p>
          </div>
          <div>
            <Store className="h-7 w-7 text-[#087A35]" />
            <h3 className="mt-3 font-black text-slate-950">Cardápio no ar</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Importe foto ou PDF do cardápio com IA e comece a usar com sua
              equipe em minutos.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-6 sm:py-20">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-[#087A35]">
          <CalendarClock className="h-7 w-7" />
        </div>
        <h2 className="mt-5 text-3xl font-black text-slate-950">
          Seu cartão acompanha a história do estabelecimento.
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
          Ao final dos 30 dias de avaliação Pro gratuita, você decide livremente
          entre Essencial (R$ 39,90/mês) ou Pro (R$ 119,90/mês) — sem cobrança
          automática.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="#solicitar-cartao"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#087A35] px-6 text-sm font-bold text-white shadow-sm transition hover:bg-[#06652D]"
          >
            <span>Receber meu cartão agora</span>
            <ArrowRight className="h-4 w-4" />
          </a>
          <BotaoFalarEspecialista
            origem="cartao_de_acesso_rodape"
            rotulo="Ajuda por E-mail com IA"
          />
        </div>
      </section>

      <footer className="border-t border-emerald-900/10 bg-white px-4 py-7 text-center text-xs text-slate-600">
        MAYaMenu • Menu Digital Inteligente • MAYaRAnas Sistemas
      </footer>
    </main>
  );
}
