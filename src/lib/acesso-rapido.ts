// src/lib/acesso-rapido.ts
// Utilitários de servidor para o fluxo rápido:
// Pré-cadastro -> Emissão do Cartão por E-mail -> Acesso somente por Código Exclusivo.

import crypto from "node:crypto";
import {
  EMAIL_SUPORTE_PADRAO,
  enviarEmailViaAcs,
  type AcsEmailConfig,
  type ResultadoEnvioEmailAcs,
} from "@/modules/help/acs-email-service";

const ALFABETO_CODIGO = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // Sem 0, O, 1, I para evitar erro de digitação
export const VALIDADE_CARTAO_DIAS = 30;
export const URL_BASE_PADRAO = "https://mayamenu.com.br";

function escaparHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Normaliza o código digitado ou lido por QR para o formato canônico MAYA-XXXX-XXXX.
 */
export function normalizarCodigoAcesso(raw: string): string {
  const limpo = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

  if (limpo.startsWith("MAYA") && limpo.length === 12) {
    return `MAYA-${limpo.slice(4, 8)}-${limpo.slice(8, 12)}`;
  }

  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

export function validarFormatoCodigoAcesso(codigo: string): boolean {
  const normalizado = normalizarCodigoAcesso(codigo);
  return /^MAYA-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/.test(
    normalizado
  );
}

/**
 * Gera código exclusivo criptograficamente seguro no formato MAYA-XXXX-XXXX.
 */
export function gerarCodigoExclusivoAcesso(): string {
  const bytes = crypto.randomBytes(8);
  let chars = "";
  for (let i = 0; i < 8; i += 1) {
    chars += ALFABETO_CODIGO[bytes[i] % ALFABETO_CODIGO.length];
  }
  return `MAYA-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

/**
 * Gera identificador permanente visual do estabelecimento no formato MY-XXXXXXXX.
 */
export function gerarIdentidadeEstabelecimento(): string {
  const num = crypto.randomInt(10000000, 99999999);
  return `MY-${num}`;
}

export function gerarHashCodigoAcesso(codigo: string): string {
  const normalizado = normalizarCodigoAcesso(codigo);
  return crypto.createHash("sha256").update(normalizado, "utf8").digest("hex");
}

export function mascararEmail(email: string): string {
  const limpo = email.trim().toLowerCase();
  const [usuario, dominio] = limpo.split("@");
  if (!usuario || !dominio) return "***";
  const prefixo = usuario.slice(0, Math.min(2, usuario.length));
  return `${prefixo}***@${dominio}`;
}

export function slugifyEstabelecimento(nome: string): string {
  const base = String(nome || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 42);
  return base.length >= 3 ? base : `restaurante-${crypto.randomInt(1000, 9999)}`;
}

export interface DadosEmailCartaoAcesso {
  nomeEstabelecimento: string;
  emailDestino: string;
  identidadeEstabelecimento: string;
  codigoExclusivo: string;
  dataEmissaoFormatada: string;
  validadeDias?: number;
  urlBase?: string;
  anexoCartaoPng?: {
    nome: string;
    conteudoBase64: string;
  };
}

export function montarConteudoEmailCartaoAcesso(dados: DadosEmailCartaoAcesso): {
  assunto: string;
  textoSimples: string;
  html: string;
  urlAcessoDireto: string;
} {
  const base = (dados.urlBase || URL_BASE_PADRAO).replace(/\/+$/, "");
  const validade = dados.validadeDias ?? VALIDADE_CARTAO_DIAS;
  const codigo = normalizarCodigoAcesso(dados.codigoExclusivo);
  const urlAcessoDireto = `${base}/acesso?codigo=${encodeURIComponent(codigo)}`;
  const urlAcessoManual = `${base}/acesso`;
  const urlAjuda = `${base}/cartao-de-acesso`;

  const nomeSeg = dados.nomeEstabelecimento.replace(/[\r\n\t]+/g, " ").trim().slice(0, 120);
  const assunto = `Seu Cartão de Acesso MAYaMenu — ${nomeSeg}`;

  const textoSimples = [
    `MAYaMenu — Cartão de Acesso Digital`,
    ``,
    `Olá! Seu cartão de acesso foi emitido com sucesso.`,
    ``,
    `Estabelecimento: ${nomeSeg}`,
    `Identidade do Estabelecimento: ${dados.identidadeEstabelecimento}`,
    `Modalidade: Avaliação Pro gratuita (${validade} dias, sem cobrança automática)`,
    `Emissão: ${dados.dataEmissaoFormatada}`,
    `Validade: ${validade} dias`,
    ``,
    `SEU CÓDIGO EXCLUSIVO DE ACESSO:`,
    codigo,
    ``,
    `Como entrar em poucos segundos:`,
    `1. Acesse: ${urlAcessoDireto}`,
    `2. Informe apenas o seu código exclusivo (não precisa digitar e-mail ou senha).`,
    `3. Importe seu cardápio com IA (foto ou PDF) ou cadastre seus itens e comece a usar.`,
    ``,
    `Link alternativo para digitar o código: ${urlAcessoManual}`,
    `Precisa de ajuda? Responda este e-mail ou acesse ${urlAjuda} (${EMAIL_SUPORTE_PADRAO}).`,
  ].join("\n");

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; background-color: #f4f8f5; padding: 24px 12px; color: #171717;">
      <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 20px; overflow: hidden; border: 1px solid #d9e8dd;">
        <div style="background: linear-gradient(135deg, #064e24 0%, #087A35 100%); padding: 24px; text-align: center; color: #ffffff;">
          <div style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em;">MAYaMenu</div>
          <div style="font-size: 12px; color: #d1fae5; margin-top: 4px;">Menu Digital Inteligente • Cartão de Acesso Digital</div>
        </div>

        <div style="padding: 24px; line-height: 1.55;">
          <div style="text-align: center; margin-bottom: 18px;">
            <span style="display: inline-block; background: #ecfdf5; border: 1px solid #a7f3d0; color: #06652D; font-size: 12px; font-weight: 700; padding: 4px 12px; border-radius: 999px;">
              Concessão emitida
            </span>
          </div>

          <p style="margin: 0 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #525252; text-align: center;">
            Identidade do Estabelecimento
          </p>
          <p style="margin: 0 0 4px; font-size: 22px; font-weight: 800; font-family: monospace; color: #064e24; text-align: center;">
            ${escaparHtml(dados.identidadeEstabelecimento)}
          </p>
          <p style="margin: 0 0 18px; font-size: 17px; font-weight: 700; color: #0f172a; text-align: center;">
            ${escaparHtml(nomeSeg)}
          </p>

          <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 16px; padding: 18px; text-align: center; margin-bottom: 20px;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #06652D;">
              Código Exclusivo de Acesso
            </div>
            <div style="font-size: 24px; font-weight: 900; font-family: monospace; letter-spacing: 0.06em; color: #064e24; margin: 8px 0;">
              ${escaparHtml(codigo)}
            </div>
            <div style="font-size: 12px; color: #334155;">
              Emissão: <strong>${escaparHtml(dados.dataEmissaoFormatada)}</strong> • Validade: <strong>${validade} dias</strong>
            </div>
          </div>

          <div style="text-align: center; margin: 22px 0;">
            <a href="${escaparHtml(urlAcessoDireto)}" style="display: inline-block; background: #087A35; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 13px 26px; border-radius: 999px;">
              Entrar no MAYaMenu com meu código &rarr;
            </a>
          </div>

          <p style="font-size: 13px; color: #334155; margin: 0 0 12px;">
            O seu <strong>cartão personalizado em PNG</strong> segue em anexo neste e-mail, pronto para salvar no celular ou imprimir. Ao abrir o link acima (ou escanear o QR Code do cartão), basta informar <strong>apenas o seu código exclusivo</strong> — sem precisar digitar e-mail ou senha. Em seguida, você já pode importar seu cardápio com IA (foto ou PDF) e colocar no ar em poucos minutos.
          </p>

          <p style="font-size: 12px; color: #64748b; margin: 16px 0 0; border-top: 1px solid #e2e8f0; padding-top: 14px;">
            Dúvidas ou dificuldade no acesso? Acesse nossa central de ajuda com IA em
            <a href="${escaparHtml(urlAjuda)}" style="color: #087A35; font-weight: 700;">${escaparHtml(urlAjuda)}</a>
            ou responda para <strong>${EMAIL_SUPORTE_PADRAO}</strong>.
          </p>
        </div>
      </div>
    </div>
  `.trim();

  return { assunto, textoSimples, html, urlAcessoDireto };
}

export async function enviarEmailCartaoAcesso(
  dados: DadosEmailCartaoAcesso,
  deps?: {
    config?: AcsEmailConfig | null;
    fetchFn?: typeof fetch;
  }
): Promise<ResultadoEnvioEmailAcs> {
  const { assunto, textoSimples, html } = montarConteudoEmailCartaoAcesso(dados);
  const nomeSeg = dados.nomeEstabelecimento.replace(/[\r\n\t]+/g, " ").trim().slice(0, 120);

  return enviarEmailViaAcs(
    {
      para: [{ address: dados.emailDestino.trim().toLowerCase(), displayName: nomeSeg }],
      responderPara: { address: EMAIL_SUPORTE_PADRAO, displayName: "Suporte MAYaMenu" },
      assunto,
      textoSimples,
      html,
      ...(dados.anexoCartaoPng
        ? {
            anexos: [
              {
                nome: dados.anexoCartaoPng.nome,
                tipoConteudo: "image/png",
                conteudoBase64: dados.anexoCartaoPng.conteudoBase64,
              },
            ],
          }
        : {}),
    },
    deps
  );
}
