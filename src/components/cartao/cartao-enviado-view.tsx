"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  KeyRound,
  MailCheck,
  QrCode,
  Sparkles,
} from "lucide-react";
import { BotaoFalarEspecialista } from "@/components/suporte/botao-falar-especialista";

export function CartaoEnviadoView() {
  const searchParams = useSearchParams();
  const estabelecimento = (searchParams.get("estabelecimento") || "").trim();
  const emailMascarado = (searchParams.get("email") || "").trim();
  const identidade = (searchParams.get("id") || "").trim();
  const statusEmail = (searchParams.get("status") || "").trim();

  const temContexto = Boolean(estabelecimento || emailMascarado || identidade);
  const envioPendente =
    statusEmail === "pendente_configuracao" || statusEmail === "erro_envio";

  if (!temContexto) {
    return (
      <div className="mx-auto w-full max-w-xl rounded-3xl border border-emerald-900/15 bg-white p-6 text-center shadow-xl sm:p-9">
        <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-[#087A35]">
          <QrCode className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">
          Seu cartão de acesso MAYaMenu
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
          Se você ainda não solicitou seu cartão digital, faça o pré-cadastro
          rápido para recebê-lo por e-mail. Caso já tenha um cartão ou voucher
          físico (brinde) em mãos, entre direto com o seu código exclusivo.
        </p>

        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/cartao-de-acesso"
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#087A35] px-6 text-sm font-bold text-white shadow-sm transition hover:bg-[#06652D] sm:w-auto"
          >
            <span>Solicitar meu cartão por e-mail</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/acesso"
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-6 text-sm font-bold text-[#06652D] transition hover:bg-emerald-100 sm:w-auto"
          >
            <KeyRound className="h-4 w-4 text-[#087A35]" />
            <span>Já tenho um código</span>
          </Link>
        </div>

        <div className="mt-6 border-t border-emerald-900/10 pt-5">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#06652D]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Voltar ao início</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl rounded-3xl border border-emerald-900/15 bg-white p-6 shadow-xl sm:p-9">
      <div className="text-center">
        <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-[#087A35] shadow-xs">
          <CheckCircle2 className="h-9 w-9" />
        </div>

        {identidade && (
          <div className="mt-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-bold text-[#06652D] tabular-nums">
              <BadgeCheck className="h-3.5 w-3.5 text-[#087A35]" />
              <span>Identidade emitida: {identidade}</span>
            </span>
          </div>
        )}

        <h1 className="mt-4 text-2xl leading-tight font-black tracking-tight text-slate-950 sm:text-3xl">
          Parabéns! Seu cartão de acesso já está seguindo para o e-mail
          cadastrado. Use-o para iniciar e vamos trabalhar!
        </h1>

        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
          {estabelecimento ? (
            <>
              Concessão preparada para{" "}
              <strong className="text-slate-900">{estabelecimento}</strong>.{" "}
            </>
          ) : null}
          {envioPendente ? (
            <>
              Sua concessão foi registrada, mas o disparo automático de e-mail
              encontrou uma instabilidade momentânea. Acione o botão de ajuda
              com IA abaixo para receber seu código agora mesmo.
            </>
          ) : (
            <>
              Enviamos o cartão digital com o seu código exclusivo para{" "}
              <strong className="text-slate-900">
                {emailMascarado || "o e-mail informado"}
              </strong>
              . Confira sua <strong>caixa de entrada</strong> e também a pasta
              de <strong>spam / promoções</strong>.
            </>
          )}
        </p>
      </div>

      {/* BLOCO INFORMATIVO SOBRE CARTÃO POR E-MAIL E VOUCHER FÍSICO */}
      <div className="mt-6 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#087A35]" />
          <div className="space-y-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
            <p className="font-bold text-[#064e24]">
              Como iniciar em poucos segundos:
            </p>
            <p>
              Tanto os <strong>cartões enviados por e-mail</strong> quanto os{" "}
              <strong>vouchers físicos (brindes)</strong> funcionam diretamente
              na tela única de acesso por código (
              <span className="font-mono font-bold text-[#06652D]">
                /acesso
              </span>
              ) — basta informar apenas o código exclusivo, sem digitar e-mail
              ou senha.
            </p>
          </div>
        </div>
      </div>

      {/* AÇÕES PRINCIPAIS */}
      <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
        <Link
          href="/acesso"
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#087A35] px-7 text-sm font-bold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#06652D] sm:w-auto"
        >
          <Sparkles className="h-4 w-4" />
          <span>Já recebi meu cartão / Acessar com código</span>
          <ArrowRight className="h-4 w-4" />
        </Link>

        <BotaoFalarEspecialista
          origem="cartao_de_acesso_enviado"
          rotulo="Não recebi o e-mail — Pedir ajuda com IA"
        />
      </div>

      {/* LINKS DISCRETOS DE APOIO */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-4 border-t border-emerald-900/10 pt-5 text-xs font-semibold text-slate-600">
        <Link
          href="/cartao-de-acesso"
          className="inline-flex min-h-11 items-center text-[#06652D] hover:underline"
        >
          Corrigir e-mail ou nova solicitação
        </Link>
        <span aria-hidden="true">•</span>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-slate-600 hover:text-[#06652D] hover:underline"
        >
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}
