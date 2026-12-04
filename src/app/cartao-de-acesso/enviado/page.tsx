import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { CartaoEnviadoView } from "@/components/cartao/cartao-enviado-view";

export const metadata: Metadata = {
  title: "Cartão enviado | MAYaMenu",
  description:
    "Seu cartão de acesso MAYaMenu já está seguindo para o seu e-mail. Use o código exclusivo em /acesso para começar.",
};

export default function CartaoEnviadoPage() {
  return (
    <main className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-[#f5faf6] text-slate-900">
      <header className="border-b border-emerald-950/10 bg-white">
        <div className="mx-auto flex h-[76px] max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A35] focus-visible:ring-offset-2"
          >
            <Image
              src="/mayamenu-marca.svg"
              alt=""
              width={40}
              height={40}
              preload
              className="h-9 w-9 shrink-0 sm:h-10 sm:w-10"
            />
            <span className="min-w-0 leading-tight">
              <strong className="block truncate text-lg font-black tracking-tight text-[#087A35]">
                MAYaMenu
              </strong>
              <small className="block truncate text-[11px] font-medium text-slate-600">
                Menu Digital Inteligente
              </small>
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-slate-700 transition hover:bg-emerald-50 hover:text-[#06652D] sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Início</span>
          </Link>
        </div>
      </header>

      <section className="flex flex-1 items-center justify-center px-4 py-10 sm:py-16">
        <Suspense
          fallback={
            <div className="w-full max-w-xl rounded-3xl border border-emerald-900/15 bg-white p-8 text-center text-sm font-semibold text-slate-600 shadow-lg">
              Confirmando envio do seu cartão...
            </div>
          }
        >
          <CartaoEnviadoView />
        </Suspense>
      </section>

      <footer className="border-t border-emerald-900/10 bg-white px-4 py-5 text-center text-xs text-slate-600">
        MAYaMenu • Menu Digital Inteligente • MAYaRAnas Sistemas
      </footer>
    </main>
  );
}
