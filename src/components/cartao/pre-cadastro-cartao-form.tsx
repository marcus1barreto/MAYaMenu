"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  Store,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { BotaoFalarEspecialista } from "@/components/suporte/botao-falar-especialista";

interface PreCadastroSucesso {
  identidadeEstabelecimento: string;
  emailMascarado: string;
  dataEmissao: string;
  validadeDias: number;
  emailStatus: "enviado" | "pendente_configuracao" | "erro_envio";
  rotaAcesso: string;
  mensagem: string;
}

export function PreCadastroCartaoForm() {
  const [nomeEstabelecimento, setNomeEstabelecimento] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [aceitouTermos, setAceitouTermos] = useState(false);
  const [website, setWebsite] = useState(""); // Honeypot invisível
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<PreCadastroSucesso | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setEnviando(true);

    try {
      const res = await fetch("/api/acesso/pre-cadastro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nomeEstabelecimento: nomeEstabelecimento.trim(),
          email: email.trim(),
          whatsapp: whatsapp.trim() || undefined,
          aceitouTermos,
          website,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.sucesso) {
        throw new Error(
          data?.error ||
            "Não foi possível emitir seu cartão agora. Tente novamente ou acione a ajuda por e-mail com IA."
        );
      }

      setResultado(data as PreCadastroSucesso);
    } catch (err) {
      setErro(
        err instanceof Error
          ? err.message
          : "Falha de conexão. Verifique sua internet ou peça ajuda abaixo."
      );
    } finally {
      setEnviando(false);
    }
  };

  if (resultado) {
    const emailEnviado = resultado.emailStatus === "enviado";
    return (
      <div className="rounded-3xl border border-emerald-200 bg-white p-5 shadow-md sm:p-7">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-[#087A35]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-[#06652D]">
                <BadgeCheck className="h-3.5 w-3.5" />
                Cartão emitido • {resultado.identidadeEstabelecimento}
              </span>
              <h2 className="mt-1.5 text-lg font-black text-slate-950 sm:text-xl">
                {emailEnviado
                  ? "Enviamos seu cartão de acesso por e-mail!"
                  : "Concessão registrada — acione a ajuda para receber o código"}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                {resultado.mensagem}{" "}
                <strong className="text-slate-900">{resultado.emailMascarado}</strong>{" "}
                (validade de{" "}
                <span className="font-bold tabular-nums">{resultado.validadeDias} dias</span>{" "}
                em avaliação Pro gratuita, sem cobrança automática).
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 border-t border-emerald-100 pt-5 sm:flex-row sm:flex-wrap sm:items-center">
          <Link
            href={resultado.rotaAcesso || "/acesso"}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#087A35] px-6 text-sm font-bold text-white shadow-sm transition hover:bg-[#06652D]"
          >
            <KeyRound className="h-4 w-4" />
            <span>Já recebi — entrar apenas com o código</span>
            <ArrowRight className="h-4 w-4" />
          </Link>

          <BotaoFalarEspecialista
            origem="cartao_de_acesso_pos_envio"
            rotulo="Não recebeu o e-mail? Ajuda com IA"
          />

          <button
            type="button"
            onClick={() => {
              setResultado(null);
              setErro(null);
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-full px-4 text-xs font-bold text-slate-600 hover:bg-emerald-50 hover:text-[#06652D]"
          >
            Solicitar para outro e-mail
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      id="solicitar-cartao"
      className="rounded-3xl border border-emerald-900/15 bg-white p-5 shadow-md sm:p-7"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-[#06652D]">
            <BadgeCheck className="h-3.5 w-3.5 text-[#087A35]" />
            Cadastre-se, importe seu cardápio e use em poucos minutos
          </span>
          <h2 className="mt-2.5 text-xl font-black tracking-tight text-slate-950 sm:text-2xl">
            Receba seu cartão de acesso por e-mail
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Enviamos automaticamente o seu cartão digital com{" "}
            <strong className="text-slate-900">código exclusivo</strong> e QR Code
            para testar o MAYaMenu Pro gratuitamente por{" "}
            <span className="font-bold tabular-nums">30 dias</span>.
          </p>
        </div>

        <Link
          href="/acesso"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-4 text-xs font-bold text-[#06652D] transition hover:bg-emerald-100"
        >
          <KeyRound className="h-4 w-4 text-[#087A35]" />
          <span>Já tenho meu código</span>
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {/* Honeypot anti-bot invisível */}
        <input
          type="text"
          name="website"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="precadastro-nome"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-800"
            >
              <Store className="h-3.5 w-3.5 text-[#087A35]" />
              <span>Nome do estabelecimento *</span>
            </label>
            <Input
              id="precadastro-nome"
              type="text"
              required
              minLength={2}
              maxLength={120}
              placeholder="Ex.: Cantina da Praça"
              value={nomeEstabelecimento}
              onChange={(e) => setNomeEstabelecimento(e.target.value)}
              className="min-h-11 rounded-xl border-emerald-900/20 bg-white text-base sm:text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="precadastro-email"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-800"
            >
              <Mail className="h-3.5 w-3.5 text-[#087A35]" />
              <span>E-mail para receber o cartão *</span>
            </label>
            <Input
              id="precadastro-email"
              type="email"
              required
              maxLength={160}
              placeholder="contato@seurestaurante.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-11 rounded-xl border-emerald-900/20 bg-white text-base sm:text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="precadastro-whatsapp"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-800"
            >
              <Phone className="h-3.5 w-3.5 text-[#087A35]" />
              <span>WhatsApp (opcional)</span>
            </label>
            <Input
              id="precadastro-whatsapp"
              type="tel"
              maxLength={30}
              placeholder="(11) 99999-9999"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              className="min-h-11 rounded-xl border-emerald-900/20 bg-white text-base sm:text-sm"
            />
          </div>
        </div>

        <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl bg-emerald-50/50 p-3 text-xs leading-relaxed text-slate-700">
          <input
            type="checkbox"
            required
            checked={aceitouTermos}
            onChange={(e) => setAceitouTermos(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[#087A35]"
          />
          <span>
            Li e concordo com os{" "}
            <Link
              href="/termos-de-uso"
              target="_blank"
              className="font-bold text-[#06652D] underline"
            >
              Termos de Uso
            </Link>{" "}
            e a{" "}
            <Link
              href="/politica-de-privacidade"
              target="_blank"
              className="font-bold text-[#06652D] underline"
            >
              Política de Privacidade
            </Link>
            . Nenhuma cobrança automática será feita ao final dos 30 dias.
          </span>
        </label>

        {erro && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <button
            type="submit"
            disabled={enviando}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#087A35] px-7 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#06652D] disabled:opacity-60 sm:w-auto"
          >
            {enviando ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Emitindo e enviando cartão...</span>
              </>
            ) : (
              <>
                <span>Receber meu cartão por e-mail</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          <BotaoFalarEspecialista
            origem="cartao_de_acesso_duvida"
            rotulo="Dúvidas ou e-mail não chegou? Ajuda com IA"
          />
        </div>
      </form>
    </div>
  );
}
