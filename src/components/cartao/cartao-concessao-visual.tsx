import type { ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { BadgeCheck, Calendar, ExternalLink, ShieldCheck } from "lucide-react";

export interface CartaoConcessaoVisualProps {
  statusBadge: string;
  identificadorEstabelecimento: string;
  estabelecimentoNome: string;
  planoNome: string;
  qrValue: string;
  qrLabel?: string;
  dataEmissao: string;
  validadeLabel: string;
  codigoLabel: string;
  codigoAtivacao: string;
  subtextoCodigo?: string;
  rodapeNota?: string;
  linkCardapio?: { href: string; label: string };
  acaoCopiar?: ReactNode;
  className?: string;
}

/**
 * Cartão digital híbrido MAYaMenu: moldura verde institucional com cloche e ondas SVG,
 * combinada com dados reais acessíveis em HTML e QRCodeSVG dinâmico.
 */
export function CartaoConcessaoVisual({
  statusBadge,
  identificadorEstabelecimento,
  estabelecimentoNome,
  planoNome,
  qrValue,
  qrLabel = "Aponte a câmera para acessar",
  dataEmissao,
  validadeLabel,
  codigoLabel,
  codigoAtivacao,
  subtextoCodigo,
  rodapeNota,
  linkCardapio,
  acaoCopiar,
  className = "",
}: CartaoConcessaoVisualProps) {
  return (
    <article
      className={`relative mx-auto w-full max-w-[390px] overflow-hidden rounded-[26px] border border-emerald-900/15 bg-white text-slate-900 shadow-[0_24px_56px_-18px_rgba(6,78,59,0.34)] ${className}`}
    >
      {/* CABEÇALHO VERDE COM CLOCHE E ONDA SVG */}
      <header className="relative bg-gradient-to-br from-[#064e24] via-[#087A35] to-[#0a8c3e] px-5 pt-5 pb-10 text-white">
        <div className="relative z-10 flex items-center justify-center gap-3">
          <svg
            viewBox="0 0 128 128"
            aria-hidden="true"
            className="h-10 w-10 shrink-0 text-white drop-shadow-xs"
          >
            <g fill="currentColor">
              <circle cx="64" cy="18" r="7" />
              <path d="M24 68c0-23 18-42 40-42s40 19 40 42H24Z" />
              <rect x="15" y="77" width="98" height="12" rx="6" />
            </g>
          </svg>
          <div className="text-left leading-tight">
            <strong className="block text-xl font-black tracking-tight text-white">
              MAYaMenu
            </strong>
            <span className="block text-xs font-medium text-emerald-100">
              Menu Digital Inteligente
            </span>
          </div>
        </div>

        {/* Onda dupla de transição orgânica para o corpo branco */}
        <svg
          aria-hidden="true"
          viewBox="0 0 400 44"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 w-full"
        >
          <path
            d="M0 18 C 95 40, 210 2, 400 22 L 400 44 L 0 44 Z"
            fill="#22c55e"
            fillOpacity="0.32"
          />
          <path
            d="M0 24 C 120 44, 240 8, 400 28 L 400 44 L 0 44 Z"
            fill="#ffffff"
          />
        </svg>
      </header>

      {/* CORPO COM DADOS ACESSÍVEIS EM HTML */}
      <div className="relative z-10 space-y-4 px-5 pt-1 pb-6 text-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-bold text-[#06652D]">
            <BadgeCheck className="h-3.5 w-3.5 text-[#087A35]" />
            <span>{statusBadge}</span>
          </span>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-bold tracking-[0.14em] text-slate-600 uppercase">
            Identidade do Estabelecimento
          </p>
          <p className="break-all font-mono text-xl font-black tracking-tight text-[#064e24] tabular-nums sm:text-2xl">
            {identificadorEstabelecimento}
          </p>
          <h3 className="text-base leading-snug font-extrabold text-slate-950 sm:text-lg">
            {estabelecimentoNome}
          </h3>
          <div className="pt-0.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#087A35] px-3.5 py-1 text-xs font-bold text-white shadow-xs">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{planoNome}</span>
            </span>
          </div>
        </div>

        {/* QR CODE REAL */}
        <div className="mx-auto flex w-fit flex-col items-center">
          <div className="rounded-2xl border border-emerald-900/15 bg-white p-3 shadow-xs">
            <QRCodeSVG
              value={qrValue}
              size={136}
              level="M"
              bgColor="#ffffff"
              fgColor="#0f172a"
              className="h-[132px] w-[132px] sm:h-[140px] sm:w-[140px]"
            />
          </div>
          <span className="mt-2 text-xs font-semibold text-slate-600">
            {qrLabel}
          </span>
        </div>

        {/* EMISSÃO E VALIDADE */}
        <dl className="grid grid-cols-2 gap-3 border-y border-emerald-100 py-3 text-center">
          <div>
            <dt className="flex items-center justify-center gap-1 text-[11px] font-bold tracking-wider text-slate-600 uppercase">
              <Calendar className="h-3 w-3 text-[#087A35]" />
              <span>Emissão</span>
            </dt>
            <dd className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
              {dataEmissao}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">
              Validade
            </dt>
            <dd className="mt-0.5 text-sm font-bold text-[#06652D] tabular-nums">
              {validadeLabel}
            </dd>
          </div>
        </dl>

        {/* CÓDIGO DE ATIVAÇÃO / CHAVE */}
        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/75 px-3.5 py-3 text-center">
          <p className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">
            {codigoLabel}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">
            <code className="break-all font-mono text-sm font-black tracking-wide text-[#064e24]">
              {codigoAtivacao}
            </code>
            {acaoCopiar}
          </div>
          {subtextoCodigo && (
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
              {subtextoCodigo}
            </p>
          )}
        </div>

        {linkCardapio && (
          <div className="pt-0.5">
            <a
              href={linkCardapio.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-[#06652D] underline underline-offset-4 hover:text-[#044a20]"
            >
              <span className="break-all">{linkCardapio.label}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a>
          </div>
        )}

        {rodapeNota && (
          <p className="text-xs font-semibold text-slate-600">{rodapeNota}</p>
        )}
      </div>

      {/* DETALHE DISCRETO DE ONDAS VERDES NOS CANTOS INFERIORES */}
      <svg
        aria-hidden="true"
        viewBox="0 0 400 28"
        preserveAspectRatio="none"
        className="pointer-events-none block h-5 w-full"
      >
        <path
          d="M0 28 L0 10 C 65 24, 130 28, 200 28 Z"
          fill="#087A35"
          fillOpacity="0.16"
        />
        <path
          d="M400 28 L400 8 C 330 22, 265 28, 190 28 Z"
          fill="#087A35"
          fillOpacity="0.22"
        />
      </svg>
    </article>
  );
}
