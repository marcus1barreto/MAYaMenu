// src/lib/self-service-engine.ts
// Motor puro de Self-Service no frontend (espelha functions/selfServiceEngine.js).

import type {
  ConfigSelfService,
  ModalidadeSelfService,
  TaraRecipienteSelfService,
} from "@/types";

export const MODALIDADES_SELF_SERVICE: ModalidadeSelfService[] = [
  "peso",
  "preco_fixo",
  "unidade",
];

function sanitizarPreco(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(9999.99, Math.round(num * 100) / 100);
}

function normalizarTaras(rawList: unknown): TaraRecipienteSelfService[] {
  if (!Array.isArray(rawList)) return [];
  const vistas = new Set<string>();
  const res: TaraRecipienteSelfService[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<TaraRecipienteSelfService>;
    const nome = String(obj.nome || "").trim().slice(0, 60);
    if (!nome) continue;
    const idRaw = String(obj.id || nome)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_")
      .slice(0, 40);
    const id = idRaw || `tara_${res.length + 1}`;
    if (vistas.has(id)) continue;
    const taraNum = Number(obj.taraGramas);
    const taraGramas =
      Number.isFinite(taraNum) && taraNum >= 0
        ? Math.min(2000, Math.round(taraNum))
        : 0;
    vistas.add(id);
    res.push({ id, nome, taraGramas });
    if (res.length >= 20) break;
  }
  return res;
}

export function normalizarConfigSelfService(
  raw?: Partial<ConfigSelfService> | null
): ConfigSelfService {
  const obj = raw && typeof raw === "object" ? raw : {};
  const modalidadesRaw = Array.isArray(obj.modalidadesAtivas) ? obj.modalidadesAtivas : [];
  const modalidadesSet = new Set<ModalidadeSelfService>();
  for (const m of modalidadesRaw) {
    const limpa = String(m || "").trim() as ModalidadeSelfService;
    if (MODALIDADES_SELF_SERVICE.includes(limpa)) {
      modalidadesSet.add(limpa);
    }
  }
  const modalidadesAtivas = MODALIDADES_SELF_SERVICE.filter((m) => modalidadesSet.has(m));
  const desc =
    typeof obj.descricaoBuffet === "string"
      ? obj.descricaoBuffet.trim().slice(0, 300)
      : "";

  return {
    ativo: obj.ativo === true,
    modalidadesAtivas,
    precoKg: sanitizarPreco(obj.precoKg),
    precoFixo: sanitizarPreco(obj.precoFixo),
    precoUnidade: sanitizarPreco(obj.precoUnidade),
    ...(desc ? { descricaoBuffet: desc } : {}),
    tarasRecipientes: normalizarTaras(obj.tarasRecipientes),
    permitirComplementosMenu: obj.permitirComplementosMenu !== false,
  };
}

export interface PreviewCalculoSelfService {
  valido: boolean;
  erro?: string;
  pesoLiquidoG?: number;
  taraG?: number;
  taraRecipienteNome?: string;
  valorCentavos: number;
  valorReais: number;
  nomeItem: string;
  quantidade: number;
}

export function calcularPreviewSelfService(
  configBruta: ConfigSelfService,
  input: {
    modalidade: ModalidadeSelfService;
    pesoBrutoG?: number;
    taraG?: number;
    taraRecipienteId?: string;
    quantidade?: number;
  }
): PreviewCalculoSelfService {
  const config = normalizarConfigSelfService(configBruta);
  const invalido = (erro: string): PreviewCalculoSelfService => ({
    valido: false,
    erro,
    valorCentavos: 0,
    valorReais: 0,
    nomeItem: "",
    quantidade: 1,
  });

  if (!config.ativo) return invalido("Self-service inativo.");
  if (!config.modalidadesAtivas.includes(input.modalidade)) {
    return invalido("Modalidade não habilitada.");
  }

  if (input.modalidade === "peso") {
    const precoKgCentavos = Math.round(config.precoKg * 100);
    if (precoKgCentavos <= 0) return invalido("Configure o preço por kg.");
    const pesoBruto = Number(input.pesoBrutoG);
    if (!Number.isInteger(pesoBruto) || pesoBruto < 1 || pesoBruto > 50000) {
      return invalido("Informe o peso bruto em gramas (1g a 50.000g).");
    }

    let taraG = 0;
    let taraRecipienteNome: string | undefined;
    if (input.taraRecipienteId) {
      const recip = config.tarasRecipientes.find((t) => t.id === input.taraRecipienteId);
      if (!recip) return invalido("Recipiente de tara inválido.");
      taraG = recip.taraGramas;
      taraRecipienteNome = recip.nome;
    } else if (input.taraG !== undefined) {
      const tNum = Number(input.taraG);
      if (!Number.isInteger(tNum) || tNum < 0 || tNum > 2000) {
        return invalido("Tara deve ser entre 0g e 2.000g.");
      }
      taraG = tNum;
    }

    const pesoLiquidoG = pesoBruto - taraG;
    if (pesoLiquidoG <= 0) {
      return invalido("Peso líquido deve ser maior que zero.");
    }

    const valorCentavos = Math.round((pesoLiquidoG * precoKgCentavos) / 1000);
    if (valorCentavos <= 0) {
      return invalido("Valor resultante deve ser maior que zero.");
    }

    return {
      valido: true,
      pesoLiquidoG,
      taraG,
      taraRecipienteNome,
      valorCentavos,
      valorReais: Number((valorCentavos / 100).toFixed(2)),
      nomeItem: `Self-Service por Peso (${pesoLiquidoG}g)`,
      quantidade: 1,
    };
  }

  const qtd = input.quantidade ?? 1;
  if (input.modalidade === "preco_fixo") {
    const precoCentavos = Math.round(config.precoFixo * 100);
    if (precoCentavos <= 0) return invalido("Configure o preço fixo.");
    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 50) {
      return invalido("Quantidade entre 1 e 50.");
    }
    const valorCentavos = precoCentavos * qtd;
    return {
      valido: true,
      valorCentavos,
      valorReais: Number((valorCentavos / 100).toFixed(2)),
      nomeItem: "Self-Service Preço Fixo",
      quantidade: qtd,
    };
  }

  const precoCentavos = Math.round(config.precoUnidade * 100);
  if (precoCentavos <= 0) return invalido("Configure o preço por unidade.");
  if (!Number.isInteger(qtd) || qtd < 1 || qtd > 99) {
    return invalido("Quantidade entre 1 e 99.");
  }
  const valorCentavos = precoCentavos * qtd;
  return {
    valido: true,
    valorCentavos,
    valorReais: Number((valorCentavos / 100).toFixed(2)),
    nomeItem: "Self-Service por Unidade",
    quantidade: qtd,
  };
}

export function decodificarPrefixoComandaQr(raw: string): {
  valido: boolean;
  restauranteId?: string;
  mesa?: number;
  clienteId?: string;
  expMillis?: number;
  raw?: string;
} {
  const texto = String(raw || "").trim();
  const partes = texto.split(".");
  if (partes.length !== 6 || partes[0] !== "MAYACMD1") {
    return { valido: false };
  }
  const [, restauranteId, mesaRaw, clienteId, expRaw, sig] = partes;
  const mesa = Number(mesaRaw);
  const expMillis = Number(expRaw);
  if (
    !restauranteId ||
    !clienteId ||
    !Number.isInteger(mesa) ||
    mesa < 1 ||
    !Number.isInteger(expMillis) ||
    !/^[a-f0-9]{64}$/i.test(sig)
  ) {
    return { valido: false };
  }
  return {
    valido: true,
    restauranteId,
    mesa,
    clienteId,
    expMillis,
    raw: texto,
  };
}
