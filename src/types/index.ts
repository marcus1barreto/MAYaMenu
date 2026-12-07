// types/index.ts
// Estrutura central de dados - MAYaMenu Alpha

import type { Timestamp } from "firebase/firestore";

export type ModoOperacao = 'com_garcom' | 'hibrido' | 'balcao';
export type ModoFilaKds = 'sequencial' | 'agrupamento';
export type SetorQrAcesso = 'cozinha' | 'garcom' | 'admin';

export type EspecializacaoId = 'padrao' | 'acaiteria';
export type PerfilOperacionalProduto =
  | 'pronto_entrega'
  | 'montado_especializacao'
  | 'preparo_cozinha'
  | 'complementar_direto';
export type PapelGrupoComposicao =
  | 'tamanho'
  | 'base'
  | 'complemento_incluido'
  | 'adicional_pago'
  | 'generico';
export type TipoOpcaoComposicaoGlobal =
  | 'tamanho'
  | 'base'
  | 'complemento'
  | 'adicional'
  | 'outro';

export interface OpcaoComposicaoGlobal {
  id: string;
  nome: string;
  tipo: TipoOpcaoComposicaoGlobal;
  descricao?: string;
  fotoUrl?: string;
  precoAdicionalPadrao: number;
  ativo: boolean;
  ordem?: number;
  atualizadoEm?: string;
}

export interface LimiteGrupoPorTamanho {
  minimo?: number;
  maximo?: number;
  inclusosGratis?: number;
}

export type ModalidadeSelfService = 'peso' | 'preco_fixo' | 'unidade';

export interface TaraRecipienteSelfService {
  id: string;
  nome: string;
  taraGramas: number;
}

export interface ConfigSelfService {
  ativo: boolean;
  modalidadesAtivas: ModalidadeSelfService[];
  precoKg: number;
  precoFixo: number;
  precoUnidade: number;
  descricaoBuffet?: string;
  tarasRecipientes: TaraRecipienteSelfService[];
  permitirComplementosMenu: boolean;
}

export interface SelfServiceLancamentoSnapshot {
  modalidade: ModalidadeSelfService;
  pesoBrutoG?: number;
  taraG?: number;
  pesoLiquidoG?: number;
  taraRecipienteNome?: string;
  precoKgAplicado?: number;
  precoUnitarioAplicado?: number;
  quantidade?: number;
  valorCalculado: number;
  conferidoPorUid: string;
  conferidoPorNome?: string;
  conferidoEm: string;
  observacao?: string;
  corrigindoPedidoId?: string;
}

export interface ComposicaoItemSnapshot {
  tamanho?: string;
  base?: string;
  incluidos?: string[];
  adicionaisPagos?: Array<{ nome: string; quantidade: number; precoUnitario: number }>;
  outros?: Array<{ grupo: string; opcao: string; quantidade: number; precoUnitario: number }>;
}

export interface AcessoSetorStatus {
  ativo?: boolean;
  versao?: number;
  atualizadoEm?: string;
  revogadoEm?: string;
  atualizadoPor?: string;
}

export interface TenantModulos {
  // Núcleo Operacional (Core)
  cardapioDigital: boolean;
  pedidosMesaKds: boolean;

  // Camada de Inteligência (Azure)
  importadorIa: boolean;
  helpContextualIa: boolean;
  traducaoContextual: boolean;
  copilotoFechamento: boolean;

  // Camada de Engenharia Gastronômica (Modular)
  laboratorioChef: boolean;
  nutricaoAlergenicos: boolean;
  controleEstoque: boolean;

  // Governança de Dados
  compartilharTelemetriaAnonima: boolean; // Alimenta o GeralData sem atribuição
}

export interface Restaurante {
  id: string;
  ownerId: string; // ID do Firebase Auth do lojista
  identidadeEstabelecimento?: string; // Ex: "MY-90326447"
  whatsapp?: string; // WhatsApp comercial para contato/pedidos no Modo Vitrine
  especializacao?: EspecializacaoId; // Especialização do estabelecimento (ex: 'padrao' | 'acaiteria')
  slug: string; // Ex: "burger-do-marcus"
  nome: string;
  uf?: string; // UF padronizada (ex: "SP", "RJ", "MG") — semente silenciosa
  municipio?: string; // Município padronizado (ex: "São Paulo") — semente silenciosa
  modulos?: Partial<TenantModulos>;
  sessaoTopoAtiva?: {
    id: string;
    iniciadaEm: string;
  } | null;
  plano?: PlanoTipo; // 'free' legado | 'essencial' | 'pro' | 'enterprise'
  planoAdminOverride?: PlanoTipo; // alteração administrativa explícita, sem reescrever o contrato original
  trialInicioEm?: string;
  trialFimEm?: string;
  trialStatus?: 'ativo' | 'expirado';
  trialExpiradoEm?: string;
  maxMesas?: number;
  maxPratos?: number;
  maxItensMenu?: number; // Nomenclatura oficial unificada (itens de menu)
  assinatura?: AssinaturaContrato;
  termsAcceptedAt?: string; // Carimbo de data/hora do consentimento LGPD (ISO String)
  termsVersion?: string; // Versão dos termos aceitos (Ex: "1.0.0")
  suspenso?: boolean;
  cardapioAtualizadoEm?: string | null;
  licenca?: Partial<Licenca>;
  acessosSetores?: Partial<Record<SetorQrAcesso, AcessoSetorStatus>>;
  patrocinio?: {
    ativo: boolean;
    patrocinadorId: string;
    patrocinadorNome: string;
    loteId: string;
    dataExpiracao: string;
    itensInjetados: string[];
    slots?: Array<{
      patrocinadorId: string;
      patrocinadorNome: string;
      categoriaSugerida: string;
      loteId: string;
      codigoVoucher: string;
      itensInjetados: string[];
      mesesAdicionados: number;
      vinculadoEm: string;
    }>;
  };
  configuracoes: {
    permitirPagamentoAntecipado?: boolean;
    quantidadeMesasSalao?: number; // Quantidade real de mesas usadas no salão (1..maxMesas)
    corPrimaria: string; // Injetada no Tailwind
    tema:
      | 'light'
      | 'dark'
      | 'white-label'
      | 'padrao'
      | 'fast-carbono'
      | 'fast-furious'
      | 'brisa-areia'
      | 'brisa-natureza'
      | 'boemia-marinho'
      | 'boemia-noturna'
      | 'premium-asfalto'
      | 'premium-tradicao'
      | 'acessibilidade-sepia'
      | 'descanso-vista'
      | 'dark-elegante'
      | 'brasa-fogo'
      | 'fresh-nature'
      | 'neon-pub'
      | 'descanso-visual';
    logoUrl?: string;
    capaUrl?: string; // Se vazio, o app usa a capa padrão rústica
    modoOperacao?: ModoOperacao; // 'com_garcom' | 'hibrido' (padrão) | 'balcao'
    modoFilaKds?: ModoFilaKds; // 'sequencial' (padrão FIFO) | 'agrupamento' (Ágil / Otimizado)
    taxaServico?: number; // Percentual da taxa de serviço (padrão: 10)
    suspenso?: boolean;
    pixConfig?: PixConfig;
    selfService?: ConfigSelfService;
  };
}

export type TipoChavePix = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';

export interface PixConfig {
  chave: string;
  tipoChave: TipoChavePix;
  beneficiario: string; // Nome do titular / Razão Social (máx 25 chars para EMV)
  cidade: string; // Cidade (máx 15 chars para EMV)
  ativo: boolean;
}

export interface MenuItem {
  id: string;
  nome: string;
  categoria?: string; // Ex: "Hambúrgueres", "Pizzas", "Bebidas", "Sobremesas"
  categoriaCanonica?: string; // Taxonomia canônica interna (ex: "massas", "bebidas_nao_alcoolicas")
  descricao: string;
  precoBase: number;
  fotoUrl?: string;
  ativo: boolean; // Para pausar itens esgotados rapidamente
  ordem?: number; // Posição de ordenação tátil dentro da categoria ou cardápio
  tempoPreparoEstimado?: number; // Em minutos para otimização de KDS/cozinha
  perfilOperacional?: PerfilOperacionalProduto; // Como o item é operado dentro da especialização
  grupoModificadores?: GrupoModificador[];
  // Integração B2B / Patrocinador Master
  origemPatrocinadorId?: string;
  bloqueadoParaExclusao?: boolean;
  seloPatrocinador?: string;
  posicaoFixaTopo?: boolean;
}

export interface IngredienteFichaTecnica {
  id: string;
  nome: string;
  quantidade: string;
  observacao?: string;
}

export interface FichaTecnicaItem {
  id: string; // Mesmo ID do item no cardápio
  menuItemId: string;
  nomeItem: string;
  estacao?: string;
  rendimento?: string;
  tempoPreparoMin?: number;
  ingredientes: IngredienteFichaTecnica[];
  modoPreparo: string;
  alergenos?: string;
  observacoesEmpratamento?: string;
  fotoReferenciaUrl?: string;
  atualizadoEm?: string;
}

export interface OpcaoModificador {
  id?: string;
  nome: string;
  precoAdicional: number;
  ativo?: boolean;
  ordem?: number;
  descricao?: string;
  fotoUrl?: string;
  maxQuantidade?: number;
  opcaoGlobalId?: string;
  incompativelCom?: string[];
  requerOpcao?: string[];
}

export interface GrupoModificador {
  id?: string;
  nome: string; // Ex: "Ponto da Carne", "Tamanho"
  obrigatorio: boolean;
  minimo: number; // Mínimo de opções que o cliente precisa marcar
  maximo: number; // Máximo de opções permitidas (1 = comportamento de "radio")
  papel?: PapelGrupoComposicao;
  ordem?: number;
  permiteRepeticao?: boolean;
  inclusosGratis?: number;
  precoExcedente?: number;
  limitesPorTamanho?: Record<string, LimiteGrupoPorTamanho>;
  opcoes: OpcaoModificador[];
}

export interface ModificadorSelecionadoPedido {
  grupo: string;
  opcao: string;
  precoAdicional?: number;
  grupoId?: string;
  papel?: PapelGrupoComposicao;
  opcaoId?: string;
  opcaoGlobalId?: string;
  quantidade?: number;
  incluidoNoPreco?: boolean;
}

export interface ItemPedido {
  menuItemId: string;
  nome: string;
  quantidade: number;
  precoFinal: number; // Preço base + modificadores escolhidos
  precoBaseSnapshot?: number;
  perfilOperacional?: PerfilOperacionalProduto;
  composicaoSnapshot?: ComposicaoItemSnapshot;
  tempoPreparoEstimado?: number; // Em minutos
  modificadores?: ModificadorSelecionadoPedido[]; // Ex: { grupo: "Ponto da Carne", opcao: "Bem passado" }
  observacoes?: string; // Ex: "Sem cebola"
}

export type StatusPedido = 'a_fazer' | 'em_preparo' | 'pronto' | 'entregue' | 'cancelado' | 'estornado';

// Subcoleção: /restaurantes/{restId}/mesas/{mesaId}/comandas_abertas/{clienteId}/pedidos/{pedidoId}
// Cada envio do carrinho gera uma rodada individual enviada para a cozinha
export interface PedidoRodada {
  id: string; // Ex: ped-m12-cli1-001
  restauranteId?: string;
  clienteId: string;
  nomeCliente: string;
  mesa: number | string;
  numeroMesa?: number | string;
  itens: ItemPedido[];
  subtotal: number;
  status: StatusPedido;
  requerProducao?: boolean;
  temItensEntregaDireta?: boolean;
  fluxoOperacional?: 'entrega_direta' | 'montagem' | 'cozinha' | 'misto';
  tipoEstacao?: 'montagem_acai' | 'cozinha';
  origem?: 'cliente_menu' | 'garcom' | 'self_service';
  selfServiceSnapshot?: SelfServiceLancamentoSnapshot;
  lancadoPorUid?: string;
  lancadoPorNome?: string;
  canceladoPorUid?: string;
  canceladoPorNome?: string;
  motivoCancelamento?: string | null;
  substituidoPorPedidoId?: string;
  criadoEm: Timestamp;
}

// Pedido lido do Firestore: `refPath` é o caminho do documento (derivado de `d.ref.path`, nunca persistido)
export type PedidoComRef = PedidoRodada & { refPath: string };

// O "Nó Pai" da sessão do cliente na mesa:
// /restaurantes/{restId}/mesas/{mesaId}/comandas_abertas/{clienteId}
export interface ComandaCliente { 
  id: string; // uid do login anônimo (Firebase Auth)
  restauranteId?: string;
  nomeCliente: string; // Ex: "Marcus"
  mesa?: number | string;
  numeroMesa?: number | string;
  criadoEm: Timestamp;
  atualizadoEm?: Timestamp;
  subtotal: number; // Soma acumulada de todos os pedidos/rodadas deste cliente
  status: 'pedindo' | 'aguardando_pratos' | 'conta_pedida' | 'pago';
  metodoPagamento?: 'pix' | 'cartao_garcom' | 'dinheiro_garcom' | 'balcao';
  pixPayload?: string;
  solicitacaoPagamentoEm?: Timestamp;
  taxaServicoAtiva?: boolean; // Definido pelo garçom/admin; padrão: true
  chamadoGarcom?: {
    ativo: boolean;
    solicitadoEm: any;
    motivo?: string;
  };
  garcomResponsavel?: {
    uid: string;
    nome: string;
    fotoUrl?: string;
    assumidoEm?: any;
    transferidoDe?: string;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Gerência do Sistema (SuperAdmin) & Concessão de Licenças (MAYaRAnas)
// ─────────────────────────────────────────────────────────────────────────────

export type PlanoTipo = 'free' | 'essencial' | 'pro' | 'enterprise';

export interface LimitesPlano {
  maxPratos: number; // mantido para compatibilidade retroativa
  maxItensMenu?: number; // nomenclatura oficial unificada
  maxMesas: number;  // ex: 10 no free, 30 no pro, 999 no enterprise
  modulosPermitidos?: string[];
}

/**
 * Snapshot do Acordo Contratual (Grandfathering)
 * Gravado de forma invariante no perfil do restaurante no momento da contratação.
 */
export interface AssinaturaContrato {
  planoId: string; // ID único do plano contratado (Ex: "plan_pro_mensal_v1")
  apelido: string; // Apelido comercial (Ex: "MAYaMenu PRO Mensal")
  versao: string; // Versão do termo/acordo (Ex: "1.0.0")
  contratadoEm: string; // ISO String
  dataExpiracao?: string; // ISO String da validade atual
  valorContratado: number;
  periodicidade: "mensal" | "semestral" | "anual" | "vitalicio" | "patrocinado";
  limites: {
    maxMesas: number;
    maxItensMenu: number;
    modulosPermitidos: string[];
  };
  garantiaAcordo: "inalteravel";
  status: "ativa" | "em_carencia" | "suspensa" | "cancelada";
}

/**
 * Modelo do Catálogo Central de Planos do MAYaMenu (Coleção Firestore: catalogo_planos)
 */
export interface PlanoCatalogo {
  id: string; // ID único invariante (Ex: "plan_pro_mensal_v1")
  apelido: string; // Ex: "MAYaMenu PRO Mensal"
  descricao: string;
  versao: string; // Ex: "1.0.0"
  status: "ativo" | "legado" | "rascunho" | "arquivado";
  limites: {
    maxMesas: number;
    maxItensMenu: number;
    modulosPermitidos: string[];
  };
  comercial: {
    preco: number;
    moeda: "BRL" | "USD";
    periodicidade: "mensal" | "semestral" | "anual" | "patrocinado";
    diasToleranciaInadimplencia: number;
    gatewayPadrao: "mercadopago" | "b2b_voucher" | "paypal" | "gratis";
    destaque?: boolean;
    seloPromocional?: string;
  };
  metadata: {
    criadoEm: string;
    totalAssinantesAtivos?: number;
    vigenciaInicio: string;
    vigenciaFim?: string;
  };
}

export interface Licenca {
  id: string; // Token único gerado (Ex: "MAYA-7K2X-91A4")
  status: 'disponivel' | 'ativa' | 'suspensa' | 'revogada' | 'utilizada';
  plano: PlanoTipo;
  limites: LimitesPlano;
  criadaEm: any;
  expiracaoEm?: any; // Validade do convite/token efêmero
  ativadaEm?: any;
  consumidaEm?: any;
  ownerId?: string; // UID do Firebase Auth do lojista que ativou
  restauranteId?: string; // UID do restaurante vinculado
  restauranteNome?: string;
  slug?: string;
  responsavel?: string; // Nome/Contato do lojista
  notas?: string;
}

export interface LicencaArquivada {
  id: string; // Token original (Ex: "MAYA-7K2X-91A4")
  codigo: string;
  arquivadoEm: any;
  motivo: "ativacao_concluida" | "expirada" | "revogada_manual";
  restauranteId: string;
  restauranteNome: string;
  slug: string;
  ownerId: string;
  snapshotJson: string; // JSON serializado completo da licença e transação
  dadosLicenca: Licenca;
}

// ─────────────────────────────────────────────────────────────────────────────
// Histórico de Sessões de Mesas (Analytics & Inteligência Salão)
// ─────────────────────────────────────────────────────────────────────────────

export interface HistoricoSessaoMesa {
  id: string;
  restauranteId: string;
  mesa: number | string;
  subtotalTotal: number;
  quantidadePagantes: number;
  comandasIds: string[];
  abertaEm: any;
  pagaEm: any;
  liberadaEm: any;
  duracaoTotalMinutos?: number;
  pedidosSnapshot?: Array<Record<string, unknown>>;
}

export * from "./b2b";
