// src/modules/help/help-suggestions.ts
// Tipos compartilhados e sugestões contextuais por rota (client-safe, sem node:fs).
// Regra de ouro: zero dependências de Mesa, Garçom ou Comanda.

import type { TenantModulos } from "@/types";

export type HelpAssuntoTicket =
  | "duvida_planos"
  | "duvida_operacao"
  | "suporte_tecnico"
  | "comercial_pro"
  | "sugestao_lancamento";

export interface HelpHistoricoMensagem {
  papel: "usuario" | "assistente";
  texto: string;
}

export interface HelpAskRequest {
  pergunta: string;
  rotaAtual?: string;
  entidadeId?: string;
  modulosAtivos?: Partial<TenantModulos>;
  historico?: HelpHistoricoMensagem[];
}

export interface HelpFonteCitada {
  id: string;
  titulo: string;
}

export interface HelpAskResponse {
  resposta: string;
  passosSugeridos: string[];
  precisaEspecialista: boolean;
  categoriaSugerida: HelpAssuntoTicket;
  resumoParaTicket: string;
  fontes: HelpFonteCitada[];
  usouFallbackLocal?: boolean;
}

export interface HelpTicketRequest {
  nome: string;
  email: string;
  assunto: HelpAssuntoTicket;
  mensagem: string;
  entidadeId?: string;
  entidadeNome?: string;
  rotaAtual?: string;
  origem?: string;
  modulosAtivos?: Partial<TenantModulos>;
  historicoAjuda?: HelpHistoricoMensagem[];
  resumoIa?: string;
  website?: string; // Honeypot invisível anti-bot
}

export interface HelpTicketResponse {
  sucesso: boolean;
  chamadoId: string;
  emailStatus: "enviado" | "pendente_configuracao" | "erro_envio";
  mensagem: string;
}

export interface SugestaoContextualHelp {
  id: string;
  pergunta: string;
}

export function descreverRotaAtual(rota?: string | null): string {
  const path = (rota || "/").split("?")[0].trim().toLowerCase();
  if (path.startsWith("/admin/gerencial")) return "Painel Gerencial (Cardápio e IA)";
  if (path.startsWith("/admin/setup")) return "Configurações da Loja, Equipe e Pix";
  if (path.startsWith("/admin/operacao")) return "Operação ao Vivo e Caixa";
  if (path.startsWith("/admin")) return "Painel Administrativo";
  if (path.startsWith("/cozinha/receitas")) return "Espaço do Chef (Receitas)";
  if (path.startsWith("/cozinha")) return "Cozinha (KDS)";
  if (path.startsWith("/garcom")) return "Aplicativo de Atendimento";
  if (path.startsWith("/precos")) return "Planos e Preços";
  if (path.startsWith("/b2b") || path.startsWith("/parceiros")) return "Portal B2B e Parcerias";
  if (path.startsWith("/ativar")) return "Ativação de Voucher";
  if (path.startsWith("/manual")) return "Manual do MAYaMenu";
  return "Site MAYaMenu";
}

export function obterSugestoesContextuais(rota?: string | null): SugestaoContextualHelp[] {
  const path = (rota || "/").split("?")[0].trim().toLowerCase();

  if (path.startsWith("/admin/gerencial")) {
    return [
      { id: "ia-import", pergunta: "Como funciona o Importador de Cardápio com IA?" },
      { id: "preco-pendente", pergunta: "O que significa Preço pendente vs Indisponível?" },
      { id: "fotos-leves", pergunta: "Como otimizar fotos dos pratos ou usar a Biblioteca Base?" },
      { id: "pro-inteligencia", pergunta: "Como liberar os relatórios do plano PRO ou usar voucher?" },
    ];
  }

  if (path.startsWith("/admin/setup")) {
    return [
      { id: "qr-pin", pergunta: "Como cadastrar equipe com QR e PIN de acesso?" },
      { id: "pix-bacen", pergunta: "Como configurar o Pix Direto sem taxa?" },
      { id: "voucher", pergunta: "Como ativar um voucher de patrocinador B2B?" },
      { id: "modo-op", pergunta: "Qual a diferença entre modo Híbrido, Com Garçom e Balcão?" },
    ];
  }

  if (path.startsWith("/cozinha")) {
    return [
      { id: "kds-fila", pergunta: "Qual a diferença entre modo Sequencial e Agrupamento no KDS?" },
      { id: "impressora", pergunta: "Como parear minha impressora térmica USB 58mm ou 80mm?" },
      { id: "receitas-privadas", pergunta: "O cliente vê as receitas e fichas técnicas da cozinha?" },
      { id: "pausar-esgotado", pergunta: "Como pausar rapidamente um item esgotado?" },
    ];
  }

  if (path.startsWith("/garcom") || path.startsWith("/admin/operacao")) {
    return [
      { id: "turno-pin", pergunta: "Como iniciar turno e regenerar QR de acesso da equipe?" },
      { id: "offline", pergunta: "Como funciona o atendimento se o Wi-Fi oscilar?" },
      { id: "impressora-caixa", pergunta: "Como imprimir a conferência em impressora térmica USB?" },
      { id: "fechamento", pergunta: "Como encerrar uma sessão e liberar o ponto de atendimento?" },
    ];
  }

  if (
    path.startsWith("/precos") ||
    path.startsWith("/b2b") ||
    path.startsWith("/parceiros") ||
    path.startsWith("/ativar")
  ) {
    return [
      { id: "free-pro", pergunta: "O que está incluso no plano Free e quanto custa expandir?" },
      { id: "pix-sem-taxa", pergunta: "O MAYaMenu cobra taxa sobre pagamentos via Pix?" },
      { id: "voucher-b2b", pergunta: "Como funciona a ativação de voucher ou patrocínio B2B?" },
      { id: "comercial", pergunta: "Preciso de proposta comercial ou condições para várias lojas" },
    ];
  }

  return [
    { id: "planos", pergunta: "Como funciona o plano Free e o valor de R$ 8/mesa/mês?" },
    { id: "importar-ia", pergunta: "Posso importar meu cardápio atual por foto ou PDF com IA?" },
    { id: "equipe-qr", pergunta: "Como funciona o acesso da equipe da cozinha e salão com PIN?" },
    { id: "impressora-gen", pergunta: "Quais impressoras térmicas funcionam no MAYaMenu?" },
  ];
}
