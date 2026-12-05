"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  signInWithCustomToken,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { auth } from "@/lib/firebase";
import {
  AlertCircle,
  ArrowRight,
  KeyRound,
  Loader2,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { BotaoFalarEspecialista } from "@/components/suporte/botao-falar-especialista";

export function AcessoPorCodigoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const codigoUrl = searchParams.get("codigo") || "";

  const [codigo, setCodigo] = useState(codigoUrl.toUpperCase());
  const [validando, setValidando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [statusMensagem, setStatusMensagem] = useState<string | null>(null);

  useEffect(() => {
    if (codigoUrl) {
      setCodigo(codigoUrl.trim().toUpperCase());
    }
  }, [codigoUrl]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    setStatusMensagem(null);

    const limpo = codigo.trim().toUpperCase();
    if (!limpo) {
      setErro("Digite o código exclusivo presente no seu cartão de acesso.");
      return;
    }

    setValidando(true);
    try {
      setStatusMensagem("Validando seu código exclusivo com segurança...");
      const res = await fetch("/api/acesso/validar-codigo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo: limpo }),
      });

      const data = await res.json().catch(() => ({}));
      const temToken = typeof data?.customToken === "string" && data.customToken.length > 0;
      const temCredencialSessao =
        data?.authMode === "credentials" &&
        typeof data?.sessionEmail === "string" &&
        typeof data?.sessionPassword === "string" &&
        data.sessionEmail.length > 0 &&
        data.sessionPassword.length > 0;

      if (!res.ok || !data?.sucesso || (!temToken && !temCredencialSessao)) {
        throw new Error(
          data?.error ||
            "Não foi possível validar seu código. Confira os caracteres ou peça ajuda abaixo."
        );
      }

      setStatusMensagem("Autenticando sua sessão e preparando o cardápio...");
      if (temToken) {
        await signInWithCustomToken(auth, data.customToken);
      } else {
        await signInWithEmailAndPassword(auth, data.sessionEmail, data.sessionPassword);
      }

      router.replace(
        typeof data.destino === "string" && data.destino.startsWith("/")
          ? data.destino
          : "/admin/gerencial?secao=cardapio&onboarding=rapido"
      );
    } catch (err) {
      setStatusMensagem(null);
      setErro(
        err instanceof Error
          ? err.message
          : "Falha de conexão ao validar seu código. Tente novamente ou acione o suporte."
      );
      setValidando(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md rounded-3xl border border-emerald-900/15 bg-white p-6 shadow-xl sm:p-8">
      <div className="text-center">
        <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-[#087A35] shadow-xs">
          <QrCode className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-950">
          Entrar com Código do Cartão
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Informe <strong className="text-slate-900">apenas o código exclusivo</strong>{" "}
          do seu cartão MAYaMenu — não é necessário digitar e-mail, nome ou senha.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="codigo-exclusivo"
            className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-800 uppercase"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#087A35]" />
            <span>Código exclusivo</span>
          </label>
          <Input
            id="codigo-exclusivo"
            type="text"
            required
            autoFocus
            autoCapitalize="characters"
            autoComplete="one-time-code"
            placeholder="MAYA-7K3P-9X2M"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            disabled={validando}
            className="min-h-12 rounded-2xl border-emerald-900/25 bg-emerald-50/30 text-center font-mono text-lg font-black tracking-widest text-[#064e24] uppercase placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#087A35] focus:bg-white"
          />
        </div>

        {statusMensagem && !erro && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-[#06652D]">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>{statusMensagem}</span>
          </div>
        )}

        {erro && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-semibold text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={validando}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#087A35] px-6 text-sm font-bold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#06652D] disabled:opacity-60"
        >
          {validando ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Abrindo seu MAYaMenu...</span>
            </>
          ) : (
            <>
              <span>Acessar meu estabelecimento</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 space-y-3 border-t border-emerald-900/10 pt-5 text-center">
        <div className="flex items-center justify-center gap-1.5 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-[#087A35]" />
          <span>Validação segura no servidor • Sem cobrança automática</span>
        </div>

        <div className="flex flex-col items-center gap-2.5 pt-1">
          <BotaoFalarEspecialista
            origem="acesso_por_codigo"
            rotulo="Problemas com o código? Ajuda com IA"
          />
          <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-slate-600">
            <Link
              href="/cartao-de-acesso"
              className="inline-flex min-h-11 items-center text-[#06652D] hover:underline"
            >
              Ainda não tenho cartão
            </Link>
            <span aria-hidden="true">•</span>
            <Link
              href="/admin"
              className="inline-flex min-h-11 items-center text-[#0B57D0] hover:underline"
            >
              Entrar com e-mail e senha
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
