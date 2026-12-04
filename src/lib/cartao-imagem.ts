// src/lib/cartao-imagem.ts
// Gerador server-side do Cartão de Acesso Personalizado MAYaMenu em PNG (padrão e alta resolução).
// Mantém a identidade visual verde (#064e24 / #087A35 / #52be4f) alinhada a /belo-banner.png
// com QR Code vetorial real de alto contraste e proteção contra overflow de nomes longos.

import QRCode from "qrcode";
import sharp from "sharp";

export interface DadosCartaoPersonalizado {
  nomeEstabelecimento: string;
  identidadeEstabelecimento: string;
  codigoExclusivo: string;
  urlAcesso: string;
  dataEmissaoFormatada: string;
  validadeLabel?: string;
  planoNome?: string;
  statusBadge?: string;
  altaResolucao?: boolean;
}

export interface ResultadoPngCartao {
  buffer: Buffer;
  contentType: "image/png";
  filename: string;
  width: number;
  height: number;
}

function escaparXml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Quebra nomes longos de estabelecimentos em até `maxLinhas` respeitando `maxCharsPorLinha`,
 * evitando sobreposição sobre o QR Code ou estouro das bordas do cartão.
 */
export function quebrarTextoEmLinhas(
  texto: string,
  maxCharsPorLinha = 22,
  maxLinhas = 2
): string[] {
  const limpo = String(texto || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!limpo) return ["Estabelecimento MAYaMenu"];

  const palavras = limpo.split(" ");
  const linhas: string[] = [];
  let atual = "";

  for (const palavra of palavras) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (tentativa.length <= maxCharsPorLinha) {
      atual = tentativa;
      continue;
    }

    if (atual) {
      linhas.push(atual);
      if (linhas.length >= maxLinhas) {
        const ultima = linhas[maxLinhas - 1];
        linhas[maxLinhas - 1] =
          ultima.length >= maxCharsPorLinha
            ? `${ultima.slice(0, maxCharsPorLinha - 1).trimEnd()}…`
            : `${ultima}…`;
        return linhas;
      }
      atual = palavra.length > maxCharsPorLinha ? `${palavra.slice(0, maxCharsPorLinha - 1)}…` : palavra;
    } else {
      // Palavra única mais longa que o limite
      linhas.push(`${palavra.slice(0, maxCharsPorLinha - 1)}…`);
      if (linhas.length >= maxLinhas) return linhas;
      atual = "";
    }
  }

  if (atual && linhas.length < maxLinhas) {
    linhas.push(atual);
  }

  return linhas.length > 0 ? linhas : ["Estabelecimento MAYaMenu"];
}

async function extrairQrInterno(
  urlAcesso: string
): Promise<{ viewBox: string; innerSvg: string }> {
  const markup = await QRCode.toString(urlAcesso, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });

  const vbMatch = markup.match(/viewBox="([^"]+)"/i);
  const viewBox = vbMatch?.[1] || "0 0 37 37";
  const innerSvg = markup
    .replace(/^<svg[^>]*>/i, "")
    .replace(/<\/svg>\s*$/i, "");

  return { viewBox, innerSvg };
}

/**
 * Monta o SVG vetorial fiel ao cartão verde MAYaMenu (900x1200 lógico).
 */
export async function gerarSvgCartaoPersonalizado(
  dados: DadosCartaoPersonalizado
): Promise<string> {
  const nome = String(dados.nomeEstabelecimento || "Estabelecimento MAYaMenu").trim();
  const identidade = String(dados.identidadeEstabelecimento || "MY-00000000").trim();
  const codigo = String(dados.codigoExclusivo || "").trim().toUpperCase();
  const emissao = String(dados.dataEmissaoFormatada || "—").trim();
  const validade = String(dados.validadeLabel || "30 dias").trim();
  const plano = String(dados.planoNome || "Plano Pro • 30 dias").trim();
  const statusBadge = String(dados.statusBadge || "Concessão emitida").trim();

  const linhasNome = quebrarTextoEmLinhas(nome, 21, 2);
  const tamanhoFonteNome = linhasNome.length > 1 || nome.length > 18 ? 30 : 35;

  const { viewBox: qrViewBox, innerSvg: qrInner } = await extrairQrInterno(
    dados.urlAcesso
  );

  const fontSans = "DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif";
  const fontMono = "DejaVu Sans Mono, Liberation Mono, Courier New, monospace";

  const blocoNomeSvg = linhasNome
    .map(
      (linha, idx) =>
        `<text x="64" y="${498 + idx * (tamanhoFonteNome + 8)}" font-family="${fontSans}" font-size="${tamanhoFonteNome}" font-weight="700" fill="#0f172a">${escaparXml(linha)}</text>`
    )
    .join("");

  const planoY = linhasNome.length > 1 ? 560 : 532;
  const planoLargura = Math.min(340, Math.max(176, plano.length * 11 + 48));

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">
  <defs>
    <linearGradient id="bgHeader" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#053f1d" />
      <stop offset="55%" stop-color="#087A35" />
      <stop offset="100%" stop-color="#0a8c3e" />
    </linearGradient>
    <linearGradient id="pillGreen" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#199646" />
      <stop offset="100%" stop-color="#2bb858" />
    </linearGradient>
    <clipPath id="cardClip">
      <rect x="24" y="24" width="852" height="1152" rx="44" ry="44" />
    </clipPath>
  </defs>

  <!-- Fundo suave externo para borda limpa -->
  <rect width="900" height="1200" fill="#eef5f0" />

  <!-- Cartão Principal -->
  <g clip-path="url(#cardClip)">
    <rect x="24" y="24" width="852" height="1152" fill="#ffffff" />

    <!-- Cabeçalho Verde Institucional -->
    <rect x="24" y="24" width="852" height="296" fill="url(#bgHeader)" />

    <!-- Cloche Oficial Branco -->
    <g transform="translate(64, 72) scale(0.76)" fill="#ffffff">
      <circle cx="64" cy="18" r="7" />
      <path d="M24 68c0-23 18-42 40-42s40 19 40 42H24Z" />
      <rect x="15" y="77" width="98" height="12" rx="6" />
    </g>

    <!-- Marca MAYaMenu -->
    <text x="178" y="132" font-family="${fontSans}" font-size="44" font-weight="800" fill="#ffffff" letter-spacing="-0.5">MAYaMenu</text>
    <text x="180" y="166" font-family="${fontSans}" font-size="21" font-weight="500" fill="#d1fae5">Menu Digital Inteligente</text>

    <!-- Pill Concessão Emitida -->
    <rect x="544" y="88" width="292" height="58" rx="29" fill="url(#pillGreen)" stroke="#86efac" stroke-opacity="0.45" stroke-width="2" />
    <circle cx="576" cy="117" r="14" fill="#ffffff" />
    <path d="M569 117 L574 122 L584 111" fill="none" stroke="#087A35" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
    <text x="600" y="123" font-family="${fontSans}" font-size="19" font-weight="700" fill="#ffffff">${escaparXml(statusBadge)}</text>

    <!-- Onda dupla orgânica de transição -->
    <path d="M24 252 C 250 326, 560 206, 876 268 L 876 340 L 24 340 Z" fill="#52be4f" fill-opacity="0.45" />
    <path d="M24 276 C 280 342, 600 226, 876 290 L 876 340 L 24 340 Z" fill="#ffffff" />

    <!-- Bloco Esquerdo: Identidade + Nome do Estabelecimento + Plano -->
    <text x="64" y="388" font-family="${fontSans}" font-size="18" font-weight="700" fill="#525252" letter-spacing="1.2">IDENTIDADE DO ESTABELECIMENTO</text>
    <text x="64" y="442" font-family="${fontMono}" font-size="42" font-weight="800" fill="#064e24">${escaparXml(identidade)}</text>

    ${blocoNomeSvg}

    <rect x="64" y="${planoY}" width="${planoLargura}" height="44" rx="22" fill="#087A35" />
    <text x="${64 + planoLargura / 2}" y="${planoY + 29}" text-anchor="middle" font-family="${fontSans}" font-size="19" font-weight="700" fill="#ffffff">${escaparXml(plano)}</text>

    <!-- Bloco Direito: QR Code Vetorial Real de Alto Contraste -->
    <rect x="546" y="352" width="290" height="290" rx="28" fill="#ffffff" stroke="#d1e7d7" stroke-width="3" />
    <svg x="562" y="368" width="258" height="258" viewBox="${escaparXml(qrViewBox)}">
      ${qrInner}
    </svg>
    <text x="691" y="672" text-anchor="middle" font-family="${fontSans}" font-size="16" font-weight="700" fill="#06652D">Aponte a câmera para acessar</text>

    <!-- Divisor Horizontal + Emissão / Validade -->
    <line x1="64" y1="712" x2="836" y2="712" stroke="#dcece0" stroke-width="2" />

    <text x="256" y="758" text-anchor="middle" font-family="${fontSans}" font-size="18" font-weight="700" fill="#525252" letter-spacing="1">EMISSÃO</text>
    <text x="256" y="798" text-anchor="middle" font-family="${fontMono}" font-size="30" font-weight="800" fill="#0f172a">${escaparXml(emissao)}</text>

    <line x1="450" y1="734" x2="450" y2="812" stroke="#dcece0" stroke-width="2" />

    <text x="644" y="758" text-anchor="middle" font-family="${fontSans}" font-size="18" font-weight="700" fill="#525252" letter-spacing="1">VALIDADE</text>
    <text x="644" y="798" text-anchor="middle" font-family="${fontMono}" font-size="30" font-weight="800" fill="#06652D">${escaparXml(validade)}</text>

    <line x1="64" y1="836" x2="836" y2="836" stroke="#dcece0" stroke-width="2" />

    <!-- Caixa de Código Exclusivo -->
    <rect x="64" y="868" width="772" height="176" rx="28" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="2.5" />
    <text x="450" y="914" text-anchor="middle" font-family="${fontSans}" font-size="19" font-weight="700" fill="#06652D" letter-spacing="1.4">CÓDIGO EXCLUSIVO DE ACESSO</text>
    <text x="450" y="976" text-anchor="middle" font-family="${fontMono}" font-size="48" font-weight="800" fill="#064e24" letter-spacing="2.5">${escaparXml(codigo)}</text>
    <text x="450" y="1020" text-anchor="middle" font-family="${fontSans}" font-size="18" font-weight="600" fill="#334155">Escaneie o QR Code ou digite este código em mayamenu.com.br/acesso</text>

    <!-- Rodapé com Ondas Verdes Discretas -->
    <path d="M24 1176 L24 1094 C 190 1148, 340 1168, 490 1176 Z" fill="#087A35" fill-opacity="0.22" />
    <path d="M876 1176 L876 1084 C 710 1142, 540 1168, 390 1176 Z" fill="#087A35" fill-opacity="0.32" />
    <path d="M24 1176 L24 1124 C 240 1162, 580 1152, 876 1118 L876 1176 Z" fill="#06652D" />
    <text x="450" y="1158" text-anchor="middle" font-family="${fontSans}" font-size="16" font-weight="700" fill="#ecfdf5">MAYaMenu • Menu Digital Inteligente • MAYaRAnas Sistemas</text>
  </g>

  <!-- Borda externa suave do cartão -->
  <rect x="24" y="24" width="852" height="1152" rx="44" ry="44" fill="none" stroke="#b7d9c1" stroke-width="3" />
</svg>
`.trim();
}

/**
 * Renderiza o cartão personalizado em PNG nítido (900x1200 padrão ou 1800x2400 para impressão/brinde).
 */
export async function gerarPngCartaoPersonalizado(
  dados: DadosCartaoPersonalizado
): Promise<ResultadoPngCartao> {
  const width = dados.altaResolucao ? 1800 : 900;
  const height = dados.altaResolucao ? 2400 : 1200;
  const density = dados.altaResolucao ? 288 : 144;

  const svg = await gerarSvgCartaoPersonalizado(dados);
  const buffer = await sharp(Buffer.from(svg, "utf8"), { density })
    .resize(width, height)
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();

  const idSeguro = String(dados.identidadeEstabelecimento || "cartao")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 24);
  const sufixo = dados.altaResolucao ? "-impressao" : "";

  return {
    buffer,
    contentType: "image/png",
    filename: `cartao-acesso-mayamenu-${idSeguro || "digital"}${sufixo}.png`,
    width,
    height,
  };
}
