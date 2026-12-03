"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  ShieldCheck,
  Zap,
  ChefHat,
  QrCode,
  Lock,
  Sparkles,
  Search,
  Printer,
  Cpu,
  Receipt,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface FaqItem {
  id: string;
  pergunta: string;
  resposta: string;
  categoria: "operacao" | "financeiro" | "tecnico";
}

const FAQS: FaqItem[] = [
  {
    id: "app-download",
    categoria: "operacao",
    pergunta: "O cliente precisa baixar algum aplicativo na App Store ou Google Play?",
    resposta:
      "Não! O MAYaMenu funciona direto no navegador do celular. O cliente simplesmente aponta a câmera para o QR Code da mesa ou do balcão e o cardápio interativo abre em menos de 1 segundo, sem consumir espaço no aparelho e sem exigir downloads ou cadastros longos.",
  },
  {
    id: "divisao-contas",
    categoria: "operacao",
    pergunta: "Como funciona a divisão de contas na mesma mesa?",
    resposta:
      "De forma totalmente automática. Quando vários clientes sentam à mesma mesa e escaneiam o QR Code, cada um pode pedir com o próprio nome ou visualizar a comanda coletiva. Na hora de fechar, o sistema discrimina exatamente o que cada pessoa consumiu, permitindo pagamentos parciais via Pix instantâneo ou no cartão com o garçom.",
  },
  {
    id: "fechamento-seguro",
    categoria: "operacao",
    pergunta: "O que impede que uma mesa já paga seja reaberta indevidamente por um cliente?",
    resposta:
      "Ao encerrar o atendimento e liberar a mesa no caixa, o sistema sela definitivamente a comanda com status de pagamento confirmado e registro de data e hora. As proteções do servidor bloqueiam automaticamente qualquer tentativa do cliente de alterar itens ou reabrir contas já encerradas.",
  },
  {
    id: "taxa-servico",
    categoria: "operacao",
    pergunta: "Como configurar ou desativar a taxa de serviço (10%)?",
    resposta:
      "No painel do administrador, clique no botão 'Configurações' no topo da tela. Você pode ajustar a porcentagem da taxa de serviço (por exemplo, 0%, 10% ou 12%) ou desativá-la totalmente. O valor é calculado de forma transparente no rodapé da comanda do cliente.",
  },
  {
    id: "impressao-usb",
    categoria: "tecnico",
    pergunta: "Como funciona a impressão térmica USB direta no caixa (sem drivers)?",
    resposta:
      "O MAYaMenu se conecta diretamente à impressora térmica USB pelo navegador (Google Chrome, Edge ou Opera). O operador conecta a impressora térmica de 58mm ou 80mm ao computador e clica em 'Imprimir Comanda'. O navegador pede autorização apenas uma vez e memoriza o dispositivo para todas as impressões seguintes, com corte automático de papel e sem instalar drivers locais.",
  },
  {
    id: "internet-offline",
    categoria: "tecnico",
    pergunta: "O que acontece se a internet do restaurante oscilar ou cair temporariamente?",
    resposta:
      "O sistema foi desenhado para não parar o salão. Os dados das comandas ativas e o cardápio ficam salvos temporariamente no navegador dos dispositivos (mesas, garçom e cozinha). Assim que a conexão for restabelecida, a sincronização na nuvem é concluída automaticamente sem duplicar pedidos.",
  },
  {
    id: "impressora-recomendada",
    categoria: "tecnico",
    pergunta: "Qual impressora térmica é recomendada para comandas e cupons?",
    resposta:
      "Qualquer impressora térmica padrão de 80mm ou 58mm (Epson, Elgin, Daruma, Bematech, Xprinter, pos58/pos80). Você pode imprimir tanto pela conexão USB direta no navegador quanto pela janela de impressão tradicional do computador.",
  },
  {
    id: "pix-cupom",
    categoria: "financeiro",
    pergunta: "O cupom impresso pode sair com QR Code Pix no valor exato da mesa?",
    resposta:
      "Sim! O MAYaMenu imprime o QR Code Pix direto na bobina térmica seguindo o padrão oficial do Banco Central, já preenchido com o valor exato da mesa e a chave Pix do restaurante. O cliente aponta o aplicativo do banco para o cupom e paga em segundos.",
  },
  {
    id: "limites-planos",
    categoria: "financeiro",
    pergunta: "Quais são os planos e o que cada um oferece?",
    resposta:
      "O Essencial custa R$ 39,90/mês e oferece cardápio digital PWA e catálogo, sem mesas, comandas ou pedidos. O Pro custa R$ 119,90/mês e inclui operação completa com até 20 mesas, pedidos, cozinha, garçom e relatórios. Todo novo cadastro começa com 30 dias de avaliação Pro. Ao final, o estabelecimento escolhe expressamente Essencial ou Pro; sem cobrança automática e sem conversão automática. A tarifa mensal é flexível, pré-paga e sem renovação automática. Concessões Free antigas permanecem válidas conforme seus termos.",
  },
  {
    id: "plano-gratuito-sem-pegadinha",
    categoria: "financeiro",
    pergunta: "A avaliação gratuita tem data de expiração ou cobrança automática?",
    resposta:
      "Sim. A avaliação dura 30 dias e libera temporariamente os recursos do Pro. Ao terminar, os recursos operacionais são bloqueados até a contratação expressa de Essencial ou Pro. Não há cobrança automática, conversão automática ou penalidade por não contratar. O cardápio e catálogo podem continuar no Essencial.",
  },
  {
    id: "taxas-pix",
    categoria: "financeiro",
    pergunta: "As vendas via Pix têm taxa retida pelo MAYaMenu?",
    resposta:
      "Zero taxa de intermediação do MAYaMenu. Quando o cliente paga via Pix Copia-e-Cola ou QR Code Pix configurado na sua chave, o valor entra 100% direto na sua conta bancária sem intermediários e sem porcentagens descontadas da nossa parte.",
  },
];

export default function ManualPage() {
  const [faqAbertaId, setFaqAbertaId] = useState<string | null>(FAQS[0]?.id ?? null);
  const [buscaFaq, setBuscaFaq] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState<"todas" | "operacao" | "tecnico" | "financeiro">("todas");

  const faqsFiltradas = FAQS.filter((faq) => {
    const matchCategoria = filtroCategoria === "todas" || faq.categoria === filtroCategoria;
    const matchBusca =
      faq.pergunta.toLowerCase().includes(buscaFaq.toLowerCase()) ||
      faq.resposta.toLowerCase().includes(buscaFaq.toLowerCase());
    return matchCategoria && matchBusca;
  });

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans selection:bg-[#087A35] selection:text-white">
      {/* NAVBAR */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center font-bold text-primary-foreground text-base shadow-sm shrink-0">
              M
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-base font-bold tracking-tight text-neutral-950 leading-none">
                MAYaMenu
              </span>
              <span className="text-xs font-bold text-primary uppercase tracking-wider mt-0.5 truncate">
                Central de Ajuda & Manual
              </span>
            </div>
          </Link>

          <div className="hidden md:flex items-center gap-5 text-xs font-bold text-muted-foreground">
            <a href="#guia-rapido" className="hover:text-primary transition-colors">
              Guia Rápido
            </a>
            <a href="#modos-salao" className="hover:text-primary transition-colors">
              Modos do Salão
            </a>
            <a href="#impressao-pix" className="hover:text-primary transition-colors flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5 text-primary" />
              <span>Impressão e Pix</span>
              <span className="px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider bg-emerald-100 text-[#064e24] border border-emerald-200">
                Novo
              </span>
            </a>
            <a href="#seguranca-caixa" className="hover:text-primary transition-colors flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              Segurança do Caixa
            </a>
            <a href="#faq" className="hover:text-primary transition-colors">
              FAQ
            </a>
            <a href="#politicas" className="hover:text-primary transition-colors">
              Políticas
            </a>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/admin"
              className="inline-flex items-center justify-center h-10 px-4 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-xs transition-colors"
            >
              Painel Admin
            </Link>
          </div>
        </div>
        {/* Navegação rápida mobile */}
        <nav
          aria-label="Seções do manual"
          className="md:hidden border-t border-neutral-100 bg-white/95 px-4 py-2 flex items-center gap-4 overflow-x-auto no-scrollbar text-xs font-bold text-neutral-600"
        >
          <a href="#guia-rapido" className="shrink-0 py-1 hover:text-primary">
            Guia Rápido
          </a>
          <a href="#modos-salao" className="shrink-0 py-1 hover:text-primary">
            Modos
          </a>
          <a href="#impressao-pix" className="shrink-0 py-1 hover:text-primary">
            Impressão & Pix
          </a>
          <a href="#seguranca-caixa" className="shrink-0 py-1 hover:text-primary">
            Segurança
          </a>
          <a href="#faq" className="shrink-0 py-1 hover:text-primary">
            FAQ
          </a>
          <a href="#politicas" className="shrink-0 py-1 hover:text-primary">
            Políticas
          </a>
        </nav>
      </header>

      {/* HERO SECTION */}
      <section className="py-14 sm:py-20 px-4 sm:px-6 bg-gradient-to-b from-white via-neutral-50 to-neutral-100 border-b border-neutral-200">
        <div className="max-w-4xl mx-auto text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#087A35] text-xs font-black uppercase tracking-wider">
            <BookOpen className="w-3.5 h-3.5" />
            Manual Oficial do Operador
          </div>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-950 leading-tight">
            Tudo o que você precisa para dominar o seu salão.
          </h1>
          <p className="text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto leading-relaxed">
            Instruções passo a passo, boas práticas para a equipe de garçons e cozinha, respostas para dúvidas operacionais e garantias de conformidade com a LGPD.
          </p>

          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <a
              href="#guia-rapido"
              className={cn(
                buttonVariants({ variant: "default" }),
                "min-h-11 px-5 rounded-xl bg-[#087A35] hover:bg-[#06652D] text-white font-bold text-xs shadow-md shadow-emerald-900/20"
              )}
            >
              Começar pelo Guia Rápido de 3 Minutos
            </a>
            <a
              href="#faq"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "min-h-11 px-5 rounded-xl border-neutral-300 hover:bg-white text-neutral-700 font-bold text-xs"
              )}
            >
              Ver Perguntas Frequentes
            </a>
          </div>
        </div>
      </section>

      {/* SEÇÃO 1: GUIA RÁPIDO DE 3 MINUTOS */}
      <section id="guia-rapido" className="py-16 px-4 sm:px-6 max-w-5xl mx-auto">
        <div className="text-center space-y-2 mb-12">
          <span className="text-xs font-black uppercase tracking-widest text-[#087A35]">
            Passo a Passo Instantâneo
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-neutral-950 tracking-tight">
            Guia Rápido de 3 Minutos: Do Cadastro ao Primeiro Pedido
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 max-w-xl mx-auto">
            Configuração simplificada para colocar seu restaurante funcionando no mesmo turno de serviço.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* PASSO 1 */}
          <div className="bg-white p-6 rounded-3xl border border-neutral-200/90 shadow-sm relative flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center font-black text-[#087A35] text-lg mb-4">
                1
              </div>
              <h3 className="text-base font-black text-neutral-900 mb-2">Cadastre Categorias e Pratos</h3>
              <p className="text-xs text-neutral-600 leading-relaxed mb-4">
                No Painel Admin, acesse a aba <strong>Cardápio</strong>. Cadastre suas categorias (Bebidas, Pratos Principais, Sobremesas) e adicione pratos com foto, valor e opcionais como ponto da carne ou adicionais.
              </p>
            </div>
            <div className="pt-4 border-t border-neutral-100 text-[11px] font-bold text-[#087A35] flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              Dica: Adicione fotos reais para elevar as vendas.
            </div>
          </div>

          {/* PASSO 2 */}
          <div className="bg-white p-6 rounded-3xl border border-neutral-200/90 shadow-sm relative flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center font-black text-[#087A35] text-lg mb-4">
                2
              </div>
              <h3 className="text-base font-black text-neutral-900 mb-2">Imprima os QR Codes das Mesas</h3>
              <p className="text-xs text-neutral-600 leading-relaxed mb-4">
                Na aba <strong>Salão & Mesas</strong>, selecione qualquer mesa e clique em <strong>Ver QR Code</strong>. Imprima os adesivos ou displays acrílicos para que os clientes acessem o cardápio sem garçom.
              </p>
            </div>
            <div className="pt-4 border-t border-neutral-100 text-[11px] font-bold text-neutral-700 flex items-center gap-1">
              <QrCode className="w-3.5 h-3.5 text-[#087A35]" />
              Cada mesa possui QR individual pré-configurado.
            </div>
          </div>

          {/* PASSO 3 */}
          <div className="bg-white p-6 rounded-3xl border border-neutral-200/90 shadow-sm relative flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center font-black text-[#087A35] text-lg mb-4">
                3
              </div>
              <h3 className="text-base font-black text-neutral-900 mb-2">Abra a Cozinha (KDS) e Atenda</h3>
              <p className="text-xs text-neutral-600 leading-relaxed mb-4">
                Abra a tela da <strong>Cozinha (KDS)</strong> em um tablet, TV ou computador na bancada. Os pedidos dos clientes chegam em tempo real, organizados por tempo de espera e mesa, sem papéis perdidos.
              </p>
            </div>
            <div className="pt-4 border-t border-neutral-100 text-xs font-bold text-neutral-700 flex items-center gap-1">
              <ChefHat className="w-3.5 h-3.5 text-amber-600" />
              A cozinha avisa com 1 clique quando o prato estiver pronto.
            </div>
          </div>
        </div>
      </section>

      {/* SEÇÃO 2: MODOS DO SALÃO */}
      <section id="modos-salao" className="py-16 px-4 sm:px-6 bg-white border-y border-neutral-200">
        <div className="max-w-5xl mx-auto space-y-12">
          <div className="text-center space-y-2">
            <span className="text-xs font-black uppercase tracking-widest text-[#087A35]">
              Flexibilidade Operacional
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-neutral-950 tracking-tight">
              Os 3 Modos de Operação do MAYaMenu
            </h2>
            <p className="text-xs sm:text-sm text-neutral-500 max-w-xl mx-auto">
              Alterne o modelo operacional a qualquer momento de acordo com o perfil do seu salão ou horário de pico.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/80 space-y-3">
              <div className="inline-flex p-2.5 rounded-xl bg-emerald-100 text-[#06652D] font-bold text-xs">
                🍽️ Modo Híbrido (Recomendado)
              </div>
              <h3 className="text-base font-black text-neutral-900">Garçom + QR Code na Mesa</h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                O cliente pode pedir autonomamente direto pelo celular, mas o garçom também pode lançar itens adicionais na mesa a qualquer instante. Agiliza o atendimento em horários lotados.
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/80 space-y-3">
              <div className="inline-flex p-2.5 rounded-xl bg-amber-100 text-amber-800 font-bold text-xs">
                🤵 Modo Com Garçom
              </div>
              <h3 className="text-base font-black text-neutral-900">Atendimento Exclusivo da Brigada</h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                O cliente apenas visualiza o cardápio no celular, e todos os lançamentos são feitos pelos garçons através do App Mobile da equipe. Ideal para gastronomia de alto padrão e bistrôs.
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/80 space-y-3">
              <div className="inline-flex p-2.5 rounded-xl bg-emerald-100 text-emerald-800 font-bold text-xs">
                🛎️ Modo Balcão & Retirada
              </div>
              <h3 className="text-base font-black text-neutral-900">Fast Food & Cafeterias</h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Sem necessidade de mesas fixas. Os clientes realizam os pedidos no balcão ou via QR de totem, efetuam o pagamento antecipado e retiram o pedido pelo número da senha gerada.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SEÇÃO NOVA: IMPRESSÃO DIRETA USB & QR CODE PIX */}
      <section id="impressao-pix" className="py-16 px-4 sm:px-6 bg-neutral-50 border-b border-neutral-200 text-neutral-900">
        <div className="max-w-5xl mx-auto space-y-12">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#06652D] text-xs font-black uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-[#087A35]" />
              Impressão Direta no Navegador • NOVIDADE
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-neutral-950 tracking-tight flex items-center justify-center gap-2">
              <Printer className="w-7 h-7 text-[#087A35]" />
              Impressão Térmica USB & QR Code Pix no Cupom
            </h2>
            <p className="text-xs sm:text-sm text-neutral-600 max-w-2xl mx-auto">
              Imprima comprovantes e comandas direto do Google Chrome ou Edge sem instalar drivers nem programas auxiliares.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-3xl bg-white border border-neutral-200/90 shadow-sm space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 text-[#087A35] flex items-center justify-center">
                <Cpu className="w-5 h-5" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-neutral-900">Conexão USB Direta</h3>
                <span className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider bg-emerald-100 text-[#06652D] border border-emerald-200">
                  NOVO
                </span>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Comunicação direta com impressoras térmicas USB de 58mm e 80mm. O operador autoriza a porta USB uma única vez e o sistema memoriza o dispositivo para disparos com 1 clique.
              </p>
              <div className="pt-2 text-xs font-bold text-[#087A35]">
                Suporte: Epson, Elgin, Daruma, Bematech, pos58/80.
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white border border-neutral-200/90 shadow-sm space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center">
                <QrCode className="w-5 h-5" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-neutral-900">QR Code Pix no Papel</h3>
                <span className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200">
                  NOVO
                </span>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Impressão nítida do QR Code Pix direto na bobina térmica no padrão oficial do Banco Central, já com o valor exato da mesa preenchido.
              </p>
              <div className="pt-2 text-xs font-bold text-emerald-700">
                O cliente escaneia o cupom físico e paga no Pix na hora.
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white border border-neutral-200/90 shadow-sm space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-100 text-amber-700 flex items-center justify-center">
                <Receipt className="w-5 h-5" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-neutral-900">Acentos Limpos & Corte</h3>
                <span className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
                  AUTOMÁTICO
                </span>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Ajuste automático de acentos e cedilhas para evitar símbolos estranhos no papel, com valores alinhados em coluna e corte automático da bobina ao fim da impressão.
              </p>
              <div className="pt-2 text-xs font-bold text-amber-700">
                Impressão limpa, legível e padronizada.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SEÇÃO NOVA: SEGURANÇA OPERACIONAL & FECHAMENTO BLINDADO */}
      <section id="seguranca-caixa" className="py-16 px-4 sm:px-6 bg-white border-b border-neutral-200">
        <div className="max-w-5xl mx-auto space-y-12">
          <div className="text-center space-y-2">
            <span className="text-xs font-black uppercase tracking-widest text-emerald-700">
              Integridade do Salão e Caixa
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-neutral-950 tracking-tight flex items-center justify-center gap-2">
              <ShieldCheck className="w-7 h-7 text-emerald-700" />
              Ciclo da Mesa & Fechamento Blindado no Caixa
            </h2>
            <p className="text-xs sm:text-sm text-neutral-500 max-w-xl mx-auto">
              Arquitetura à prova de fraudes: garanta que mesas quitadas não sejam adulteradas ou reabertas por engano.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/80 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center font-black">
                1
              </div>
              <h3 className="text-base font-black text-neutral-900">Consumo & Sincronização</h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Clientes pedem no celular ou garçom lança no app. Os pedidos alimentam a Cozinha (KDS) instantaneamente em tempo real.
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/80 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-100 text-amber-700 flex items-center justify-center font-black">
                2
              </div>
              <h3 className="text-base font-black text-neutral-900">Fechamento & Selo de Pagamento</h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Ao receber o pagamento no caixa ou via Pix, a comanda é selada como paga com registro de data e hora, e a mesa é liberada para novos clientes.
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/80 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center font-black">
                3
              </div>
              <h3 className="text-base font-black text-neutral-900">Bloqueio Definitivo no Servidor</h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                As regras de segurança do servidor rejeitam qualquer alteração vinda de celulares se a conta já estiver paga, blindando o fechamento de caixa.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SEÇÃO 3: FAQ OPERACIONAL */}
      <section id="faq" className="py-16 px-4 sm:px-6 max-w-4xl mx-auto">
        <div className="text-center space-y-2 mb-10">
          <span className="text-xs font-black uppercase tracking-widest text-[#087A35]">
            Tire Suas Dúvidas
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-neutral-950 tracking-tight">
            Perguntas Frequentes (FAQ Operacional)
          </h2>
          <p className="text-xs sm:text-sm text-neutral-500 max-w-lg mx-auto">
            Soluções para os cenários reais do dia a dia de atendimento e gestão financeira.
          </p>
        </div>

        {/* BARRA DE FILTRO E PESQUISA */}
        <div className="space-y-3 mb-8">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              inputMode="search"
              aria-label="Pesquisar dúvida nas perguntas frequentes"
              value={buscaFaq}
              onChange={(e) => setBuscaFaq(e.target.value)}
              placeholder="Pesquisar dúvida (ex: offline, taxa de 10%, pix, impressora)..."
              className="w-full min-h-11 pl-10 pr-4 py-2.5 bg-white border border-neutral-200 rounded-2xl text-base sm:text-sm text-neutral-900 placeholder:text-muted-foreground shadow-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: "todas", rotulo: "Todas as Dúvidas" },
              { id: "operacao", rotulo: "Operação do Salão" },
              { id: "tecnico", rotulo: "Conexão & Impressoras" },
              { id: "financeiro", rotulo: "Financeiro & Pix" },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFiltroCategoria(cat.id as any)}
                className={`min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                  filtroCategoria === cat.id
                    ? "bg-neutral-900 text-white shadow-xs"
                    : "bg-white border border-neutral-200 text-neutral-700 hover:bg-neutral-100"
                }`}
              >
                {cat.rotulo}
              </button>
            ))}
          </div>
        </div>

        {/* LISTAGEM ACCORDION */}
        <div className="space-y-3">
          {faqsFiltradas.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500 bg-white rounded-2xl border border-neutral-200">
              Nenhuma pergunta encontrada para sua busca. Tente outras palavras-chave.
            </div>
          ) : (
            faqsFiltradas.map((faq) => {
              const aberta = faqAbertaId === faq.id;
              return (
                <div
                  key={faq.id}
                  className="bg-white border border-neutral-200/90 rounded-2xl overflow-hidden transition-all shadow-xs"
                >
                  <button
                    type="button"
                    aria-expanded={aberta}
                    onClick={() => setFaqAbertaId(aberta ? null : faq.id)}
                    className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-4 font-bold text-xs sm:text-sm text-neutral-900 hover:text-[#087A35]"
                  >
                    <span className="flex items-center gap-2.5">
                      <HelpCircle className="w-4 h-4 text-[#087A35] flex-shrink-0" />
                      {faq.pergunta}
                    </span>
                    {aberta ? (
                      <ChevronUp className="w-4 h-4 text-neutral-400 flex-shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-neutral-400 flex-shrink-0" />
                    )}
                  </button>

                  {aberta && (
                    <div className="px-5 pb-5 pt-1 text-xs text-neutral-600 leading-relaxed border-t border-neutral-100 bg-neutral-50/50">
                      {faq.resposta}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* SEÇÃO 4: POLÍTICAS DE USO, PRIVACIDADE E GARANTIAS */}
      <section id="politicas" className="py-16 px-4 sm:px-6 bg-white border-t border-neutral-200">
        <div className="max-w-5xl mx-auto space-y-12">
          <div className="text-center space-y-2">
            <span className="text-xs font-black uppercase tracking-widest text-emerald-700">
              Transparência & Segurança Jurídica
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-neutral-950 tracking-tight">
              Políticas de Uso, Privacidade (LGPD) e Garantias
            </h2>
            <p className="text-xs sm:text-sm text-neutral-500 max-w-xl mx-auto">
              Compromisso institucional com a integridade dos dados e continuidade das operações do seu restaurante.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* GARANTIA DE CONTINUIDADE E SLA */}
            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/90 space-y-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-100 text-emerald-800 rounded-xl">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-neutral-900">Garantia de Disponibilidade (99,9%)</h3>
                  <span className="text-xs text-neutral-500">Infraestrutura em nuvem de alta disponibilidade</span>
                </div>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                O MAYaMenu roda sobre a nuvem de alta confiabilidade da Google Cloud, com capacidade automática durante picos de movimento e redundância em múltiplas zonas.
              </p>
            </div>

            {/* PRIVACIDADE E LGPD */}
            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/90 space-y-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-100 text-[#064e24] rounded-xl">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-neutral-900">Privacidade & Conformidade com a LGPD</h3>
                  <span className="text-xs text-neutral-500">Seus dados pertencem exclusivamente a você</span>
                </div>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Não vendemos nem compartilhamos listas de clientes, cardápios ou números de faturamento com terceiros. Todas as informações trafegam com criptografia de ponta a ponta.
              </p>
            </div>

            {/* TRANSPARÊNCIA DA AVALIAÇÃO E DOS PLANOS */}
            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/90 space-y-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-100 text-amber-800 rounded-xl">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-neutral-900">Termos da Avaliação e dos Planos</h3>
                  <span className="text-xs text-neutral-500">30 dias grátis • Sem cobrança automática</span>
                </div>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                A avaliação Pro dura 30 dias e não gera cobrança automática. Ao final, o estabelecimento escolhe entre Essencial (cardápio digital e catálogo) e Pro (operação completa até 20 mesas). Nenhum plano é ativado nem cobrado sem contratação expressa. Concessões Free antigas permanecem restritas aos estabelecimentos que já as receberam.
              </p>
            </div>

            {/* SUPORTE E CONTINGÊNCIA */}
            <div className="p-6 rounded-3xl bg-neutral-50 border border-neutral-200/90 space-y-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-100 text-blue-800 rounded-xl">
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-neutral-900">Contingência e Backups</h3>
                  <span className="text-xs text-neutral-500">Segurança de histórico</span>
                </div>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Todas as sessões de mesas, comandas fechadas e produtos ficam registrados com histórico seguro e podem ser consultados e exportados a qualquer momento no Painel Financeiro.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="py-10 px-4 sm:px-6 bg-white text-neutral-600 text-xs border-t border-neutral-200">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-[#087A35] flex items-center justify-center font-black text-white text-xs">
              M
            </div>
            <span className="font-bold text-neutral-900">MAYaMenu por MAYaRAnas Sistemas</span>
            <span>• © 2026</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 font-semibold">
            <a
              href="mailto:suporte@mayamenu.com.br"
              className="hover:text-[#087A35] transition-colors underline underline-offset-2"
            >
              suporte@mayamenu.com.br
            </a>
            <Link href="/" className="hover:text-[#087A35] transition-colors">
              Página Inicial
            </Link>
            <Link href="/admin" className="hover:text-[#087A35] transition-colors">
              Painel Administrativo
            </Link>
            <a href="#guia-rapido" className="hover:text-[#087A35] transition-colors">
              Voltar ao Topo
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
