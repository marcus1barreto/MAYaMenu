// src/lib/api-server-utils.ts
// Utilitários de servidor para rotas Next.js (/api/*):
// - Extração confiável de IP de cliente (sem confiar no salto esquerdo forjável ou x-real-ip)
// - Hashing consistente de chaves de rate-limit (compatível com Cloud Functions)
// - Rate limiter em memória estritamente limitado (TTL + cap de entradas)

import crypto from "node:crypto";
import net from "node:net";

/**
 * Identifica IPs privados, loopback, link-local ou CGNAT (incluindo IPv4 mapeado em IPv6)
 * para evitar colapsar todos os clientes no IP interno de proxy (Envoy/Cloud Run).
 */
export function ehIpPrivadoOuLocal(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^::ffff:/, "");
  const versao = net.isIP(ip);
  if (versao === 4) {
    const partes = ip.split(".").map(Number);
    if (partes.length !== 4) return true;
    const [a, b] = partes;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (versao === 6) {
    if (ip === "::1" || ip === "::") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:")) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Extrai o IP confiável do cliente a partir da cadeia X-Forwarded-For da borda gerenciada
 * (Google Front End / Cloud Run / App Hosting):
 * - Ignora cabeçalhos forjáveis como x-real-ip.
 * - Valida cada salto via net.isIP.
 * - Caminha da direita para a esquerda selecionando o salto público mais à direita
 *   (impede spoofing no início da cadeia e evita colapsar usuários no IP interno do proxy).
 */
export function extrairIpClienteConfiavel(request: Request): string {
  const rawXff = request.headers.get("x-forwarded-for");
  if (rawXff) {
    const ipsValidos = rawXff
      .split(",")
      .map((s) => s.trim())
      .filter((s) => net.isIP(s) !== 0);

    if (ipsValidos.length > 0) {
      for (let i = ipsValidos.length - 1; i >= 0; i -= 1) {
        if (!ehIpPrivadoOuLocal(ipsValidos[i])) {
          return ipsValidos[i];
        }
      }
      return ipsValidos[ipsValidos.length - 1];
    }
  }

  return "unknown_ip";
}

export function gerarChaveIpHash(ip: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(ip || "unknown_ip")
    .digest("hex")
    .slice(0, 24);
  return `ip_${hash}`;
}

export function gerarChaveEmailHash(email: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex")
    .slice(0, 24);
  return `email_${hash}`;
}

export interface EntradaRateMemoria {
  inicio: number;
  contagem: number;
}

/**
 * Fallback de rate-limiting em memória com teto rígido de entradas e despejo de expirados
 * para evitar crescimento ilimitado de RAM sob rotação de chaves.
 */
export function verificarRateLimitMemoriaLimitada(
  store: Map<string, EntradaRateMemoria>,
  chave: string,
  janelaMs: number,
  maxRequisicoes: number,
  agora: number = Date.now(),
  maxEntradas: number = 2000
): boolean {
  if (store.size >= maxEntradas) {
    for (const [k, v] of store.entries()) {
      if (agora - v.inicio > janelaMs) {
        store.delete(k);
      }
    }
    while (store.size >= maxEntradas) {
      const chaveMaisAntiga = store.keys().next().value;
      if (chaveMaisAntiga === undefined) break;
      store.delete(chaveMaisAntiga);
    }
  }

  const atual = store.get(chave);
  if (!atual || agora - atual.inicio > janelaMs) {
    store.set(chave, { inicio: agora, contagem: 1 });
    return true;
  }

  if (atual.contagem >= maxRequisicoes) {
    return false;
  }

  atual.contagem += 1;
  return true;
}
