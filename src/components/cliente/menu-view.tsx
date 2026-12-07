"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import type {
  MenuItem,
  Restaurante,
  ComandaCliente,
  PedidoRodada,
  OpcaoComposicaoGlobal,
} from "@/types";
import { useCart } from "@/context/cart-context";
import { ItemModal } from "./item-modal";
import { CartDrawer } from "./cart-drawer";
import { HistoricoVisitasModal } from "./historico-visitas-modal";
import { MinhaComandaModal } from "./minha-comanda-modal";
import {
  ShoppingBag,
  Sparkles,
  Search,
  Receipt,
  DollarSign,
  CheckCircle2,
  Bell,
  Utensils,
  QrCode,
  Menu as MenuIcon,
  X,
  Store,
  Share2,
  MessageCircle,
  Scale,
  Loader2,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ensureClienteAnonimo, auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, updateDoc, serverTimestamp, onSnapshot } from "firebase/firestore";
import {
  obterCardapioDoRestaurante,
  escutarRestaurante,
  escutarOpcoesComposicao,
  chamarGarcomFirestore,
  escutarPedidosCliente,
  abrirSessaoSelfServiceFirestore,
} from "@/lib/restaurante-service";
import { traduzirErroUsuario } from "@/lib/formatadores";
import { simularImpressaoTermicaPDF } from "@/lib/thermal-pdf-simulator";
import { moduloAtivo } from "@/lib/modules";
import { getStatusPlanoComercial } from "@/lib/licenca-limites";
import { marcarVisitaAtualComoPaga, limparSessaoClienteLocal } from "@/lib/historico-cliente";
import { normalizarEspecializacao } from "@/lib/especializacoes";
import { resolverContrasteCorPrimaria } from "@/lib/cor-contraste";
import { formatarMetodoPagamento } from "@/lib/formatadores";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import { MesaScannerModal } from "./mesa-scanner-modal";
import cartStorage from "@/lib/cart-storage.cjs";

const { obterQrCredencialInicial } = cartStorage;

interface MenuViewProps {
  restaurante: Restaurante;
  cardapio: MenuItem[];
  numeroMesa?: number | string;
  qrCredencial?: string;
}

export function MenuView({
  restaurante: restauranteInicial,
  cardapio: cardapioInicial,
  numeroMesa: numeroMesaProp = 1,
  qrCredencial: qrCredencialInicial,
}: MenuViewProps) {
  const { totalItens, subtotal, nomeCliente, setNomeCliente, limparCarrinho, mesa, setMesa } = useCart();
  const numeroMesa = mesa || numeroMesaProp;
  const [qrCredencialAtiva, setQrCredencialAtiva] = useState<string | undefined>(() => qrCredencialInicial);
  const qrInicialConsumidaRef = useRef(false);
  const [opcoesComposicao, setOpcoesComposicao] = useState<OpcaoComposicaoGlobal[]>([]);
  const [opcoesCarregadas, setOpcoesCarregadas] = useState(false);
  const [modalQrSelfServiceAberto, setModalQrSelfServiceAberto] = useState(false);
  const [nomeSelfServiceInput, setNomeSelfServiceInput] = useState("");
  const [gerandoQrSelfService, setGerandoQrSelfService] = useState(false);
  const [comandaQrSelfService, setComandaQrSelfService] = useState<{
    codigo: string;
    nomeCliente: string;
    mesa: number;
  } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const storageKey = `mayamenu_qr_${restauranteInicial.id}_mesa_${String(numeroMesa)}`;
    // A credencial inicial da URL só pode ser aplicada à mesa inicial.
    // Trocas internas usam a credencial persistida para a mesa recém-escaneada.
    // A credencial da URL é consumida uma única vez; voltar à mesa inicial
    // não pode reaplicar um QR antigo sobre uma credencial recém-escaneada.
    const permitirQrInicial = !qrInicialConsumidaRef.current;
    qrInicialConsumidaRef.current = true;
    const qrDetectada = obterQrCredencialInicial(
      numeroMesa,
      numeroMesaProp,
      qrCredencialInicial,
      window.location.hash || "",
      permitirQrInicial
    );

    if (qrDetectada) {
      setQrCredencialAtiva(qrDetectada);
      try {
        sessionStorage.setItem(storageKey, qrDetectada);
        // Remove credencial bearer da barra de endereços (query ou fragmento) para evitar exposição
        const urlAtual = new URL(window.location.href);
        const tinhaQueryQr = urlAtual.searchParams.has("qr");
        const tinhaHashQr = urlAtual.hash.includes("qr=");
        if (tinhaQueryQr) urlAtual.searchParams.delete("qr");
        if (tinhaHashQr) urlAtual.hash = "";
        if (tinhaQueryQr || tinhaHashQr) {
          window.history.replaceState(null, "", urlAtual.pathname + urlAtual.search);
        }
      } catch {
        // Ignora
      }
      return;
    }
    try {
      const salva = sessionStorage.getItem(storageKey);
      // Não manter a credencial da mesa anterior quando a nova mesa não tem QR salvo.
      setQrCredencialAtiva(salva || undefined);
    } catch {
      setQrCredencialAtiva(undefined);
    }
  }, [qrCredencialInicial, restauranteInicial.id, numeroMesa]);
  const [restaurante, setRestaurante] = useState<Restaurante>(restauranteInicial);
  const [cardapio, setCardapio] = useState<MenuItem[]>(cardapioInicial);
  const [itemSelecionado, setItemSelecionado] = useState<MenuItem | null>(null);
  const [carrinhoAberto, setCarrinhoAberto] = useState(false);
  const [historicoAberto, setHistoricoAberto] = useState(false);
  const [minhaComandaAberta, setMinhaComandaAberta] = useState(false);
  const [mesaScannerAberto, setMesaScannerAberto] = useState(false);
  const [menuLateralAberto, setMenuLateralAberto] = useState(false);
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [contaPagaModal, setContaPagaModal] = useState(false);
  const [comprovanteSemPapelAberto, setComprovanteSemPapelAberto] = useState(false);
  const [avaliacaoSocial, setAvaliacaoSocial] = useState<"like" | "dislike" | null>(null);
  const [comentarioSocial, setComentarioSocial] = useState("");
  const [metodoPagamentoEncerrado, setMetodoPagamentoEncerrado] = useState<string | null>(null);
  const [sessaoFinalizada, setSessaoFinalizada] = useState(false);
  const [subtotalComandaBanco, setSubtotalComandaBanco] = useState(0);
  const [subtotalComprovante, setSubtotalComprovante] = useState(0);
  const [pedidosCliente, setPedidosCliente] = useState<PedidoRodada[]>([]);
  const [taxaComandaAtiva, setTaxaComandaAtiva] = useState(true);
  const [busca, setBusca] = useState("");
  const [pedindoConta, setPedindoConta] = useState(false);
  const [contaPedidaSucesso, setContaPedidaSucesso] = useState(false);
  const [comandaStatus, setComandaStatus] = useState<string | null>(null);
  const [sessaoEncerradaIrrevogavel, setSessaoEncerradaIrrevogavel] = useState(false);
  const [categoriaAtiva, setCategoriaAtiva] = useState<string>("Todas");
  // Limpa resquícios de temas antigos do cliente
  useEffect(() => {
    try {
      localStorage.removeItem("mayamenu_modo_visual");
    } catch {
      // Ignora erro de localStorage
    }
  }, []);

  // Categorias únicas disponíveis no cardápio em O(M), priorizando categorias com itens patrocinados
  const categorias = useMemo(() => {
    const todasCats = new Set<string>();
    const catsPatrocinadas = new Set<string>();
    for (const item of cardapio) {
      const cat = item.categoria || "Geral";
      todasCats.add(cat);
      if (item.origemPatrocinadorId || item.seloPatrocinador || (item as { posicaoFixaTopo?: boolean }).posicaoFixaTopo) {
        catsPatrocinadas.add(cat);
      }
    }
    const comPatrocinio: string[] = [];
    const semPatrocinio: string[] = [];
    for (const cat of todasCats) {
      if (catsPatrocinadas.has(cat)) comPatrocinio.push(cat);
      else semPatrocinio.push(cat);
    }
    return ["Todas", ...comPatrocinio, ...semPatrocinio];
  }, [cardapio]);

  const versaoCardapioRef = useRef<string | null>(restauranteInicial?.cardapioAtualizadoEm ?? null);

  // Escuta o restaurante em tempo real (tema, logo, status e versão do cardápio)
  // Evita re-ler todo o cardápio na abertura já que o SSR envia os itens iniciais.
  useEffect(() => {
    if (!restauranteInicial?.id) return;
    let ativo = true;

    const unsub = escutarRestaurante(restauranteInicial.id, (novoRest) => {
      if (!ativo) return;
      setRestaurante(novoRest);

      const novaVersao = novoRest.cardapioAtualizadoEm ?? null;
      if (novaVersao && novaVersao !== versaoCardapioRef.current) {
        versaoCardapioRef.current = novaVersao;
        void obterCardapioDoRestaurante(novoRest.id).then((novosItens) => {
          if (ativo) setCardapio(novosItens);
        });
      }
    });

    return () => {
      ativo = false;
      unsub();
    };
  }, [restauranteInicial?.id]);

  useEffect(() => {
    if (!restauranteInicial?.id) return;
    const unsubOpcoes = escutarOpcoesComposicao(restauranteInicial.id, (ops) => {
      setOpcoesComposicao(ops);
      setOpcoesCarregadas(true);
    });
    return () => unsubOpcoes();
  }, [restauranteInicial?.id]);

  const [uid, setUid] = useState<string | null>(null);
  const [chamandoGarcom, setChamandoGarcom] = useState(false);
  const [garcomChamadoSucesso, setGarcomChamadoSucesso] = useState(false);
  const [segundosCooldown, setSegundosCooldown] = useState(0);

  // 1. Recuperação Silenciosa de UID (Firebase Auth + IndexedDB)
  // Reconhece instantaneamente se o cliente acabou de voltar do Instagram ou reabriu a aba
  useEffect(() => {
    let ativo = true;

    // Escuta IMEDIATAMENTE a sessão local do IndexedDB gerenciada pelo Firebase Auth.
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!ativo) return;
      if (user) {
        setUid(user.uid);
      } else {
        // Primeira vez do cliente hoje ou cache limpo: gera e persiste login anônimo
        ensureClienteAnonimo().then((result) => {
          if (ativo) {
            setUid(result.uid);
          }
        });
      }
    });

    return () => {
      ativo = false;
      unsubscribeAuth();
    };
  }, []);

  // 2. Escuta o status da comanda do cliente nesta mesa em tempo real assim que o UID for resolvido
  useEffect(() => {
    if (!uid) return;

    let unsubComanda: (() => void) | null = null;
    let unsubPedidos: (() => void) | null = null;
    let ultimoStatus: string | null = null;
    let encerrado = false;

    const encerrarPorPagamento = (metodo?: string) => {
      if (encerrado) return;
      encerrado = true;

      if (metodo) {
        setMetodoPagamentoEncerrado(metodo);
      }

      // Mantém unsubComanda ativo para detectar futura liberação irrevogável da mesa pelo caixa
      if (unsubPedidos) {
        unsubPedidos();
        unsubPedidos = null;
      }

      // Feedback visual imediato
      marcarVisitaAtualComoPaga(restaurante.slug, numeroMesa);
      setContaPedidaSucesso(false);
      setGarcomChamadoSucesso(false);
      setSegundosCooldown(0);
      setContaPagaModal(false);
      setComprovanteSemPapelAberto(true);
      setMinhaComandaAberta(false);
      setCarrinhoAberto(false);

      // Limpeza Local
      limparSessaoClienteLocal(restaurante.slug);
      if (typeof limparCarrinho === "function") {
        limparCarrinho();
      }
    };

    const encerrarSessaoIrrevogavel = () => {
      encerrado = true;
      if (unsubComanda) {
        unsubComanda();
        unsubComanda = null;
      }
      if (unsubPedidos) {
        unsubPedidos();
        unsubPedidos = null;
      }

      setSessaoEncerradaIrrevogavel(true);
      setSessaoFinalizada(false);
      setContaPagaModal(false);
      setComprovanteSemPapelAberto(false);
      setContaPedidaSucesso(false);
      setGarcomChamadoSucesso(false);
      setSegundosCooldown(0);
      setMinhaComandaAberta(false);
      setCarrinhoAberto(false);
      setQrCredencialAtiva(undefined);

      try {
        sessionStorage.removeItem(`mayamenu_qr_${restaurante.id}_mesa_${String(numeroMesa)}`);
      } catch {
        // Ignora erro de sessionStorage
      }
      limparSessaoClienteLocal(restaurante.slug);
      if (typeof limparCarrinho === "function") {
        limparCarrinho();
      }
    };

    const comandaRef = doc(
      db,
      "restaurantes",
      restaurante.id,
      "mesas",
      String(numeroMesa),
      "comandas_abertas",
      uid
    );

    // 1. Escuta status da comanda pai
    unsubComanda = onSnapshot(
      comandaRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as ComandaCliente & { arquivada?: boolean };
          if (data.arquivada === true && ultimoStatus === null) {
            return;
          }
          if (data.arquivada === true && ultimoStatus !== null) {
            encerrarSessaoIrrevogavel();
            return;
          }
          const statusAnterior = ultimoStatus;
          setComandaStatus(data.status);
          ultimoStatus = data.status;

          // Sincroniza o estado do chamado com o Firestore (garçom atendeu => libera o botão)
          if (data.chamadoGarcom?.ativo === false) {
            setGarcomChamadoSucesso(false);
            setSegundosCooldown(0);
          } else if (data.chamadoGarcom?.ativo === true) {
            setGarcomChamadoSucesso(true);
          }

          if (typeof (data as any).taxaServicoAtiva === "boolean") {
            setTaxaComandaAtiva((data as any).taxaServicoAtiva);
          }
          if (data.status === "conta_pedida") {
            setContaPedidaSucesso(true);
          } else if (data.status === "pago" && statusAnterior !== null && statusAnterior !== "pago") {
            encerrarPorPagamento(data.metodoPagamento);
          }
        } else if (ultimoStatus !== null) {
          // A comanda foi removida/arquivada ao liberar a mesa: encerra a sessão do celular irrevogavelmente
          encerrarSessaoIrrevogavel();
        }
      },
      (err) => {
        console.error("Erro no listener da comanda do cliente:", err);
      }
    );

    // 2. Escuta pedidos reais para subtotal exato e dinâmico na barra flutuante, extrato e comprovante
    unsubPedidos = escutarPedidosCliente(
      restaurante.id,
      numeroMesa,
      uid,
      (lista) => {
        setPedidosCliente(lista);
        let totalAtivo = 0;
        let totalSessao = 0;
        lista.forEach((p) => {
          const st = String(p.status);
          if (st !== "cancelado" && st !== "estornado") {
            totalSessao += p.subtotal || 0;
            if (st !== "pago") {
              totalAtivo += p.subtotal || 0;
            }
          }
        });
        setSubtotalComandaBanco(totalAtivo);
        if (totalSessao > 0) {
          setSubtotalComprovante(totalSessao);
        }
      }
    );

    return () => {
      if (unsubComanda) unsubComanda();
      if (unsubPedidos) unsubPedidos();
    };
  }, [uid, restaurante.id, restaurante.slug, numeroMesa]);



  // Monitora o cooldown anti-flooding de 120s sem recriar o interval a cada segundo
  const cooldownAtivo = segundosCooldown > 0;
  useEffect(() => {
    if (!cooldownAtivo) return;
    const timer = setInterval(() => {
      setSegundosCooldown((prev) => {
        if (prev <= 1) {
          setGarcomChamadoSucesso(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownAtivo]);

  const ehAcaiteria = normalizarEspecializacao(restaurante.especializacao) === "acaiteria";
  const corConfigurada = restaurante.configuracoes?.corPrimaria;
  const corPrimaria =
    ehAcaiteria && (!corConfigurada || corConfigurada.toLowerCase() === "#087a35")
      ? "#54236F"
      : corConfigurada || "#087A35";
  const temaPrimario = useMemo(
    () => resolverContrasteCorPrimaria(corPrimaria),
    [corPrimaria]
  );
  const modoOperacao = restaurante.configuracoes?.modoOperacao || "hibrido";
  const ehAutoatendimento = modoOperacao === "balcao";
  const ehModoVitrine =
    getStatusPlanoComercial(restaurante) === "essencial" ||
    restaurante.plano === "essencial";
  const configSelfService = restaurante.configuracoes?.selfService;
  const selfServiceAtivo = Boolean(configSelfService?.ativo && !ehModoVitrine);

  const gerarOuAtualizarQrSelfService = async (nomeInformado?: string) => {
    const nomeUso = (nomeInformado ?? (nomeSelfServiceInput || nomeCliente || "")).trim();
    if (!nomeUso) {
      notificarToast("Informe seu nome para gerar o QR Code da comanda.", "aviso");
      return;
    }
    if (!qrCredencialAtiva) {
      notificarToast("Escaneie o QR Code físico da mesa primeiro para vincular sua comanda.", "aviso");
      return;
    }
    setGerandoQrSelfService(true);
    try {
      await ensureClienteAnonimo();
      const resp = await abrirSessaoSelfServiceFirestore({
        restauranteId: restaurante.id,
        slug: restaurante.slug,
        mesa: numeroMesa,
        qrCredencial: qrCredencialAtiva,
        nomeCliente: nomeUso,
      });
      setNomeCliente(nomeUso);
      setComandaQrSelfService({
        codigo: resp.comandaQrCodigo,
        nomeCliente: resp.nomeCliente,
        mesa: resp.mesa,
      });
    } catch (err) {
      notificarToast(
        traduzirErroUsuario(
          err,
          "Não foi possível gerar o QR da comanda agora. Verifique a leitura do QR da mesa."
        ),
        "erro"
      );
    } finally {
      setGerandoQrSelfService(false);
    }
  };

  const handleAbrirModalQrSelfService = () => {
    const nomeInicial = nomeCliente.trim();
    setNomeSelfServiceInput(nomeInicial);
    setModalQrSelfServiceAberto(true);
    if (nomeInicial && qrCredencialAtiva && !comandaQrSelfService) {
      void gerarOuAtualizarQrSelfService(nomeInicial);
    }
  };
  const whatsappDigitos = String(restaurante.whatsapp || "").replace(/\D/g, "");
  const linkWhatsapp =
    whatsappDigitos.length >= 10
      ? `https://wa.me/${whatsappDigitos.startsWith("55") ? whatsappDigitos : `55${whatsappDigitos}`}`
      : null;

  const handleChamarGarcom = async () => {
    if (ehAutoatendimento || chamandoGarcom || segundosCooldown > 0) return;

    setChamandoGarcom(true);
    try {
      const finalUid = uid || (await ensureClienteAnonimo()).uid;
      await chamarGarcomFirestore({
        restauranteId: restaurante.id,
        slug: restaurante.slug,
        mesaNumero: numeroMesa,
        clienteId: finalUid,
        nomeCliente: nomeCliente || "Cliente",
        motivo: "Atendimento no Salão",
        qrCredencial: qrCredencialAtiva || "",
      });

      setGarcomChamadoSucesso(true);
      setSegundosCooldown(120); // 2 minutos de cooldown anti-flooding
    } catch (err: any) {
      console.warn("Falha ao registrar chamado do garçom:", err);
      setGarcomChamadoSucesso(false);
      setSegundosCooldown(0);
      const msg = err?.message || "Não foi possível chamar o atendimento. Verifique se o QR Code da mesa foi escaneado.";
      notificarToast(msg, "erro");
    } finally {
      setChamandoGarcom(false);
    }
  };

  const handlePedirConta = async (
    metodo: "pix" | "cartao_garcom" = "cartao_garcom",
    payloadPix?: string
  ) => {
    if (pedindoConta || contaPedidaSucesso) return;
    const msgConfirmacao = ehAutoatendimento
      ? "Deseja solicitar o fechamento da sua comanda para pagamento no balcão/caixa?"
      : metodo === "pix"
      ? "Confirmar envio do aviso de pagamento via Pix para conciliação no salão?"
      : "Deseja pedir a conta da sua mesa ao garçom?";
    const confirmou = await confirmarAcao({
      titulo: metodo === "pix" ? "Confirmar pagamento Pix" : "Solicitar fechamento da conta",
      descricao: msgConfirmacao,
      textoConfirmar: "Confirmar",
    });
    if (!confirmou) return;

    setPedindoConta(true);
    try {
      const finalUid = uid || (await ensureClienteAnonimo()).uid;
      const comandaRef = doc(
        db,
        "restaurantes",
        restaurante.id,
        "mesas",
        String(numeroMesa),
        "comandas_abertas",
        finalUid
      );

      const dadosUpdate: any = {
        status: "conta_pedida",
        metodoPagamento: metodo,
        atualizadoEm: serverTimestamp(),
      };
      if (metodo === "pix" && payloadPix) {
        dadosUpdate.pixPayload = payloadPix;
        dadosUpdate.solicitacaoPagamentoEm = serverTimestamp();
      }

      await updateDoc(comandaRef, dadosUpdate);
      setContaPedidaSucesso(true);
    } catch (e: any) {
      if (e?.code === "not-found") {
        try {
          const finalUid = uid || (await ensureClienteAnonimo()).uid;
          await chamarGarcomFirestore({
            restauranteId: restaurante.id,
            slug: restaurante.slug,
            mesaNumero: numeroMesa,
            clienteId: finalUid,
            nomeCliente: nomeCliente || "Cliente",
            motivo: metodo === "pix" ? "Pagamento Pix" : "Pedir a Conta",
            qrCredencial: qrCredencialAtiva || "",
          });
          setContaPedidaSucesso(true);
          return;
        } catch (fallbackErr) {
          console.warn("Falha ao enviar solicitação de conta via chamado:", fallbackErr);
        }
      }
      console.warn("Falha ao enviar solicitação de conta:", e);
      // Não sinaliza sucesso quando o Firestore rejeita a solicitação.
      setContaPedidaSucesso(false);
      notificarToast("Não foi possível enviar sua solicitação. Verifique a conexão e tente novamente.", "erro");
    } finally {
      setPedindoConta(false);
    }
  };

  const itensFiltrados = useMemo(() => {
    const buscaNorm = busca.trim().toLowerCase();
    return cardapio
      .filter((item) => {
        if (!item.ativo) return false;
        if (categoriaAtiva !== "Todas" && (item.categoria || "Geral") !== categoriaAtiva) return false;
        if (!buscaNorm) return true;
        return (
          item.nome.toLowerCase().includes(buscaNorm) ||
          item.descricao.toLowerCase().includes(buscaNorm)
        );
      })
      .sort((a, b) => {
        // Prioridade máxima: itens patrocinados sempre no topo geral e no topo de suas categorias
        const aPat = Boolean(a.origemPatrocinadorId || a.seloPatrocinador || (a as { posicaoFixaTopo?: boolean }).posicaoFixaTopo);
        const bPat = Boolean(b.origemPatrocinadorId || b.seloPatrocinador || (b as { posicaoFixaTopo?: boolean }).posicaoFixaTopo);

        if (aPat && !bPat) return -1;
        if (!aPat && bPat) return 1;

        const ordemA = a.ordem !== undefined ? a.ordem : 9999;
        const ordemB = b.ordem !== undefined ? b.ordem : 9999;
        if (ordemA !== ordemB) return ordemA - ordemB;

        return a.nome.localeCompare(b.nome);
      });
  }, [cardapio, categoriaAtiva, busca]);

  if (restaurante.suspenso || restaurante.configuracoes?.suspenso) {
    return (
      <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-6 text-center antialiased">
        <div className="max-w-md w-full bg-card border border-border p-6 sm:p-8 rounded-3xl shadow-sm flex flex-col items-center space-y-5 animate-in fade-in duration-300">
          <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-200 text-red-700 flex items-center justify-center">
            <Store className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
              {restaurante.nome}
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              O atendimento digital deste estabelecimento está temporariamente pausado. Por favor, solicite atendimento diretamente à equipe no local.
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (sessaoEncerradaIrrevogavel) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-card border border-border rounded-3xl p-8 text-center space-y-4 shadow-xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center">
            <QrCode className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-black text-foreground">
            Atendimento Encerrado
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            A <strong>Mesa {numeroMesa}</strong> foi encerrada e liberada no caixa. Para iniciar um novo atendimento, escaneie novamente o <strong>QR Code da mesa</strong>.
          </p>
        </div>
      </div>
    );
  }

  if (sessaoFinalizada) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-between p-6 antialiased selection:bg-primary selection:text-white relative overflow-hidden">
        {/* TOPO: STATUS E AGRADECIMENTO (M3 HEADLINE & DISPLAY) */}
        <div className="max-w-md mx-auto w-full pt-10 sm:pt-16 text-center space-y-6 relative z-10">
          <div className="w-20 h-20 rounded-3xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 mx-auto flex items-center justify-center shadow-lg">
            <CheckCircle2 className="w-10 h-10 animate-bounce" />
          </div>

          <div className="space-y-3">
            <Badge className="bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full">
              Mesa {numeroMesa} • Encerrada
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
              Conta Paga!
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed font-medium">
              Obrigado por visitar o <strong className="text-foreground">{restaurante.nome}</strong>. Foi um enorme prazer recebê-lo!
            </p>
          </div>

          <div className="p-4 bg-muted/40 border border-border rounded-2xl text-xs text-muted-foreground space-y-2">
            <div className="flex items-center justify-center gap-1.5 text-primary font-bold">
              <QrCode className="w-4 h-4" />
              <span>Deseja pedir mais alguma coisa?</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Para iniciar uma nova comanda ou chamar atendimento, escaneie o QR Code da mesa novamente com a câmera do seu celular.
            </p>
          </div>

          {/* BOTÃO COMPROVANTE DIGITAL */}
          <Button
            type="button"
            onClick={() => setHistoricoAberto(true)}
            variant="outline"
            className="h-11 px-5 border border-border font-bold rounded-xl text-xs flex items-center justify-center gap-2 mx-auto shadow-xs"
          >
            <Receipt className="w-4 h-4 text-primary" />
            <span>Ver Comprovantes Anteriores</span>
          </Button>
        </div>

        {/* RODAPÉ: SOMENTE INFORMATIVO APÓS CONTA PAGA (SEM BOTÃO DE REABRIR MESA) */}
        <div className="max-w-md mx-auto w-full pt-8 pb-4 relative z-10 text-center space-y-3">
          {ehAutoatendimento && (
            <div className="p-3.5 bg-muted border border-border rounded-2xl text-xs text-foreground font-semibold flex items-center justify-center gap-2 shadow-xs">
              <Utensils className="w-4 h-4 text-primary" />
              <span>Modo Autoatendimento: Retire seus pedidos no balcão</span>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            MAYaMenu • Tecnologia para Experiências Gastronômicas
          </p>
        </div>

        {/* MODAL DE HISTÓRICO DE VISITAS / COMPROVANTES SE O CLIENTE QUISER CONSULTAR */}
        <HistoricoVisitasModal
          isOpen={historicoAberto}
          onClose={() => setHistoricoAberto(false)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-44 text-foreground antialiased selection:bg-primary selection:text-white transition-colors duration-200 overflow-x-clip">
      {/* 1. HEADER MOBILE COMPACTO & ELEGANTE */}
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur-md border-b border-border text-foreground transition-all shadow-xs">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          {/* ESQUERDA: MENU HAMBÚRGUER + LOGO / NOME DO ESTABELECIMENTO */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMenuLateralAberto(true)}
              className="size-11 rounded-xl bg-card hover:bg-muted border border-border text-foreground flex items-center justify-center transition-all active:scale-90 shrink-0 shadow-xs"
              title="Menu e Opções da Mesa"
              aria-label="Abrir menu"
            >
              <MenuIcon className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              {restaurante.configuracoes?.logoUrl ? (
                <div className="relative w-7 h-7 rounded-lg overflow-hidden shrink-0 border border-border">
                  <Image
                    src={restaurante.configuracoes.logoUrl}
                    alt={restaurante.nome}
                    fill
                    fetchPriority="high"
                    sizes="28px"
                    className="object-cover"
                  />
                </div>
              ) : (
                <div
                  style={{ backgroundColor: temaPrimario.bg, color: temaPrimario.text }}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 shadow-xs"
                >
                  {restaurante.nome.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-sm font-bold tracking-tight truncate leading-none text-foreground">
                  {restaurante.nome}
                </h1>
                <span className="text-xs text-muted-foreground font-medium tabular-nums">
                  {ehModoVitrine ? "Cardápio Digital" : `Mesa ${numeroMesa}`}
                </span>
              </div>
            </div>
          </div>

          {/* DIREITA: ÍCONE DE BUSCA */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Ícone de Busca Alternável */}
            <button
              type="button"
              onClick={() => setBuscaAberta(!buscaAberta)}
              className={`size-11 rounded-xl border flex items-center justify-center transition-all active:scale-90 ${
                buscaAberta || busca.trim().length > 0
                  ? "bg-primary/15 border-primary/40 text-primary"
                  : "bg-card hover:bg-muted border-border text-muted-foreground hover:text-foreground"
              }`}
              title="Buscar no cardápio"
              aria-label="Buscar pratos"
            >
              <Search className="w-5 h-5" />
            </button>

          </div>
        </div>

        {/* CAMPO DE BUSCA EXPANSÍVEL */}
        {buscaAberta && (
          <div className="max-w-3xl mx-auto px-4 pb-3 pt-1 animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="bg-card rounded-xl pl-3 pr-1 min-h-11 flex items-center gap-2 border border-border shadow-inner">
              <Search className="w-4 h-4 text-muted-foreground shrink-0" />
              <input
                type="search"
                inputMode="search"
                enterKeyHint="search"
                aria-label="Buscar pratos no cardápio"
                autoFocus
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={
                  ehAcaiteria
                    ? "Buscar açaí, cremes, bebidas..."
                    : "Buscar pratos, porções, drinks..."
                }
                className="w-full min-h-11 text-base sm:text-sm font-medium bg-transparent border-none text-foreground focus:outline-none placeholder:text-muted-foreground"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca("")}
                  aria-label="Limpar busca"
                  className="size-11 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* 2. PÍLULAS DE CATEGORIAS COM SCROLL HORIZONTAL (GRUDADAS ABAIXO DO HEADER) */}
        <div className="border-t border-border bg-background/95 px-4 py-2">
          <div className="max-w-3xl mx-auto flex items-center gap-2 overflow-x-auto no-scrollbar select-none">
            {categorias.map((cat) => {
              const ativa = categoriaAtiva === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoriaAtiva(cat)}
                  style={
                    ativa
                      ? { backgroundColor: temaPrimario.bg, color: temaPrimario.text }
                      : undefined
                  }
                  className={`min-h-11 px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all shadow-xs active:scale-95 ${
                    ativa
                      ? "shadow-sm"
                      : "bg-card hover:bg-muted text-muted-foreground hover:text-foreground border border-border"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* BANNER INFORMATIVO SE O GARÇOM FOI SOLICITADO */}
      {!ehAutoatendimento && segundosCooldown > 0 && (
        <div className="max-w-3xl mx-auto px-4 mt-3">
          <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-2xl text-emerald-900 text-xs flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-600 motion-safe:animate-ping" />
              <span>Garçom a caminho da <strong>Mesa {numeroMesa}</strong>. Já vem atender você!</span>
            </div>
            <Badge variant="outline" className="text-xs bg-white text-emerald-800 border-emerald-300 tabular-nums">
              {segundosCooldown}s
            </Badge>
          </div>
        </div>
      )}

      {/* BANNER INFORMATIVO SE A CONTA FOI PEDIDA */}
      {contaPedidaSucesso && (
        <div className="max-w-3xl mx-auto px-4 mt-3">
          <div className="p-3 bg-amber-50 border border-amber-300 rounded-2xl text-amber-950 text-xs flex items-center gap-2 shadow-xs">
            <span className="w-2 h-2 rounded-full bg-amber-600 motion-safe:animate-ping" />
            <span>
              {ehAutoatendimento
                ? `Fechamento solicitado para a Mesa ${numeroMesa}. Dirija-se ao caixa/balcão para concluir o pagamento!`
                : `Conta solicitada para a Mesa ${numeroMesa}. Aguarde o atendimento!`
              }
            </span>
          </div>
        </div>
      )}

      {/* DRAWER / OFFCANVAS COM AÇÕES SECUNDÁRIAS (MENU HAMBÚRGUER) */}
      <Sheet open={menuLateralAberto} onOpenChange={setMenuLateralAberto}>
        <SheetContent
          side="left"
          className="bg-background text-foreground border-border data-[side=left]:w-[290px] data-[side=left]:max-w-[85vw] p-5 pb-safe-bottom overflow-y-auto flex flex-col justify-between"
        >
          <div className="space-y-6">
            <SheetHeader className="text-left pb-4 pr-10 border-b border-border">
              <div className="flex items-center gap-3">
                <div
                  style={{ backgroundColor: temaPrimario.bg, color: temaPrimario.text }}
                  className="w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-base shadow-md shrink-0"
                >
                  {restaurante.nome.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <SheetTitle className="text-base font-bold text-foreground truncate">{restaurante.nome}</SheetTitle>
                  <p className="text-xs text-muted-foreground">Atendimento Digital</p>
                </div>
              </div>
            </SheetHeader>

            {ehModoVitrine ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-card border border-border space-y-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 block">
                    Cardápio Digital
                  </span>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Explore os pratos, monte seu resumo e envie pelo WhatsApp ou apresente ao atendimento.
                  </p>
                </div>

                {linkWhatsapp && (
                  <a
                    href={`${linkWhatsapp}?text=${encodeURIComponent(`Olá, ${restaurante.nome}! Vi o cardápio digital e gostaria de falar com vocês.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMenuLateralAberto(false)}
                    className="w-full min-h-12 px-4 rounded-xl bg-[#087A35] hover:bg-[#06652D] text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-xs"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>Pedir / Falar no WhatsApp</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const shareUrl =
                      typeof window !== "undefined"
                        ? `${window.location.origin}/r/${encodeURIComponent(restaurante.slug)}`
                        : "";
                    if (navigator.share && shareUrl) {
                      navigator.share({ title: restaurante.nome, url: shareUrl }).catch(() => {});
                    } else if (navigator.clipboard && shareUrl) {
                      navigator.clipboard.writeText(shareUrl);
                      notificarToast("Link do cardápio copiado!", "sucesso");
                    }
                    setMenuLateralAberto(false);
                  }}
                  className="w-full min-h-11 px-4 rounded-xl bg-card hover:bg-muted border border-border text-foreground font-bold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <Share2 className="w-4 h-4 text-primary shrink-0" />
                  <span>Compartilhar Cardápio</span>
                </button>
              </div>
            ) : (
              <>
            {/* STATUS E TROCA DE MESA */}
            <div className="p-3.5 rounded-2xl bg-card border border-border space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">Sua Mesa</span>
                <span className="text-xs font-bold text-emerald-700 tabular-nums">Mesa {numeroMesa}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setMenuLateralAberto(false);
                  setMesaScannerAberto(true);
                }}
                className="w-full h-11 rounded-xl border-border bg-muted/60 hover:bg-muted text-foreground font-bold text-xs flex items-center justify-center gap-2"
              >
                <QrCode className="w-4 h-4 text-emerald-700" />
                <span>Trocar de Mesa (Escanear)</span>
              </Button>
            </div>

            {/* AÇÕES OPERACIONAIS */}
            <div className="space-y-2">
              <span className="text-xs uppercase font-bold text-muted-foreground block tracking-wider px-1">
                Serviços de Salão
              </span>

              {/* Botão Chamar Garçom - Apenas se não for autoatendimento */}
              {!ehAutoatendimento && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuLateralAberto(false);
                    handleChamarGarcom();
                  }}
                  disabled={chamandoGarcom || segundosCooldown > 0}
                  className="w-full p-3 rounded-xl bg-card hover:bg-muted border border-border text-left flex items-center justify-between text-xs font-bold text-foreground transition-all disabled:opacity-50"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-emerald-50 text-emerald-700 rounded-lg">
                      <Bell className="w-4 h-4" />
                    </div>
                    <span>
                      {chamandoGarcom
                        ? "Solicitando..."
                        : moduloAtivo("mod.garcom_salao")
                          ? "Chamar Garçom na Mesa"
                          : "Solicitar atendimento"}
                    </span>
                  </div>
                  {segundosCooldown > 0 && (
                    <span className="text-xs text-amber-800 font-bold tabular-nums">{segundosCooldown}s</span>
                  )}
                </button>
              )}

              {/* Botão Pedir a Conta */}
              <button
                type="button"
                onClick={() => {
                  setMenuLateralAberto(false);
                  handlePedirConta();
                }}
                disabled={pedindoConta || contaPedidaSucesso}
                className="w-full p-3 rounded-xl bg-card hover:bg-muted border border-border text-left flex items-center justify-between text-xs font-bold text-foreground transition-all disabled:opacity-50"
              >
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg">
                    <DollarSign className="w-4 h-4" />
                  </div>
                  <span>
                    {contaPedidaSucesso
                      ? "Conta Solicitada"
                      : ehAutoatendimento
                      ? "Pagar no Balcão / Caixa"
                      : "Pedir a Conta"}
                  </span>
                </div>
              </button>

              {/* Histórico / Comprovantes */}
              <button
                type="button"
                onClick={() => {
                  setMenuLateralAberto(false);
                  setHistoricoAberto(true);
                }}
                className="w-full p-3 rounded-xl bg-card hover:bg-muted border border-border text-left flex items-center gap-2.5 text-xs font-bold text-foreground transition-all"
              >
                <div className="p-2 bg-primary/10 text-primary rounded-lg">
                  <Receipt className="w-4 h-4" />
                </div>
                <span>Comprovantes Anteriores</span>
              </button>

            </div>
              </>
            )}
          </div>

          <div className="pt-4 border-t border-border text-center">
            <span className="text-xs text-muted-foreground font-mono">MAYaMenu • Autoatendimento Inteligente</span>
          </div>
        </SheetContent>
      </Sheet>

      {/* LISTA DE ITENS DO CARDÁPIO */}
      <main className="max-w-3xl mx-auto px-4 mt-6">
        {selfServiceAtivo && configSelfService && (
          <section className="mb-6 p-4 sm:p-5 rounded-3xl bg-purple-50/70 border border-purple-200 shadow-xs space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-2xl bg-[#54236F] text-white shrink-0">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#54236F] block">
                    Self-Service Assistido
                  </span>
                  <h2 className="text-base sm:text-lg font-black text-foreground tracking-tight">
                    Monte no buffet e confira na balança/balcão
                  </h2>
                  {configSelfService.descricaoBuffet && (
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                      {configSelfService.descricaoBuffet}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {configSelfService.modalidadesAtivas.includes("peso") && configSelfService.precoKg > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-white border border-purple-200 text-xs font-extrabold text-[#54236F] tabular-nums">
                    {configSelfService.precoKg.toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                    /kg
                  </span>
                )}
                {configSelfService.modalidadesAtivas.includes("preco_fixo") && configSelfService.precoFixo > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-white border border-purple-200 text-xs font-extrabold text-[#54236F] tabular-nums">
                    Fixo{" "}
                    {configSelfService.precoFixo.toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                  </span>
                )}
                {configSelfService.modalidadesAtivas.includes("unidade") && configSelfService.precoUnidade > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-white border border-purple-200 text-xs font-extrabold text-[#54236F] tabular-nums">
                    Unidade{" "}
                    {configSelfService.precoUnidade.toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                onClick={handleAbrirModalQrSelfService}
                className="min-h-11 px-4 rounded-xl bg-[#54236F] hover:bg-[#431b59] text-white font-bold text-xs flex items-center gap-2 shadow-xs"
              >
                <QrCode className="w-4 h-4" />
                <span>Meu QR para Pesagem / Conferência</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMinhaComandaAberta(true)}
                className="min-h-11 px-3.5 rounded-xl bg-white border-purple-200 hover:bg-purple-100/50 text-foreground font-bold text-xs flex items-center gap-1.5"
              >
                <Receipt className="w-4 h-4 text-[#54236F]" />
                <span>
                  Comanda ({subtotalComandaBanco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})
                </span>
              </Button>
              {!contaPedidaSucesso && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pedindoConta}
                  onClick={() => void handlePedirConta()}
                  className="min-h-11 px-3.5 rounded-xl bg-white border-amber-300 text-amber-900 hover:bg-amber-50 font-bold text-xs flex items-center gap-1.5"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>Solicitar Fechamento</span>
                </Button>
              )}
            </div>
          </section>
        )}

        {selfServiceAtivo && configSelfService && configSelfService.permitirComplementosMenu === false ? (
          <div className="p-6 rounded-3xl bg-card border border-border text-center space-y-2">
            <Scale className="w-8 h-8 text-[#54236F] mx-auto" />
            <h3 className="text-sm font-bold text-foreground">
              Consumo exclusivo via Self-Service Assistido
            </h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Apresente seu QR Code ao atendente durante a conferência ou pesagem para registrar os itens direto na sua comanda.
            </p>
          </div>
        ) : (
        <>
        <div className="flex items-center justify-between mb-4 px-1">
          <h2 className="text-sm font-black uppercase tracking-wider text-muted-foreground">
            {categoriaAtiva === "Todas"
              ? selfServiceAtivo
                ? "Pedidos Complementares & Bebidas"
                : "Destaques da Casa"
              : categoriaAtiva}{" "}
            ({itensFiltrados.length})
          </h2>
        </div>

        {itensFiltrados.length === 0 ? (
          <div className="py-16 text-center text-muted-foreground">
            <p className="text-base font-semibold text-foreground">Nenhum item encontrado.</p>
            <p className="text-xs">Tente buscar por outro termo.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {itensFiltrados.map((item) => {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setItemSelecionado(item)}
                  className="group relative bg-card text-card-foreground rounded-3xl p-4 border border-border shadow-xs hover:shadow-md transition-all active:scale-[0.98] text-left flex gap-4 overflow-hidden"
                >
                  {/* Informações Textuais */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                        <h3 className="text-base sm:text-lg font-bold font-heading text-foreground group-hover:text-primary transition-colors line-clamp-2 tracking-tight">
                          {item.nome}
                        </h3>
                        {item.seloPatrocinador && (
                          <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300 flex items-center gap-1 shrink-0 shadow-2xs">
                            <Sparkles className="w-2.5 h-2.5 text-amber-700" />
                            {item.seloPatrocinador}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground leading-relaxed mt-1 line-clamp-2">
                        {item.descricao}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-baseline justify-between gap-1.5">
                      <span className="text-lg sm:text-xl font-bold text-foreground tracking-tight tabular-nums">
                        {item.precoBase.toLocaleString("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        })}
                      </span>
                      {ehAcaiteria ? (
                        item.perfilOperacional === "montado_especializacao" ||
                        (item.grupoModificadores && item.grupoModificadores.length > 0) ? (
                          <span className="text-xs font-semibold text-[#54236F] bg-purple-50 border border-purple-200 px-2.5 py-0.5 rounded-full">
                            Monte do seu jeito
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                            Entrega rápida
                          </span>
                        )
                      ) : (
                        item.grupoModificadores &&
                        item.grupoModificadores.length > 0 && (
                          <span className="text-xs font-semibold text-muted-foreground bg-muted px-2.5 py-0.5 rounded-full">
                            Personalizável
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  {/* Foto Otimizada (Circular: loading="lazy" estrito na mesa) */}
                  {item.fotoUrl && (
                    <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden flex-shrink-0 bg-muted border border-border shadow-inner">
                      <Image
                        src={item.fotoUrl}
                        alt={item.nome}
                        fill
                        loading="lazy"
                        sizes="(max-width: 640px) 96px, 112px"
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
        </>
        )}
      </main>

      {/* DOCA INFERIOR UNIFICADA (RESPONSIVA SEM SOBREPOSIÇÃO EM TELAS PEQUENAS) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none px-3 sm:px-4 pb-safe-bottom pt-2 bg-gradient-to-t from-background via-background/90 to-transparent">
        <div className="max-w-xl mx-auto space-y-2 pointer-events-auto">
          {totalItens > 0 && (
            <Button
              type="button"
              onClick={() => setCarrinhoAberto(true)}
              style={{ backgroundColor: temaPrimario.bg, color: temaPrimario.text }}
              className="w-full h-14 sm:h-15 rounded-2xl shadow-xl font-bold text-sm sm:text-base flex items-center justify-between px-4 sm:px-5 active:scale-[0.98] transition-all"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative p-1.5 bg-black/15 rounded-xl shrink-0">
                  <ShoppingBag className="w-5 h-5" />
                  <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-white text-neutral-900 rounded-full text-xs font-bold flex items-center justify-center shadow-sm tabular-nums">
                    {totalItens}
                  </span>
                </div>
                <div className="text-left min-w-0">
                  <span className="block text-xs uppercase tracking-wider font-bold opacity-95 truncate">
                    {ehModoVitrine
                      ? linkWhatsapp
                        ? "Ver Pedido • Enviar no WhatsApp"
                        : "Ver Meu Pedido"
                      : `Ver Sacola • Mesa ${numeroMesa}`}
                  </span>
                </div>
              </div>

              <div className="text-right shrink-0 pl-2">
                <span className="text-base sm:text-lg font-bold tracking-tight tabular-nums">
                  {subtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                </span>
              </div>
            </Button>
          )}

          {/* Ações Rápidas: Modo Vitrine (WhatsApp) vs. Operação de Mesa */}
          {ehModoVitrine ? (
            linkWhatsapp && totalItens === 0 ? (
              <a
                href={`${linkWhatsapp}?text=${encodeURIComponent(`Olá, ${restaurante.nome}! Estou vendo o cardápio digital e gostaria de fazer um pedido.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-12 px-4 rounded-2xl bg-[#087A35] hover:bg-[#06652D] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.98]"
              >
                <MessageCircle className="w-5 h-5 shrink-0" />
                <span>Pedir / Falar no WhatsApp</span>
              </a>
            ) : null
          ) : (
            <div className="flex items-center gap-2 bg-card/95 backdrop-blur-md border border-border rounded-2xl p-1.5 shadow-lg">
            <button
              type="button"
              onClick={() => setMinhaComandaAberta(true)}
              aria-label="Abrir Comanda da Mesa"
              style={
                subtotalComandaBanco > 0
                  ? { backgroundColor: temaPrimario.bg, color: temaPrimario.text }
                  : undefined
              }
              className={`flex-1 h-11 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 px-2.5 ${
                subtotalComandaBanco > 0
                  ? "shadow-xs"
                  : "bg-neutral-900 hover:bg-neutral-800 text-white"
              }`}
            >
              <div className="relative flex items-center">
                <Utensils className="w-4 h-4" />
                {totalItens > 0 ? (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-white text-neutral-950 text-xs font-bold tabular-nums">
                    {totalItens}
                  </span>
                ) : subtotalComandaBanco > 0 ? (
                  <span className="ml-1 w-2 h-2 rounded-full bg-emerald-300 animate-ping" />
                ) : null}
              </div>
              <span className="truncate">Comanda</span>
            </button>

            {!ehAutoatendimento && subtotalComandaBanco > 0 && (
              <button
                type="button"
                onClick={() => handlePedirConta()}
                disabled={pedindoConta || contaPedidaSucesso}
                aria-label="Pedir a conta"
                className={`flex-1 h-11 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 px-2.5 ${
                  contaPedidaSucesso
                    ? "bg-muted text-muted-foreground cursor-not-allowed"
                    : "bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black shadow-xs"
                }`}
              >
                <DollarSign className="w-4 h-4 shrink-0" />
                <span className="truncate">{contaPedidaSucesso ? "Conta Pedida" : "Conta"}</span>
              </button>
            )}

            {!ehAutoatendimento && (
              <button
                type="button"
                onClick={handleChamarGarcom}
                disabled={chamandoGarcom || segundosCooldown > 0}
                aria-label="Solicitar atendimento"
                className={`flex-1 h-11 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 px-2.5 ${
                  segundosCooldown > 0
                    ? "bg-amber-500/20 text-amber-800 border border-amber-400/50 cursor-not-allowed"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs"
                }`}
              >
                <Bell className={`w-4 h-4 shrink-0 ${chamandoGarcom ? "animate-bounce" : ""}`} />
                <span className="truncate">
                  {segundosCooldown > 0 ? `${segundosCooldown}s` : "Atendimento"}
                </span>
              </button>
            )}
            </div>
          )}
        </div>
      </div>

      {/* MODAL DE PERSONALIZAÇÃO DE ITEM */}
      <ItemModal
        item={itemSelecionado}
        isOpen={!!itemSelecionado}
        onClose={() => setItemSelecionado(null)}
        corPrimaria={corPrimaria}
        opcoesGlobais={opcoesCarregadas ? opcoesComposicao : undefined}
      />

      {/* DRAWER / CHECKOUT DA COMANDA */}
      <CartDrawer
        isOpen={carrinhoAberto}
        onClose={() => setCarrinhoAberto(false)}
        restauranteId={restaurante.id}
        slug={restaurante.slug}
        restauranteNome={restaurante.nome}
        corPrimaria={corPrimaria}
        especializacao={restaurante.especializacao}
        taxaServicoPercentual={restaurante.configuracoes?.taxaServico ?? 10}
        qrCredencial={qrCredencialAtiva}
        modoVitrine={ehModoVitrine}
        whatsappUrl={linkWhatsapp}
      />

      {/* MODAL DE HISTÓRICO / COMPROVANTES DO CLIENTE */}
      <HistoricoVisitasModal
        isOpen={historicoAberto}
        onClose={() => setHistoricoAberto(false)}
      />

      {/* MODAL DE CONSULTA DA COMANDA ATIVA PELO CLIENTE (RODADAS & KDS) */}
      <MinhaComandaModal
        isOpen={minhaComandaAberta}
        onClose={() => setMinhaComandaAberta(false)}
        restauranteId={restaurante.id}
        mesaNumero={numeroMesa}
        slug={restaurante.slug}
        clienteUid={uid || undefined}
        corPrimaria={corPrimaria}
        especializacao={restaurante.especializacao}
        selfServiceConfig={configSelfService}
        onAbrirQrSelfService={() => {
          setMinhaComandaAberta(false);
          handleAbrirModalQrSelfService();
        }}
        subtotalAcumulado={subtotalComandaBanco}
        statusComanda={comandaStatus}
        ehAutoatendimento={ehAutoatendimento}
        onPedirConta={handlePedirConta}
        pedindoConta={pedindoConta}
        contaPedidaSucesso={contaPedidaSucesso}
        taxaServicoPercentual={restaurante.configuracoes?.taxaServico}
        taxaServicoAtivaExterna={taxaComandaAtiva}
        pedidosExternos={pedidosCliente}
        pixConfig={restaurante.configuracoes?.pixConfig}
        restauranteNome={restaurante.nome}
      />

      {/* MODAL QR CODE DO CLIENTE PARA CONFERÊNCIA SELF-SERVICE */}
      <Dialog open={modalQrSelfServiceAberto} onOpenChange={setModalQrSelfServiceAberto}>
        <DialogContent className="bg-card border border-border rounded-3xl max-w-sm w-[94vw] max-h-[90dvh] overflow-y-auto p-5 pb-safe-bottom space-y-4 shadow-2xl">
          <div className="text-center space-y-1">
            <div className="w-12 h-12 rounded-2xl bg-purple-100 text-[#54236F] mx-auto flex items-center justify-center">
              <QrCode className="w-6 h-6" />
            </div>
            <DialogTitle className="text-lg font-bold text-foreground">
              QR da Comanda • Mesa {numeroMesa}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Apresente este código ao atendente na balança ou balcão para lançar seu consumo.
            </DialogDescription>
          </div>

          {!qrCredencialAtiva ? (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-center space-y-3">
              <p className="text-xs text-amber-950 font-semibold leading-relaxed">
                Para gerar seu QR pessoal com segurança, primeiro valide sua mesa lendo o QR Code físico.
              </p>
              <Button
                type="button"
                onClick={() => {
                  setModalQrSelfServiceAberto(false);
                  setMesaScannerAberto(true);
                }}
                className="w-full h-11 rounded-xl bg-[#54236F] hover:bg-[#431b59] text-white font-bold text-xs"
              >
                Escanear QR Code da Mesa
              </Button>
            </div>
          ) : comandaQrSelfService ? (
            <div className="flex flex-col items-center space-y-3">
              <div className="p-3 bg-white rounded-2xl border-2 border-purple-200 shadow-sm">
                <QRCodeSVG
                  value={comandaQrSelfService.codigo}
                  size={210}
                  level="M"
                  includeMargin={true}
                />
              </div>
              <div className="text-center space-y-0.5">
                <span className="text-sm font-black text-foreground block">
                  {comandaQrSelfService.nomeCliente}
                </span>
                <span className="text-xs text-muted-foreground font-semibold tabular-nums">
                  Mesa {comandaQrSelfService.mesa} • Total atual:{" "}
                  {subtotalComandaBanco.toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  })}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={gerandoQrSelfService}
                onClick={() => void gerarOuAtualizarQrSelfService()}
                className="w-full h-10 rounded-xl text-xs font-bold"
              >
                {gerandoQrSelfService ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Atualizando...
                  </>
                ) : (
                  "Atualizar código QR"
                )}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground block">
                  Seu nome para identificar a comanda *
                </label>
                <Input
                  value={nomeSelfServiceInput}
                  onChange={(e) => setNomeSelfServiceInput(e.target.value)}
                  placeholder="Ex.: Maria Clara"
                  className="h-11 rounded-xl"
                />
              </div>
              <Button
                type="button"
                disabled={gerandoQrSelfService || !nomeSelfServiceInput.trim()}
                onClick={() => void gerarOuAtualizarQrSelfService()}
                className="w-full h-11 rounded-xl bg-[#54236F] hover:bg-[#431b59] text-white font-bold text-xs"
              >
                {gerandoQrSelfService ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                    Abrindo comanda...
                  </>
                ) : (
                  "Gerar QR Code da Comanda"
                )}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL DE LEITURA INTERNA DO QR CODE DA MESA */}
      <MesaScannerModal
        isOpen={mesaScannerAberto}
        onClose={() => setMesaScannerAberto(false)}
        mesaAtual={numeroMesa}
        onMesaDetectada={async (novaMesa, qrCredencialLida) => {
          try {
            const { httpsCallable } = await import("firebase/functions");
            const { functions } = await import("@/lib/firebase");
            const transferir = httpsCallable(functions, "transferirMesaCliente");
            await transferir({
              restauranteId: restaurante.id,
              mesaOrigem: numeroMesa,
              mesaDestino: Number(novaMesa),
              qrCredencial: qrCredencialLida || "",
            });
          } catch (err: any) {
            console.warn("Falha ao transferir comanda para a nova mesa:", err);
            notificarToast(err?.message || "Não foi possível transferir sua comanda para a nova mesa.", "erro");
            return;
          }

          setMesa(novaMesa);
          setQrCredencialAtiva(qrCredencialLida);
          setComandaQrSelfService(null);
          try {
            localStorage.setItem("table_id", String(novaMesa));
            const storageKey = `mayamenu_qr_${restaurante.id}_mesa_${String(novaMesa)}`;
            if (qrCredencialLida) {
              sessionStorage.setItem(storageKey, qrCredencialLida);
            } else {
              sessionStorage.removeItem(storageKey);
            }
            const urlAtual = new URL(window.location.href);
            urlAtual.searchParams.set("mesa", String(novaMesa));
            window.history.replaceState(null, "", urlAtual.toString());
          } catch {
            // Ignora erro de storage/history
          }
        }}
      />

      {/* MODAL 1: COMPROVANTE SEM PAPEL (Aparece primeiro após pagamento) */}
      <Dialog
        open={comprovanteSemPapelAberto}
        onOpenChange={(open) => {
          if (!open) {
            setComprovanteSemPapelAberto(false);
            setContaPagaModal(true);
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="bg-card border border-border rounded-3xl max-w-sm w-[94vw] max-h-[90dvh] overflow-y-auto p-5 pb-safe-bottom space-y-4 shadow-2xl"
        >
          {(() => {
            const baseComprovante = subtotalComprovante > 0 ? subtotalComprovante : subtotalComandaBanco;
            const taxaPct = moduloAtivo("mod.taxa_servico") && taxaComandaAtiva ? (restaurante.configuracoes?.taxaServico ?? 10) : 0;
            const taxaValor = baseComprovante * (taxaPct / 100);
            const totalFinal = baseComprovante + taxaValor;
            const linhasCupom = [
              "========================================",
              `       ${restaurante.nome.toUpperCase()}`,
              "       COMPROVANTE DIGITAL (SEM PAPEL)",
              "========================================",
              `Data/Hora: ${new Date().toLocaleString("pt-BR")}`,
              `Mesa: ${numeroMesa}`,
              `Cliente: ${nomeCliente || "Cliente"}`,
              `Pagamento: ${formatarMetodoPagamento(metodoPagamentoEncerrado)}`,
              "----------------------------------------",
              `Subtotal:      ${baseComprovante.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
              ...(taxaPct > 0
                ? [`Taxa (${taxaPct}%):   ${taxaValor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`]
                : []),
              `TOTAL PAGO:    ${totalFinal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
              "========================================",
              "   Obrigado pela visita! - MAYaMenu",
            ];
            return (
              <>
                <div className="text-center">
                  <DialogTitle className="text-base font-bold text-foreground">Comprovante Sem Papel</DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">Pagamento confirmado</DialogDescription>
                </div>
                <pre className="w-full overflow-x-auto rounded-xl bg-amber-50 text-neutral-900 border border-dashed border-amber-300 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                  {linhasCupom.join("\n")}
                </pre>
                <div className="flex flex-col gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => simularImpressaoTermicaPDF(`Comprovante Digital - ${restaurante.nome}`, linhasCupom)}
                    className="w-full h-11 font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2"
                  >
                    <Receipt className="w-4 h-4 text-primary" />
                    Salvar PDF / Baixar Cupom
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      setComprovanteSemPapelAberto(false);
                      setContaPagaModal(true);
                    }}
                    className="w-full h-11 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs uppercase tracking-wider"
                  >
                    Fechar Comprovante
                  </Button>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* MODAL DE FEEDBACK DE CONTA PAGA COM SUCESSO (Sincronia Garçom -> Cliente) */}
      <Dialog
        open={contaPagaModal}
        onOpenChange={(open) => {
          if (!open) {
            setContaPagaModal(false);
            setSessaoFinalizada(true);
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="bg-card border border-border rounded-3xl max-w-sm w-[94vw] max-h-[90dvh] overflow-y-auto p-6 pb-safe-bottom text-center space-y-5 shadow-2xl"
        >
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div className="space-y-1.5">
            <DialogTitle className="text-xl font-bold text-foreground">
              {metodoPagamentoEncerrado === "pix"
                ? "Pix Recebido com Sucesso!"
                : "Conta Paga com Sucesso!"}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground leading-relaxed">
              {metodoPagamentoEncerrado === "pix"
                ? "Seu pagamento via Pix foi confirmado pelo restaurante. Agradecemos a preferência!"
                : `Seu pagamento foi confirmado pelo restaurante. A comanda da Mesa ${numeroMesa} foi encerrada.`}
            </DialogDescription>
            <p className="text-xs text-primary font-semibold pt-1">
              Muito obrigado pela visita! Volte sempre!
            </p>
          </div>

          {/* COMPARTILHAMENTO */}
          <div className="bg-muted/60 border border-border rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-foreground">Recomendar {restaurante.nome}?</span>
            <button
              type="button"
              onClick={() => {
                const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/r/${encodeURIComponent(restaurante.slug)}` : "";
                if (navigator.share) {
                  navigator.share({ title: restaurante.nome, text: `Recomendo o ${restaurante.nome}!`, url: shareUrl }).catch(() => {});
                } else if (navigator.clipboard && shareUrl) {
                  navigator.clipboard.writeText(shareUrl);
                  notificarToast("Link copiado para compartilhar!", "sucesso");
                }
              }}
              className="min-h-11 px-3.5 py-2 rounded-xl border bg-card border-border text-foreground hover:bg-muted transition-all flex items-center gap-1.5 text-xs font-bold shrink-0"
              aria-label="Compartilhar"
            >
              <Share2 className="w-4 h-4" />
              <span>Compartilhar</span>
            </button>
          </div>

          <div className="pt-2 flex flex-col gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const baseComprovante = subtotalComprovante > 0 ? subtotalComprovante : subtotalComandaBanco;
                const taxaPct = moduloAtivo("mod.taxa_servico") && taxaComandaAtiva ? (restaurante.configuracoes?.taxaServico ?? 10) : 0;
                const taxaValor = baseComprovante * (taxaPct / 100);
                const totalFinal = baseComprovante + taxaValor;
                simularImpressaoTermicaPDF(`Comprovante Digital - ${restaurante.nome}`, [
                  "========================================",
                  `       ${restaurante.nome.toUpperCase()}`,
                  "       COMPROVANTE DIGITAL (SEM PAPEL)",
                  "========================================",
                  `Data/Hora: ${new Date().toLocaleString("pt-BR")}`,
                  `Mesa: ${numeroMesa}`,
                  `Cliente: ${nomeCliente || "Cliente"}`,
                  `Pagamento: ${formatarMetodoPagamento(metodoPagamentoEncerrado)}`,
                  "----------------------------------------",
                  `Subtotal:      ${baseComprovante.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
                  ...(taxaPct > 0
                    ? [`Taxa (${taxaPct}%):   ${taxaValor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`]
                    : []),
                  `TOTAL PAGO:    ${totalFinal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
                  "========================================",
                  "   Obrigado pela visita! - MAYaMenu",
                ]);
              }}
              className="w-full h-11 font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2"
            >
              <Receipt className="w-4 h-4 text-primary" />
              Ver Comprovante Digital
            </Button>

            <Button
              type="button"
              onClick={() => {
                setContaPagaModal(false);
                setSessaoFinalizada(true);
              }}
              className="w-full h-11 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-xs uppercase tracking-wider"
            >
              Concluir
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
