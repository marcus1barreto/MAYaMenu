// src/lib/cartao-imagem.ts
// Gerador server-side do Cartão de Acesso Personalizado MAYaMenu em PNG (padrão e alta resolução).
// Usa next/og (ImageResponse / Satori + Resvg WASM) com fontes TTF embutidas no projeto
// (src/assets/fonts/Liberation*.ttf), garantindo renderização nítida em Linux/Cloud Run
// mesmo sem fontes de sistema instaladas (zero caracteres "□□□").

import fs from "node:fs";
import path from "node:path";
import React from "react";
import { ImageResponse } from "next/og";
import QRCode from "qrcode";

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

interface FontesEmbutidas {
  sansRegular: Buffer;
  sansBold: Buffer;
  monoBold: Buffer;
}

let cacheFontes: FontesEmbutidas | null = null;

function carregarFontesEmbutidas(): FontesEmbutidas {
  if (cacheFontes) return cacheFontes;

  const baseDir = path.join(process.cwd(), "src", "assets", "fonts");
  cacheFontes = {
    sansRegular: fs.readFileSync(path.join(baseDir, "LiberationSans-Regular.ttf")),
    sansBold: fs.readFileSync(path.join(baseDir, "LiberationSans-Bold.ttf")),
    monoBold: fs.readFileSync(path.join(baseDir, "LiberationMono-Bold.ttf")),
  };
  return cacheFontes;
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
      atual =
        palavra.length > maxCharsPorLinha
          ? `${palavra.slice(0, maxCharsPorLinha - 1)}…`
          : palavra;
    } else {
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

  const fontSans = "Liberation Sans, DejaVu Sans, Arial, Helvetica, sans-serif";
  const fontMono = "Liberation Mono, DejaVu Sans Mono, Courier New, monospace";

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

  <rect width="900" height="1200" fill="#eef5f0" />

  <g clip-path="url(#cardClip)">
    <rect x="24" y="24" width="852" height="1152" fill="#ffffff" />
    <rect x="24" y="24" width="852" height="296" fill="url(#bgHeader)" />

    <g transform="translate(64, 72) scale(0.76)" fill="#ffffff">
      <circle cx="64" cy="18" r="7" />
      <path d="M24 68c0-23 18-42 40-42s40 19 40 42H24Z" />
      <rect x="15" y="77" width="98" height="12" rx="6" />
    </g>

    <text x="178" y="132" font-family="${fontSans}" font-size="44" font-weight="800" fill="#ffffff" letter-spacing="-0.5">MAYaMenu</text>
    <text x="180" y="166" font-family="${fontSans}" font-size="21" font-weight="500" fill="#d1fae5">Menu Digital Inteligente</text>

    <rect x="544" y="88" width="292" height="58" rx="29" fill="url(#pillGreen)" stroke="#86efac" stroke-opacity="0.45" stroke-width="2" />
    <circle cx="576" cy="117" r="14" fill="#ffffff" />
    <path d="M569 117 L574 122 L584 111" fill="none" stroke="#087A35" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
    <text x="600" y="123" font-family="${fontSans}" font-size="19" font-weight="700" fill="#ffffff">${escaparXml(statusBadge)}</text>

    <path d="M24 252 C 250 326, 560 206, 876 268 L 876 340 L 24 340 Z" fill="#52be4f" fill-opacity="0.45" />
    <path d="M24 276 C 280 342, 600 226, 876 290 L 876 340 L 24 340 Z" fill="#ffffff" />

    <text x="64" y="388" font-family="${fontSans}" font-size="18" font-weight="700" fill="#525252" letter-spacing="1.2">IDENTIDADE DO ESTABELECIMENTO</text>
    <text x="64" y="442" font-family="${fontMono}" font-size="42" font-weight="800" fill="#064e24">${escaparXml(identidade)}</text>

    ${blocoNomeSvg}

    <rect x="64" y="${planoY}" width="${planoLargura}" height="44" rx="22" fill="#087A35" />
    <text x="${64 + planoLargura / 2}" y="${planoY + 29}" text-anchor="middle" font-family="${fontSans}" font-size="19" font-weight="700" fill="#ffffff">${escaparXml(plano)}</text>

    <rect x="546" y="352" width="290" height="290" rx="28" fill="#ffffff" stroke="#d1e7d7" stroke-width="3" />
    <svg x="562" y="368" width="258" height="258" viewBox="${escaparXml(qrViewBox)}">
      ${qrInner}
    </svg>
    <text x="691" y="672" text-anchor="middle" font-family="${fontSans}" font-size="16" font-weight="700" fill="#06652D">Aponte a câmera para acessar</text>

    <line x1="64" y1="712" x2="836" y2="712" stroke="#dcece0" stroke-width="2" />

    <text x="256" y="758" text-anchor="middle" font-family="${fontSans}" font-size="18" font-weight="700" fill="#525252" letter-spacing="1">EMISSÃO</text>
    <text x="256" y="798" text-anchor="middle" font-family="${fontMono}" font-size="30" font-weight="800" fill="#0f172a">${escaparXml(emissao)}</text>

    <line x1="450" y1="734" x2="450" y2="812" stroke="#dcece0" stroke-width="2" />

    <text x="644" y="758" text-anchor="middle" font-family="${fontSans}" font-size="18" font-weight="700" fill="#525252" letter-spacing="1">VALIDADE</text>
    <text x="644" y="798" text-anchor="middle" font-family="${fontMono}" font-size="30" font-weight="800" fill="#06652D">${escaparXml(validade)}</text>

    <line x1="64" y1="836" x2="836" y2="836" stroke="#dcece0" stroke-width="2" />

    <rect x="64" y="868" width="772" height="176" rx="28" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="2.5" />
    <text x="450" y="914" text-anchor="middle" font-family="${fontSans}" font-size="19" font-weight="700" fill="#06652D" letter-spacing="1.4">CÓDIGO EXCLUSIVO DE ACESSO</text>
    <text x="450" y="976" text-anchor="middle" font-family="${fontMono}" font-size="48" font-weight="800" fill="#064e24" letter-spacing="2.5">${escaparXml(codigo)}</text>
    <text x="450" y="1020" text-anchor="middle" font-family="${fontSans}" font-size="18" font-weight="600" fill="#334155">Escaneie o QR Code ou digite este código em mayamenu.com.br/acesso</text>

    <path d="M24 1176 L24 1094 C 190 1148, 340 1168, 490 1176 Z" fill="#087A35" fill-opacity="0.22" />
    <path d="M876 1176 L876 1084 C 710 1142, 540 1168, 390 1176 Z" fill="#087A35" fill-opacity="0.32" />
    <path d="M24 1176 L24 1124 C 240 1162, 580 1152, 876 1118 L876 1176 Z" fill="#06652D" />
    <text x="450" y="1158" text-anchor="middle" font-family="${fontSans}" font-size="16" font-weight="700" fill="#ecfdf5">MAYaMenu • Menu Digital Inteligente • MAYaRAnas Sistemas</text>
  </g>

  <rect x="24" y="24" width="852" height="1152" rx="44" ry="44" fill="none" stroke="#b7d9c1" stroke-width="3" />
</svg>
`.trim();
}

/**
 * Renderiza o cartão personalizado em PNG nítido (900x1200 padrão ou 1800x2400 para impressão/brinde)
 * usando fontes TTF embutidas via next/og ImageResponse (independente de fontes do sistema operacional).
 */
export async function gerarPngCartaoPersonalizado(
  dados: DadosCartaoPersonalizado
): Promise<ResultadoPngCartao> {
  const scale = dados.altaResolucao ? 2 : 1;
  const px = (n: number) => Math.round(n * scale);

  const width = px(900);
  const height = px(1200);

  const nome = String(dados.nomeEstabelecimento || "Estabelecimento MAYaMenu").trim();
  const identidade = String(dados.identidadeEstabelecimento || "MY-00000000").trim();
  const codigo = String(dados.codigoExclusivo || "").trim().toUpperCase();
  const emissao = String(dados.dataEmissaoFormatada || "—").trim();
  const validade = String(dados.validadeLabel || "30 dias").trim();
  const plano = String(dados.planoNome || "Plano Pro • 30 dias").trim();
  const statusBadge = String(dados.statusBadge || "Concessão emitida").trim();

  const linhasNome = quebrarTextoEmLinhas(nome, 21, 2);
  const tamanhoFonteNome = linhasNome.length > 1 || nome.length > 18 ? 30 : 35;

  const qrDataUrl = await QRCode.toDataURL(dados.urlAcesso, {
    width: px(258),
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });

  const fontes = carregarFontesEmbutidas();
  const h = React.createElement;

  const elementoCartao = h(
    "div",
    {
      style: {
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: "#eef5f0",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: `${px(24)}px`,
        fontFamily: "Liberation Sans",
      },
    },
    h(
      "div",
      {
        style: {
          width: `${px(852)}px`,
          height: `${px(1152)}px`,
          backgroundColor: "#ffffff",
          borderRadius: `${px(44)}px`,
          border: `${px(3)}px solid #b7d9c1`,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          position: "relative",
        },
      },
      // Cabeçalho Verde Institucional
      h(
        "div",
        {
          style: {
            width: "100%",
            height: `${px(278)}px`,
            backgroundImage:
              "linear-gradient(135deg, #053f1d 0%, #087A35 55%, #0a8c3e 100%)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            position: "relative",
            padding: `${px(46)}px ${px(40)}px 0 ${px(40)}px`,
          },
        },
        // Linha superior: Cloche + Marca + Pill
        h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
            },
          },
          // Esquerda: Cloche + Nome da Marca
          h(
            "div",
            {
              style: {
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: `${px(18)}px`,
              },
            },
            h(
              "svg",
              {
                width: px(92),
                height: px(74),
                viewBox: "0 0 128 100",
                fill: "#ffffff",
              },
              h("circle", { cx: "64", cy: "18", r: "7" }),
              h("path", { d: "M24 68c0-23 18-42 40-42s40 19 40 42H24Z" }),
              h("rect", { x: "15", y: "77", width: "98", height: "12", rx: "6" })
            ),
            h(
              "div",
              {
                style: {
                  display: "flex",
                  flexDirection: "column",
                },
              },
              h(
                "div",
                {
                  style: {
                    fontSize: `${px(44)}px`,
                    fontWeight: 700,
                    color: "#ffffff",
                    letterSpacing: `${px(-0.5)}px`,
                    lineHeight: 1.05,
                  },
                },
                "MAYaMenu"
              ),
              h(
                "div",
                {
                  style: {
                    fontSize: `${px(20)}px`,
                    fontWeight: 400,
                    color: "#d1fae5",
                    marginTop: `${px(4)}px`,
                  },
                },
                "Menu Digital Inteligente"
              )
            )
          ),
          // Direita: Pill Concessão Emitida
          h(
            "div",
            {
              style: {
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: `${px(12)}px`,
                backgroundImage:
                  "linear-gradient(90deg, #199646 0%, #2bb858 100%)",
                border: `${px(2)}px solid rgba(134, 239, 172, 0.48)`,
                borderRadius: `${px(30)}px`,
                padding: `${px(12)}px ${px(22)}px`,
              },
            },
            h(
              "div",
              {
                style: {
                  width: `${px(28)}px`,
                  height: `${px(28)}px`,
                  borderRadius: `${px(14)}px`,
                  backgroundColor: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                },
              },
              h(
                "svg",
                {
                  width: px(18),
                  height: px(18),
                  viewBox: "0 0 24 24",
                  fill: "none",
                },
                h("path", {
                  d: "M5 13 L10 18 L19 7",
                  stroke: "#087A35",
                  strokeWidth: "3.5",
                  strokeLinecap: "round",
                  strokeLinejoin: "round",
                })
              )
            ),
            h(
              "div",
              {
                style: {
                  fontSize: `${px(19)}px`,
                  fontWeight: 700,
                  color: "#ffffff",
                },
              },
              statusBadge
            )
          )
        ),
        // Onda orgânica de transição na base do cabeçalho
        h(
          "svg",
          {
            width: px(852),
            height: px(76),
            viewBox: "0 0 852 76",
            style: {
              position: "absolute",
              bottom: 0,
              left: 0,
            },
          },
          h("path", {
            d: "M0 16 C 226 84, 536 -24, 852 32 L 852 76 L 0 76 Z",
            fill: "#52be4f",
            fillOpacity: "0.45",
          }),
          h("path", {
            d: "M0 36 C 256 96, 576 -6, 852 50 L 852 76 L 0 76 Z",
            fill: "#ffffff",
          })
        )
      ),
      // Corpo Principal (Identidade + Nome + Plano | QR Code)
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "flex-start",
            padding: `${px(32)}px ${px(40)}px ${px(24)}px ${px(40)}px`,
            width: "100%",
          },
        },
        // Coluna Esquerda
        h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              width: `${px(446)}px`,
              paddingTop: `${px(14)}px`,
            },
          },
          h(
            "div",
            {
              style: {
                fontSize: `${px(17)}px`,
                fontWeight: 700,
                color: "#525252",
                letterSpacing: `${px(1.2)}px`,
              },
            },
            "IDENTIDADE DO ESTABELECIMENTO"
          ),
          h(
            "div",
            {
              style: {
                fontFamily: "Liberation Mono",
                fontSize: `${px(42)}px`,
                fontWeight: 700,
                color: "#064e24",
                marginTop: `${px(10)}px`,
                lineHeight: 1.1,
              },
            },
            identidade
          ),
          h(
            "div",
            {
              style: {
                display: "flex",
                flexDirection: "column",
                marginTop: `${px(18)}px`,
                gap: `${px(4)}px`,
              },
            },
            ...linhasNome.map((linha, idx) =>
              h(
                "div",
                {
                  key: `nome-${idx}`,
                  style: {
                    fontSize: `${px(tamanhoFonteNome)}px`,
                    fontWeight: 700,
                    color: "#0f172a",
                    lineHeight: 1.18,
                  },
                },
                linha
              )
            )
          ),
          h(
            "div",
            {
              style: {
                display: "flex",
                marginTop: `${px(22)}px`,
              },
            },
            h(
              "div",
              {
                style: {
                  backgroundColor: "#087A35",
                  color: "#ffffff",
                  fontSize: `${px(19)}px`,
                  fontWeight: 700,
                  borderRadius: `${px(24)}px`,
                  padding: `${px(11)}px ${px(24)}px`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                },
              },
              plano
            )
          )
        ),
        // Coluna Direita: QR Code
        h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              width: `${px(292)}px`,
            },
          },
          h(
            "div",
            {
              style: {
                width: `${px(290)}px`,
                height: `${px(290)}px`,
                borderRadius: `${px(28)}px`,
                border: `${px(3)}px solid #d1e7d7`,
                backgroundColor: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: `${px(14)}px`,
              },
            },
            h("img", {
              src: qrDataUrl,
              width: px(258),
              height: px(258),
              style: {
                width: `${px(258)}px`,
                height: `${px(258)}px`,
              },
            })
          ),
          h(
            "div",
            {
              style: {
                fontSize: `${px(16)}px`,
                fontWeight: 700,
                color: "#06652D",
                marginTop: `${px(12)}px`,
                textAlign: "center",
              },
            },
            "Aponte a câmera para acessar"
          )
        )
      ),
      // Bloco Emissão / Validade
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            marginLeft: `${px(40)}px`,
            marginRight: `${px(40)}px`,
            borderTop: `${px(2)}px solid #dcece0`,
            borderBottom: `${px(2)}px solid #dcece0`,
            paddingTop: `${px(22)}px`,
            paddingBottom: `${px(22)}px`,
          },
        },
        h(
          "div",
          {
            style: {
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              borderRight: `${px(2)}px solid #dcece0`,
            },
          },
          h(
            "div",
            {
              style: {
                fontSize: `${px(17)}px`,
                fontWeight: 700,
                color: "#525252",
                letterSpacing: `${px(1.2)}px`,
              },
            },
            "EMISSÃO"
          ),
          h(
            "div",
            {
              style: {
                fontFamily: "Liberation Mono",
                fontSize: `${px(30)}px`,
                fontWeight: 700,
                color: "#0f172a",
                marginTop: `${px(8)}px`,
              },
            },
            emissao
          )
        ),
        h(
          "div",
          {
            style: {
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            },
          },
          h(
            "div",
            {
              style: {
                fontSize: `${px(17)}px`,
                fontWeight: 700,
                color: "#525252",
                letterSpacing: `${px(1.2)}px`,
              },
            },
            "VALIDADE"
          ),
          h(
            "div",
            {
              style: {
                fontFamily: "Liberation Mono",
                fontSize: `${px(30)}px`,
                fontWeight: 700,
                color: "#06652D",
                marginTop: `${px(8)}px`,
              },
            },
            validade
          )
        )
      ),
      // Caixa de Código Exclusivo
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            marginTop: `${px(30)}px`,
            marginLeft: `${px(40)}px`,
            marginRight: `${px(40)}px`,
            padding: `${px(26)}px ${px(28)}px`,
            borderRadius: `${px(28)}px`,
            backgroundColor: "#ecfdf5",
            border: `${px(2.5)}px solid #a7f3d0`,
          },
        },
        h(
          "div",
          {
            style: {
              fontSize: `${px(19)}px`,
              fontWeight: 700,
              color: "#06652D",
              letterSpacing: `${px(1.4)}px`,
            },
          },
          "CÓDIGO EXCLUSIVO DE ACESSO"
        ),
        h(
          "div",
          {
            style: {
              fontFamily: "Liberation Mono",
              fontSize: `${px(48)}px`,
              fontWeight: 700,
              color: "#064e24",
              letterSpacing: `${px(2.5)}px`,
              marginTop: `${px(12)}px`,
              marginBottom: `${px(10)}px`,
            },
          },
          codigo
        ),
        h(
          "div",
          {
            style: {
              fontSize: `${px(18)}px`,
              fontWeight: 400,
              color: "#334155",
              textAlign: "center",
            },
          },
          "Escaneie o QR Code ou digite este código em mayamenu.com.br/acesso"
        )
      ),
      // Rodapé com Ondas Verdes Discretas
      h(
        "div",
        {
          style: {
            position: "absolute",
            bottom: 0,
            left: 0,
            width: `${px(852)}px`,
            height: `${px(84)}px`,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
          },
        },
        h(
          "svg",
          {
            width: px(852),
            height: px(84),
            viewBox: "0 0 852 84",
            style: {
              position: "absolute",
              bottom: 0,
              left: 0,
            },
          },
          h("path", {
            d: "M0 84 L0 8 C 166 58, 316 76, 466 84 Z",
            fill: "#087A35",
            fillOpacity: "0.22",
          }),
          h("path", {
            d: "M852 84 L852 0 C 686 54, 516 76, 366 84 Z",
            fill: "#087A35",
            fillOpacity: "0.32",
          }),
          h("path", {
            d: "M0 84 L0 36 C 216 72, 556 62, 852 30 L852 84 Z",
            fill: "#06652D",
          })
        ),
        h(
          "div",
          {
            style: {
              position: "relative",
              fontSize: `${px(15)}px`,
              fontWeight: 700,
              color: "#ecfdf5",
              marginBottom: `${px(12)}px`,
            },
          },
          "MAYaMenu • Menu Digital Inteligente • MAYaRAnas Sistemas"
        )
      )
    )
  );

  const imgResponse = new ImageResponse(elementoCartao, {
    width,
    height,
    fonts: [
      {
        name: "Liberation Sans",
        data: fontes.sansRegular,
        weight: 400,
        style: "normal",
      },
      {
        name: "Liberation Sans",
        data: fontes.sansBold,
        weight: 700,
        style: "normal",
      },
      {
        name: "Liberation Mono",
        data: fontes.monoBold,
        weight: 700,
        style: "normal",
      },
    ],
  });

  const arrayBuffer = await imgResponse.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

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
