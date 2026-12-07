"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { QrScannerModal } from "./qr-scanner-modal";
import type { TicketPayload } from "@/lib/ticket";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Users,
  QrCode,
  Receipt,
  CheckCircle2,
  Clock,
  Bell,
  ChefHat,
  Utensils,
  WifiOff,
  RefreshCw,
  Loader2,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Square,
  Lock,
  Scale,
} from "lucide-react";
import {
  iniciarTurno,
  pausarTurno,
  encerrarTurno,
  escutarStatusTurno,
  escutarGarconsEmServico,
  type StatusTurno,
} from "@/lib/turno-service";
import { escutarConfigsMesas, salvarConfigMesa, type ConfigMesa } from "@/lib/mesas-service";
import { deleteField } from "firebase/firestore";
import { audioAlertService } from "@/lib/audio-alerts";
import { useCacheMidiaOperacional } from "@/hooks/useCacheMidiaOperacional";
import {
  getColaboradorSessionKey,
  limparSessaoPinSetor,
} from "@/lib/qr-acesso-setor";
import { MesaDetalheModal } from "@/components/salao/mesa-detalhe-modal";
import {
  SelfServiceConferenciaModal,
  type CorrecaoConferenciaSelfService,
  type DestinoConferenciaSelfService,
} from "@/components/salao/self-service-conferencia-modal";
import { useSafeAuth } from "@/context/auth-context";
import { db } from "@/lib/firebase";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import type {
  ComandaCliente,
  ComposicaoItemSnapshot,
  MenuItem,
  ModificadorSelecionadoPedido,
  OpcaoComposicaoGlobal,
  PerfilOperacionalProduto,
  PedidoRodada,
  PedidoComRef,
  SelfServiceLancamentoSnapshot,
  StatusPedido,
} from "@/types";
import { normalizarEspecializacao } from "@/lib/especializacoes";
import { getQuantidadeMesasOperacionais } from "@/lib/licenca-limites";
import { millisOu } from "@/lib/datas";
import { construirMapaMesasSalao } from "@/lib/salao-operacao";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import {
  escutarCardapio,
  escutarComandasSalão,
  escutarOpcoesComposicao,
  escutarPedidosEntregaDiretaProntos,
  marcarComandaPagaFirestore,
  liberarMesaFirestore,
  injetarTicketContingencia,
  atenderGarcomFirestore,
  lancarItemManualFirestore,
  atualizarStatusPedido,
  assumirAtendimentoMesa,
  transferirAtendimentoMesa,
} from "@/lib/restaurante-service";
import {
  escutarFilaOffline,
  drenarFilaOffline,
  iniciarMonitoramentoOffline,
  type PedidoFilaOffline,
} from "@/lib/offline-queue";

// Item de comanda exibido no salão. `refPath` e `statusPedido` vêm do pedido (rodada) de origem
// e permitem marcar o item como entregue diretamente no Firestore.
export interface ItemComandaGarcom {
  nome: string;
  quantidade: number;
  precoFinal: number;
  modificadores?: ModificadorSelecionadoPedido[];
  perfilOperacional?: PerfilOperacionalProduto;
  composicaoSnapshot?: ComposicaoItemSnapshot;
  requerProducao?: boolean;
  pedidoId?: string;
  origem?: "cliente_menu" | "garcom" | "self_service";
  selfServiceSnapshot?: SelfServiceLancamentoSnapshot;
  lancadoPorNome?: string;
  refPath?: string;
  statusPedido?: StatusPedido;
}

export interface ComandaGarcom {
  id: string; // clienteId
  nomeCliente: string;
  subtotal: number;
  status: "pedindo" | "aguardando_pratos" | "conta_pedida" | "pago";
  metodoPagamento?: "pix" | "cartao_garcom" | "dinheiro_garcom" | "balcao";
  itens: ItemComandaGarcom[];
  chamadoGarcom?: {
    ativo: boolean;
    solicitadoEm?: any;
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

export interface MesaOperacional {
  numero: number;
  status: "livre" | "ocupada" | "conta_pedida" | "paga_ocupada";
  chamandoGarcom?: boolean;
  alertaUpsell?: boolean;
  pagoEm?: any;
  comandas: ComandaGarcom[];
  garcomResponsavel?: {
    uid: string;
    nome: string;
    fotoUrl?: string;
    assumidoEm?: any;
    transferidoDe?: string;
  };
}

export const TEMPO_TOLERANCIA_MINUTOS = 15;

export const MESAS_INICIAIS: MesaOperacional[] = [
  {
    numero: 12,
    status: "conta_pedida",
    comandas: [
      {
        id: "cli-cliente-a",
        nomeCliente: "Cliente A",
        subtotal: 67.0,
        status: "conta_pedida",
        itens: [
          {
            nome: "MAYaBurger Especial",
            quantidade: 1,
            precoFinal: 38.0,
            modificadores: [{ grupo: "Ponto da Carne", opcao: "Ao Ponto" }],
          },
          {
            nome: "Coquetel Sunburst Maya",
            quantidade: 1,
            precoFinal: 29.0,
          },
        ],
      },
      {
        id: "cli-cliente-b",
        nomeCliente: "Cliente B",
        subtotal: 54.0,
        status: "conta_pedida",
        itens: [
          {
            nome: "Pizza Napolitana Rústica",
            quantidade: 1,
            precoFinal: 54.0,
          },
        ],
      },
    ],
  },
  {
    numero: 4,
    status: "ocupada",
    comandas: [
      {
        id: "cli-cliente-c",
        nomeCliente: "Cliente C",
        subtotal: 62.0,
        status: "aguardando_pratos",
        itens: [
          {
            nome: "Pizza Napolitana Rústica",
            quantidade: 1,
            precoFinal: 62.0,
            modificadores: [{ grupo: "Borda Recheada", opcao: "Catupiry Original" }],
          },
        ],
      },
    ],
  },
  {
    numero: 7,
    status: "ocupada",
    comandas: [
      {
        id: "cli-cliente-d",
        nomeCliente: "Cliente D",
        subtotal: 22.0,
        status: "pedindo",
        itens: [
          {
            nome: "Gelato Pistache & Frutas Vermelhas",
            quantidade: 1,
            precoFinal: 22.0,
          },
        ],
      },
    ],
  },
  { numero: 1, status: "livre", comandas: [] },
  { numero: 2, status: "livre", comandas: [] },
  { numero: 3, status: "livre", comandas: [] },
  { numero: 5, status: "livre", comandas: [] },
  { numero: 6, status: "livre", comandas: [] },
  { numero: 8, status: "livre", comandas: [] },
];

export function GarcomView({
  restauranteId,
  slug = "demo",
  nomeRestaurante = "MAYaMenu",
  isSandbox = false,
  dadosIniciais,
}: {
  restauranteId?: string;
  slug?: string;
  nomeRestaurante?: string;
  isSandbox?: boolean;
  dadosIniciais?: MesaOperacional[];
}) {
  const auth = useSafeAuth();
  const restaurante = auth?.restaurante;
  const user = auth?.user;
  const { quantidadeSalao: maxMesas } = getQuantidadeMesasOperacionais(restaurante);

  // Trava de Autoatendimento (Modo Balcão): apenas sinaliza; o retorno visual ocorre após todos os hooks
  const modoOperacao = restaurante?.configuracoes?.modoOperacao || "hibrido";
  const ehModoAutoatendimento = modoOperacao === "balcao";
  const bloqueadoPorAutoatendimento = ehModoAutoatendimento && !isSandbox;

  const [mesas, setMesas] = useState<MesaOperacional[]>(() => {
    if (dadosIniciais !== undefined) return dadosIniciais;
    if (isSandbox) return MESAS_INICIAIS;
    const mapaLimpo: MesaOperacional[] = [];
    for (let i = 1; i <= maxMesas; i++) {
      mapaLimpo.push({ numero: i, status: "livre", comandas: [] });
    }
    return mapaLimpo;
  });
  const [comandas, setComandas] = useState<(ComandaCliente & { refPath?: string })[]>([]);
  const [mesaSelecionada, setMesaSelecionada] = useState<MesaOperacional | null>(null);
  const [scannerAberto, setScannerAberto] = useState(false);
  const [feedbackInjecao, setFeedbackInjecao] = useState<string | null>(null);

  const [pedidosKdsProntos, setPedidosKdsProntos] = useState<
    Array<PedidoComRef & { pedidoRefPath?: string; entregaDireta?: boolean; itensEntregaDireta?: Array<{ nome: string; quantidade: number }> }>
  >([]);
  const [pedidosEntregaDiretaProntos, setPedidosEntregaDiretaProntos] = useState<
    Array<PedidoComRef & { pedidoRefPath?: string; entregaDireta?: boolean; itensEntregaDireta?: Array<{ nome: string; quantidade: number }> }>
  >([]);
  const [atualizandoPedidoId, setAtualizandoPedidoId] = useState<string | null>(null);
  const chamadosAtivosRef = useRef<Set<string> | null>(null);
  const prontosNotificadosRef = useRef<Set<string> | null>(null);

  const [pedidosOffline, setPedidosOffline] = useState<PedidoFilaOffline[]>([]);
  const [sincronizandoOffline, setSincronizandoOffline] = useState(false);
  const [audioAtivo, setAudioAtivo] = useState(true);

  // Estados de Turno e Identidade do Garçom
  const [colaboradorAtivo, setColaboradorAtivo] = useState<{ uid?: string; nome?: string; fotoUrl?: string } | null>(null);
  const [statusTurno, setStatusTurno] = useState<StatusTurno>("fora_de_turno");
  const [garconsAtivos, setGarconsAtivos] = useState<Array<{ uid: string; nome: string; fotoUrl?: string }>>([]);
  const [alterandoTurno, setAlterandoTurno] = useState(false);
  const [configsMesas, setConfigsMesas] = useState<Record<number, ConfigMesa>>({});
  const [cardapioRestaurante, setCardapioRestaurante] = useState<MenuItem[]>([]);
  const [opcoesGlobais, setOpcoesGlobais] = useState<OpcaoComposicaoGlobal[]>([]);
  const [conferenciaSelfServiceAlvo, setConferenciaSelfServiceAlvo] = useState<{
    destino: DestinoConferenciaSelfService | null;
    correcao?: CorrecaoConferenciaSelfService | null;
  } | null>(null);
  const [carregandoMesas, setCarregandoMesas] = useState<boolean>(() => Boolean(restauranteId || slug));

  const ehAcaiteria = normalizarEspecializacao(restaurante?.especializacao) === "acaiteria";
  const configSelfService = restaurante?.configuracoes?.selfService;

  // Escuta configurações estruturais de mesas (ativas, reservas, praças), cardápio e biblioteca compartilhada
  useEffect(() => {
    const restId = restauranteId || restaurante?.id;
    if (!restId) return;
    const unsubMesas = escutarConfigsMesas(restId, (dados) => {
      setConfigsMesas(dados);
    });
    const unsubCardapio = escutarCardapio(restId, (itens) => {
      setCardapioRestaurante(itens);
    });
    const unsubOpcoes = escutarOpcoesComposicao(restId, (opcoes) => {
      setOpcoesGlobais(opcoes);
    });
    return () => {
      unsubMesas();
      unsubCardapio();
      unsubOpcoes();
    };
  }, [restauranteId, restaurante?.id]);

  // Carrega dados da sessão do colaborador (chave escopada por tenant, com fallback legado)
  useEffect(() => {
    const restId = restauranteId || restaurante?.id || slug || restaurante?.slug;
    const salvo =
      (restId ? sessionStorage.getItem(getColaboradorSessionKey("garcom", restId)) : null) ||
      sessionStorage.getItem("mayamenu_colaborador_garcom");
    if (salvo) {
      try {
        setColaboradorAtivo(JSON.parse(salvo));
      } catch {}
    } else if (user) {
      setColaboradorAtivo({
        uid: user.uid,
        nome: user.displayName || "Garçom",
        fotoUrl: user.photoURL || undefined,
      });
    }
  }, [user, restauranteId, restaurante?.id, slug, restaurante?.slug]);

  // Escuta status do turno do garçom logado e lista de garçons em serviço
  useEffect(() => {
    const restId = restauranteId || restaurante?.id;
    const uid = colaboradorAtivo?.uid || user?.uid;
    if (!restId || !uid) return;

    const unsubTurno = escutarStatusTurno(restId, uid, (st) => {
      setStatusTurno(st);
      if (st === "fora_de_turno" || st === "pausa") {
        audioAlertService.setHabilitado(false);
        setAudioAtivo(false);
      }
    });

    const unsubGarcons = escutarGarconsEmServico(restId, (lista) => {
      setGarconsAtivos(lista);
    });

    return () => {
      unsubTurno();
      unsubGarcons();
    };
  }, [restauranteId, restaurante?.id, colaboradorAtivo?.uid, user?.uid]);

  // Pré-cache operacional leve de mídia da equipe e identidade da loja no app do Garçom
  useCacheMidiaOperacional(
    restauranteId || restaurante?.id,
    [
      restaurante?.configuracoes?.logoUrl,
      colaboradorAtivo?.fotoUrl,
      ...garconsAtivos.map((g) => g.fotoUrl),
    ],
    Boolean(restauranteId || restaurante?.id)
  );

  const handleIniciarTurno = async () => {
    const restId = restauranteId || restaurante?.id;
    const uid = colaboradorAtivo?.uid || user?.uid;
    if (!restId || !uid) return;
    setAlterandoTurno(true);
    try {
      await iniciarTurno(restId, uid);
      audioAlertService.setHabilitado(true);
      setAudioAtivo(true);
    } catch (e) {
      console.warn("Falha ao iniciar turno:", e);
    } finally {
      setAlterandoTurno(false);
    }
  };

  const handlePausarTurno = async () => {
    const restId = restauranteId || restaurante?.id;
    const uid = colaboradorAtivo?.uid || user?.uid;
    if (!restId || !uid) return;
    setAlterandoTurno(true);
    try {
      await pausarTurno(restId, uid);
    } catch (e) {
      console.warn("Falha ao pausar turno:", e);
    } finally {
      setAlterandoTurno(false);
    }
  };

  const handleEncerrarTurno = async () => {
    const restId = restauranteId || restaurante?.id;
    const uid = colaboradorAtivo?.uid || user?.uid;
    if (!restId || !uid) return;
    const confirmou = await confirmarAcao({
      titulo: "Encerrar turno de serviço",
      descricao: "Deseja realmente encerrar seu serviço por hoje?",
      textoConfirmar: "Encerrar turno",
    });
    if (!confirmou) return;
    setAlterandoTurno(true);
    try {
      await encerrarTurno(restId, uid);
    } catch (e) {
      console.warn("Falha ao encerrar turno:", e);
    } finally {
      setAlterandoTurno(false);
    }
  };

  const handleBloquearTerminal = async () => {
    const confirmou = await confirmarAcao({
      titulo: "Bloquear terminal",
      descricao: "Deseja bloquear este aparelho e trocar o atendente com PIN ou crachá?",
      textoConfirmar: "Bloquear terminal",
    });
    if (!confirmou) return;
    const restId = restauranteId || restaurante?.id || slug || restaurante?.slug;
    limparSessaoPinSetor("garcom", restId);
    // Limpa todas as chaves de desbloqueio de garçom nesta aba para garantir bloqueio real
    limparSessaoPinSetor("garcom");
    window.location.reload();
  };

  useEffect(() => {
    setAudioAtivo(audioAlertService.isHabilitado());
  }, []);

  // Monitoramento e escuta reativa da fila offline (IndexedDB)
  useEffect(() => {
    const idBusca = restauranteId || restaurante?.id || slug || restaurante?.slug;
    const pararMonitoramento = iniciarMonitoramentoOffline(idBusca);
    const pararEscuta = escutarFilaOffline((fila) => {
      setPedidosOffline(fila);
    }, idBusca);

    return () => {
      pararMonitoramento();
      pararEscuta();
    };
  }, [restauranteId, restaurante?.id, slug, restaurante?.slug]);

  const handleForcarDrenagem = async () => {
    if (sincronizandoOffline) return;
    setSincronizandoOffline(true);
    try {
      const idBusca = restauranteId || restaurante?.id || slug || restaurante?.slug;
      await drenarFilaOffline(idBusca);
    } catch (err) {
      console.warn("Erro ao sincronizar fila offline manualmente:", err);
    } finally {
      setSincronizandoOffline(false);
    }
  };

  // 1. Escuta comandas ativas (arquivada == false) via helper unificado e reconstrói mesas fora de updaters
  useEffect(() => {
    if (bloqueadoPorAutoatendimento) return;
    const idBusca = restaurante?.id || restauranteId || slug || restaurante?.slug;
    if (!idBusca) return;

    chamadosAtivosRef.current = null;

    const unsub = escutarComandasSalão(idBusca, (lista) => {
      const chamadosAtuais = new Set<string>();
      let temNovoChamado = false;

      for (const c of lista) {
        if (c.chamadoGarcom?.ativo) {
          const chave = `${c.mesa}_${c.id}`;
          chamadosAtuais.add(chave);
          if (chamadosAtivosRef.current !== null && !chamadosAtivosRef.current.has(chave)) {
            temNovoChamado = true;
          }
        }
      }
      chamadosAtivosRef.current = chamadosAtuais;
      if (temNovoChamado) {
        audioAlertService.tocarChamadoGarcom();
      }

      const mapa = construirMapaMesasSalao(lista, maxMesas);
      setComandas(lista);
      setMesas(Array.from(mapa.values()));
      setCarregandoMesas(false);
      setMesaSelecionada((prevSelecionada) => {
        if (!prevSelecionada) return null;
        return mapa.get(prevSelecionada.numero) || {
          numero: prevSelecionada.numero,
          status: "livre",
          comandas: [],
        };
      });
    });

    return () => unsub();
  }, [restauranteId, restaurante?.id, slug, restaurante?.slug, maxMesas, bloqueadoPorAutoatendimento]);

  // 2. Escuta tickets prontos em kds_tickets
  useEffect(() => {
    if (bloqueadoPorAutoatendimento) return;
    const idBusca = restaurante?.id || restauranteId || slug || restaurante?.slug;
    if (!idBusca) return;

    const q = query(
      collection(db, "restaurantes", idBusca, "kds_tickets"),
      where("status", "==", "pronto")
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const prontos: Array<
          PedidoComRef & {
            pedidoRefPath?: string;
            entregaDireta?: boolean;
            itensEntregaDireta?: Array<{ nome: string; quantidade: number }>;
          }
        > = [];

        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as PedidoRodada & {
            pedidoRefPath?: string;
            itensEntregaDireta?: Array<{ nome: string; quantidade: number }>;
          };
          if (data.status === "pronto") {
            prontos.push({
              ...data,
              id: docSnap.id,
              refPath: docSnap.ref.path,
              pedidoRefPath: data.pedidoRefPath,
              entregaDireta: false,
            });
          }
        });

        prontos.sort((a, b) => millisOu(a.criadoEm) - millisOu(b.criadoEm));
        setPedidosKdsProntos(prontos);
      },
      (err) => {
        console.warn("Aviso ao escutar pedidos prontos na cozinha:", err);
        setPedidosKdsProntos([]);
      }
    );

    return () => unsub();
  }, [restauranteId, restaurante?.id, slug, restaurante?.slug, bloqueadoPorAutoatendimento]);

  // 2b. Escuta pedidos de entrega direta que nascem prontos sem passar por kds_tickets
  const chaveComandasEntrega = useMemo(
    () =>
      comandas
        .filter((c) => c.status !== "pago" && c.mesa !== undefined && c.mesa !== null)
        .map((c) => `${c.mesa}:${c.id}`)
        .sort()
        .join("|"),
    [comandas]
  );

  useEffect(() => {
    if (bloqueadoPorAutoatendimento) return;
    const idBusca = restaurante?.id || restauranteId || slug || restaurante?.slug;
    if (!idBusca) return;
    if (!chaveComandasEntrega) {
      return;
    }

    const listaComandas = chaveComandasEntrega
      .split("|")
      .filter(Boolean)
      .map((token) => {
        const sep = token.indexOf(":");
        return { mesa: token.slice(0, sep), id: token.slice(sep + 1) };
      })
      .filter((item) => item.mesa && item.id);

    const unsub = escutarPedidosEntregaDiretaProntos(
      idBusca,
      listaComandas,
      (lista) => {
        setPedidosEntregaDiretaProntos(lista);
      }
    );

    return () => unsub();
  }, [
    restauranteId,
    restaurante?.id,
    slug,
    restaurante?.slug,
    bloqueadoPorAutoatendimento,
    chaveComandasEntrega,
  ]);

  const pedidosProntos = useMemo(() => {
    const mapa = new Map<
      string,
      PedidoComRef & {
        pedidoRefPath?: string;
        entregaDireta?: boolean;
        itensEntregaDireta?: Array<{ nome: string; quantidade: number }>;
      }
    >();
    const listaEntrega = chaveComandasEntrega ? pedidosEntregaDiretaProntos : [];
    for (const p of [...pedidosKdsProntos, ...listaEntrega]) {
      if (!mapa.has(p.id)) {
        mapa.set(p.id, p);
      }
    }
    return Array.from(mapa.values()).sort((a, b) => millisOu(a.criadoEm) - millisOu(b.criadoEm));
  }, [pedidosKdsProntos, pedidosEntregaDiretaProntos, chaveComandasEntrega]);

  useEffect(() => {
    if (bloqueadoPorAutoatendimento) return;
    const idsAtuais = new Set(pedidosProntos.map((p) => p.id));
    let temNovoPronto = false;
    if (prontosNotificadosRef.current !== null) {
      for (const id of idsAtuais) {
        if (!prontosNotificadosRef.current.has(id)) {
          temNovoPronto = true;
          break;
        }
      }
    }
    prontosNotificadosRef.current = idsAtuais;
    if (temNovoPronto) {
      audioAlertService.tocarPedidoPronto();
    }
  }, [pedidosProntos, bloqueadoPorAutoatendimento]);

  // Carimbar pedido como entregue (atualiza kds_tickets e pedidos atomicamente)
  const handleMarcarEntregue = async (
    refPath: string,
    pedidoId: string,
    pedidoRefPath?: string
  ) => {
    setAtualizandoPedidoId(pedidoId);
    try {
      await atualizarStatusPedido(refPath, "entregue", { pedidoRefPath });
    } catch (err) {
      console.error("Falha ao marcar pedido como entregue:", err);
    } finally {
      setAtualizandoPedidoId(null);
    }
  };

  // Atender chamado do garçom
  const handleAtenderGarcom = async (mesaNumero: number, clienteId: string) => {
    // Atualização otimista local
    setMesas((prev) =>
      prev.map((m) => {
        if (m.numero === mesaNumero) {
          const novasComandas = m.comandas.map((c) =>
            c.id === clienteId && c.chamadoGarcom
              ? { ...c, chamadoGarcom: { ...c.chamadoGarcom, ativo: false } }
              : c
          );
          const aindaTemChamado = novasComandas.some((c) => c.chamadoGarcom?.ativo);
          return {
            ...m,
            chamandoGarcom: aindaTemChamado,
            comandas: novasComandas,
          };
        }
        return m;
      })
    );

    setMesaSelecionada((prev) => {
      if (!prev || prev.numero !== mesaNumero) return prev;
      const novasComandas = prev.comandas.map((c) =>
        c.id === clienteId && c.chamadoGarcom
          ? { ...c, chamadoGarcom: { ...c.chamadoGarcom, ativo: false } }
          : c
      );
      const aindaTemChamado = novasComandas.some((c) => c.chamadoGarcom?.ativo);
      return {
        ...prev,
        chamandoGarcom: aindaTemChamado,
        comandas: novasComandas,
      };
    });

    if (restauranteId) {
      try {
        await atenderGarcomFirestore(restauranteId, mesaNumero, clienteId);
      } catch (err) {
        console.warn("Falha ao desarmar chamado do garçom no Firestore:", err);
      }
    }
  };

  // Confirma o pagamento no backend antes de atualizar a interface.
  const handleMarcarComoPago = async (mesaNumero: number, clienteId: string): Promise<boolean> => {
    const idRestauranteFinal = restauranteId || restaurante?.id;
    if (!idRestauranteFinal) return false;
    try {
      await marcarComandaPagaFirestore(idRestauranteFinal, mesaNumero, clienteId);
    } catch (err) {
      console.error("Falha ao confirmar pagamento da comanda no backend:", err);
      notificarToast(err instanceof Error ? err.message : "Não foi possível confirmar o pagamento.", "erro");
      return false;
    }

    setMesas((prev) =>
      prev.map((m) => {
        if (m.numero !== mesaNumero) return m;
        const comandas = m.comandas.map((c) =>
          c.id === clienteId ? { ...c, status: "pago" as const } : c
        );
        const todasPagas = comandas.every((c) => c.status === "pago");
        return { ...m, status: todasPagas ? ("paga_ocupada" as const) : m.status, comandas };
      })
    );
    setMesaSelecionada((prev) => {
      if (!prev || prev.numero !== mesaNumero) return prev;
      const comandas = prev.comandas.map((c) =>
        c.id === clienteId ? { ...c, status: "pago" as const } : c
      );
      const todasPagas = comandas.every((c) => c.status === "pago");
      return { ...prev, status: todasPagas ? ("paga_ocupada" as const) : prev.status, comandas };
    });
    return true;
  };

  // Libera somente após confirmação do backend; nunca limpa estado otimista antes do commit.
  const handleLiberarMesa = async (mesaNumero: number): Promise<boolean> => {
    const mesaAlvo = mesas.find((m) => m.numero === mesaNumero);
    const comandasIds = mesaAlvo ? mesaAlvo.comandas.map((c) => c.id) : [];
    const idRestauranteFinal = restauranteId || restaurante?.id;
    if (!idRestauranteFinal || comandasIds.length === 0) {
      notificarToast("Não há comandas identificadas para liberar esta mesa.", "aviso");
      return false;
    }
    // O backend é a autoridade sobre o estado pago; não usar snapshot React possivelmente defasado.
    try {
      await liberarMesaFirestore(idRestauranteFinal, mesaNumero, comandasIds);
    } catch (err: any) {
      console.warn("Falha ao liberar mesa no Firestore:", err);
      notificarToast("Erro ao liberar: " + (err?.message || "Falha na comunicação com o servidor"), "erro");
      return false;
    }

    setMesas((prev) =>
      prev.map((m) => (m.numero === mesaNumero ? { ...m, status: "livre", comandas: [] } : m))
    );
    setMesaSelecionada(null);
    return true;
  };

  // Garçom assume o atendimento das comandas ativas de uma mesa
  const handleAssumirMesa = async (mesaNumero: number) => {
    const idRest = restauranteId || restaurante?.id;
    const garcomAtual = colaboradorAtivo || (user ? { uid: user.uid, nome: user.displayName || "Garçom" } : null);
    if (!idRest || !garcomAtual?.uid) return;

    try {
      await assumirAtendimentoMesa(idRest, mesaNumero, {
        uid: garcomAtual.uid,
        nome: garcomAtual.nome || "Garçom",
        fotoUrl: garcomAtual.fotoUrl,
      });

      const dadosGarcom = {
        uid: garcomAtual.uid,
        nome: garcomAtual.nome || "Garçom",
        fotoUrl: garcomAtual.fotoUrl,
      };

      setMesas((prev) =>
        prev.map((m) =>
          m.numero === mesaNumero
            ? {
                ...m,
                chamandoGarcom: false,
                garcomResponsavel: dadosGarcom,
                comandas: m.comandas.map((c) => ({
                  ...c,
                  chamadoGarcom: { ativo: false },
                  garcomResponsavel: dadosGarcom,
                })),
              }
            : m
        )
      );

      if (mesaSelecionada?.numero === mesaNumero) {
        setMesaSelecionada((prev) =>
          prev
            ? {
                ...prev,
                chamandoGarcom: false,
                garcomResponsavel: dadosGarcom,
                comandas: prev.comandas.map((c) => ({
                  ...c,
                  chamadoGarcom: { ativo: false },
                  garcomResponsavel: dadosGarcom,
                })),
              }
            : null
        );
      }
    } catch (err) {
      console.error("Falha ao assumir atendimento da mesa:", err);
      notificarToast("Erro ao assumir a mesa. Tente novamente.", "erro");
    }
  };

  // Transfere o atendimento da mesa para outro garçom em serviço
  const handleTransferirMesa = async (
    mesaNumero: number,
    novoGarcom: { uid: string; nome: string; fotoUrl?: string }
  ) => {
    const idRest = restauranteId || restaurante?.id;
    const garcomAtualNome = colaboradorAtivo?.nome || user?.displayName || "Garçom";
    if (!idRest) return;

    try {
      await transferirAtendimentoMesa(idRest, mesaNumero, novoGarcom, garcomAtualNome);

      setMesas((prev) =>
        prev.map((m) =>
          m.numero === mesaNumero
            ? {
                ...m,
                garcomResponsavel: novoGarcom,
                comandas: m.comandas.map((c) => ({
                  ...c,
                  garcomResponsavel: {
                    ...novoGarcom,
                    transferidoDe: garcomAtualNome,
                  },
                })),
              }
            : m
        )
      );

      if (mesaSelecionada?.numero === mesaNumero) {
        setMesaSelecionada((prev) =>
          prev
            ? {
                ...prev,
                garcomResponsavel: novoGarcom,
                comandas: prev.comandas.map((c) => ({
                  ...c,
                  garcomResponsavel: {
                    ...novoGarcom,
                    transferidoDe: garcomAtualNome,
                  },
                })),
              }
            : null
        );
      }
      notificarToast(`Mesa ${mesaNumero} transferida com sucesso para ${novoGarcom.nome}!`, "sucesso");
    } catch (err) {
      console.error("Falha ao transferir mesa:", err);
      notificarToast("Erro ao transferir a mesa. Tente novamente.", "erro");
    }
  };

  // Injetar pedido resgatado pelo leitor de QR de contingência diretamente no Firestore (MAYa Sync-QR)
  const handleTicketLido = async (ticket: TicketPayload) => {
    const mesaNum = Number(ticket.t) || 1;
    if (!restauranteId) {
      setFeedbackInjecao("Não foi possível identificar o restaurante para registrar o pedido.");
      return;
    }

    try {
      // O backend valida permissão, mesa, disponibilidade dos itens e recalcula os preços.
      // Só refletimos sucesso na interface depois da confirmação da transação.
      const pedidoConfirmado = await injetarTicketContingencia(restauranteId, {
        id: ticket.id,
        mesa: mesaNum,
        clienteId: ticket.c.id,
        nomeCliente: ticket.c.n,
        itens: ticket.i.map((it) => ({
          menuItemId: it.id,
          quantidade: it.q,
          modificadores: it.m?.map(([g, o]) => ({ grupo: g, opcao: o })),
          observacoes: it.o,
        })),
      });

      setFeedbackInjecao(`Pedido de ${ticket.c.n} registrado na Mesa ${mesaNum}. Total validado: ${pedidoConfirmado.subtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`);
    } catch (err) {
      console.error("Falha ao registrar pedido de contingência no backend:", err);
      setFeedbackInjecao("Pedido não registrado. Verifique a mesa, os itens e a conexão antes de tentar novamente.");
    }
    setTimeout(() => setFeedbackInjecao(null), 5000);
  };

  const mesasComContaPedida = useMemo(
    () => mesas.filter((m) => m.status === "conta_pedida").length,
    [mesas]
  );
  const mesasOfflineSet = useMemo(
    () => new Set(pedidosOffline.map((p) => Number(p.mesaNumero))),
    [pedidosOffline]
  );

  if (bloqueadoPorAutoatendimento) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-card border border-border rounded-3xl p-8 shadow-sm flex flex-col items-center">
          <div className="p-4 bg-primary/10 rounded-2xl mb-4">
            <Utensils className="w-10 h-10 text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight mb-2">
            Restaurante em Modo Autoatendimento
          </h1>
          <p className="text-sm text-muted-foreground mb-8 leading-relaxed">
            {ehAcaiteria
              ? "O atendimento por garçons está desativado para este estabelecimento. Os pedidos são gerenciados pela Estação de Montagem e retirados no balcão."
              : "O atendimento por garçons está desativado para este estabelecimento. Os pedidos são gerenciados diretamente pelo Monitor da Cozinha e retirados no balcão."}
          </p>
          <Link
            href="/admin"
            className={cn(
              buttonVariants({ variant: "default" }),
              "h-12 px-6 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl shadow-xs inline-flex items-center justify-center"
            )}
          >
            Voltar ao Painel Admin
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground p-4 sm:p-6 flex flex-col">
      {/* CABEÇALHO DA VISÃO DO GARÇOM */}
      <header className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-primary rounded-2xl shadow-sm">
            <Receipt className="w-6 h-6 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Mapa de Mesas do Salão</h1>
            <p className="text-xs text-muted-foreground">
              {nomeRestaurante} • Visão do Garçom & Fechamento de Contas
            </p>
          </div>
        </div>

        {/* BOTÃO DE CONTINGÊNCIA & STATUS OFFLINE */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* IDENTIDADE DO GARÇOM & STATUS DO TURNO */}
          <div className="flex items-center gap-2 p-1.5 sm:px-3 sm:py-1.5 rounded-xl bg-card border border-border shadow-xs text-xs">
            {colaboradorAtivo?.fotoUrl ? (
              <img
                src={colaboradorAtivo.fotoUrl}
                alt={colaboradorAtivo.nome || "Garçom"}
                className="w-7 h-7 rounded-full object-cover border border-border"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-primary/15 text-primary font-bold text-xs flex items-center justify-center">
                {colaboradorAtivo?.nome ? colaboradorAtivo.nome[0].toUpperCase() : "G"}
              </div>
            )}
            <div className="flex flex-col text-left pr-1">
              <span className="font-bold leading-tight text-foreground truncate max-w-[110px] sm:max-w-[150px]">
                {colaboradorAtivo?.nome || "Garçom"}
              </span>
              <div className="flex items-center gap-1.5">
                {statusTurno === "em_servico" ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 motion-safe:animate-ping" />
                    Em Serviço
                  </span>
                ) : statusTurno === "pausa" ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                    Em Pausa
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground">
                    <span className="w-1.5 h-1.5 rounded-full bg-neutral-500" />
                    Fora de Turno
                  </span>
                )}
              </div>
            </div>

            {/* Ações Rápidas de Turno (>= 44px) */}
            <div className="flex items-center gap-1 border-l border-border pl-2">
              {statusTurno === "em_servico" ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={alterandoTurno}
                    onClick={handlePausarTurno}
                    aria-label="Pausar serviço"
                    title="Pausar serviço (refeição ou descanso)"
                    className="min-h-11 min-w-11 px-2.5 text-xs text-amber-900 hover:text-amber-950 hover:bg-amber-50 rounded-xl flex items-center gap-1"
                  >
                    <Pause className="w-4 h-4" />
                    <span className="hidden md:inline">Pausar</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={alterandoTurno}
                    onClick={handleEncerrarTurno}
                    aria-label="Encerrar turno de serviço"
                    title="Encerrar turno de serviço"
                    className="min-h-11 min-w-11 px-2.5 text-xs text-neutral-700 hover:text-destructive hover:bg-red-50 rounded-xl flex items-center gap-1"
                  >
                    <Square className="w-4 h-4" />
                    <span className="hidden md:inline">Encerrar</span>
                  </Button>
                </>
              ) : statusTurno === "pausa" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={alterandoTurno}
                  onClick={handleIniciarTurno}
                  title="Retomar serviço ativo"
                  className="min-h-11 px-3 text-xs text-emerald-800 hover:text-emerald-950 hover:bg-emerald-50 rounded-xl flex items-center gap-1 font-bold"
                >
                  <Play className="w-4 h-4 fill-emerald-700" />
                  <span>Retomar</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={alterandoTurno}
                  onClick={handleIniciarTurno}
                  title="Abrir turno de serviço"
                  className="min-h-11 px-3 text-xs text-emerald-800 hover:text-emerald-950 hover:bg-emerald-50 rounded-xl flex items-center gap-1 font-bold"
                >
                  <Play className="w-4 h-4 fill-emerald-700" />
                  <span>Iniciar</span>
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleBloquearTerminal}
                aria-label="Bloquear terminal e trocar colaborador"
                title="Bloquear terminal e trocar colaborador com PIN"
                className="min-h-11 px-2.5 ml-1.5 border-border bg-muted/40 hover:bg-muted text-foreground rounded-xl flex items-center gap-1.5 text-xs font-bold"
              >
                <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="hidden md:inline">Bloquear</span>
              </Button>
            </div>
          </div>

          {/* INDICADOR DE GARÇONS EM SERVIÇO */}
          {garconsAtivos.length > 0 && (
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-card border border-border text-xs text-muted-foreground" title="Total de garçons em serviço ativo no momento">
              <Users className="w-3.5 h-3.5 text-emerald-700" />
              <span className="font-bold text-foreground tabular-nums">{garconsAtivos.length}</span>
              <span>no salão</span>
            </div>
          )}
          {pedidosOffline.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold shadow-xs">
              <WifiOff className="w-4 h-4 text-amber-800 shrink-0 animate-pulse" />
              <span className="tabular-nums">
                {pedidosOffline.length} {pedidosOffline.length === 1 ? "pedido offline" : "pedidos offline"}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={sincronizandoOffline}
                onClick={handleForcarDrenagem}
                className="h-9 px-2.5 text-xs uppercase font-bold text-amber-900 hover:text-amber-950 hover:bg-amber-200/70 rounded-lg flex items-center gap-1 transition-all"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sincronizandoOffline ? "animate-spin" : ""}`} />
                <span>{sincronizandoOffline ? "Sincronizando..." : "Sincronizar"}</span>
              </Button>
            </div>
          )}

          {/* BOTÃO MUDO / ÁUDIO DO SALÃO */}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const novo = !audioAtivo;
              audioAlertService.setHabilitado(novo);
              setAudioAtivo(novo);
            }}
            className={`h-11 px-3.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all ${
              audioAtivo
                ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                : "bg-muted border-border text-muted-foreground"
            }`}
            title={audioAtivo ? "Alertas sonoros ativados" : "Alertas sonoros silenciados"}
          >
            {audioAtivo ? <Volume2 className="w-4 h-4 text-emerald-700" /> : <VolumeX className="w-4 h-4 text-muted-foreground" />}
            <span className="hidden sm:inline">{audioAtivo ? "Som Ativo" : "Silenciado"}</span>
          </Button>

          {configSelfService?.ativo && !isSandbox && (
            <Button
              type="button"
              onClick={() => setConferenciaSelfServiceAlvo({ destino: null, correcao: null })}
              className="h-11 px-4 bg-[#54236F] hover:bg-[#431b59] text-white font-bold text-xs rounded-xl flex items-center gap-2 shadow-xs transition-all"
            >
              <Scale className="w-4 h-4" />
              <span>Conferir Self-Service</span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => setScannerAberto(true)}
            className="h-11 px-4 bg-card border-border hover:bg-muted text-primary font-bold text-xs rounded-xl flex items-center gap-2 shadow-xs transition-all"
          >
            <QrCode className="w-4 h-4 text-primary" />
            <span>Ler QR Code (Contingência)</span>
          </Button>
        </div>
      </header>

      {/* BANNER DE STATUS DE TURNO DO GARÇOM */}
      {statusTurno === "fora_de_turno" && (
        <div className="mt-4 p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-amber-950">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-200/70 border border-amber-300 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5 text-amber-900" />
            </div>
            <div className="text-left">
              <h3 className="text-sm font-bold text-foreground">Você está Fora de Serviço</h3>
              <p className="text-xs text-muted-foreground">
                Inicie seu serviço para se tornar apto a aceitar mesas e receber alertas sonoros de chamados.
              </p>
            </div>
          </div>
          <Button
            type="button"
            disabled={alterandoTurno}
            onClick={handleIniciarTurno}
            className="w-full sm:w-auto h-11 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all shrink-0"
          >
            {alterandoTurno ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4 fill-white" />
            )}
            <span>Iniciar Serviço Agora</span>
          </Button>
        </div>
      )}

      {statusTurno === "pausa" && (
        <div className="mt-4 p-3 rounded-2xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-950 font-bold">
            <Pause className="w-4 h-4 text-amber-800 shrink-0" />
            <span>Serviço em pausa (refeição/descanso). Alertas sonoros silenciados temporariamente.</span>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={alterandoTurno}
            onClick={handleIniciarTurno}
            className="h-10 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shrink-0 flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            <span>Retomar</span>
          </Button>
        </div>
      )}

      {/* ALERTA DE SUCESSO DE INJEÇÃO */}
      {feedbackInjecao && (
        <div className="mt-4 p-3 bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 flex-shrink-0" />
          <span>{feedbackInjecao}</span>
        </div>
      )}

      {/* BANDEJA DE AVISOS DE ENTREGA (PRATOS PRONTOS NA COZINHA — ESMERALDA ALINHADO AO KDS) */}
      {pedidosProntos.length > 0 && (
        <section className="mt-4 p-4 bg-emerald-50 border-2 border-emerald-400 rounded-2xl shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="relative flex h-3 w-3">
                <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-700" />
              </span>
              <h2 className="text-sm font-bold text-emerald-950 flex items-center gap-1.5 uppercase tracking-wide tabular-nums">
                <ChefHat className="w-4 h-4 text-emerald-700" />
                Bandeja de Entrega ({pedidosProntos.length}{" "}
                {pedidosProntos.length === 1 ? "pronto" : "prontos"})
              </h2>
            </div>
            <Badge className="bg-emerald-700 text-white text-xs font-bold uppercase px-2.5 py-0.5">
              Pronto para Servir
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {pedidosProntos.map((p) => {
              const estaAtualizando = atualizandoPedidoId === p.id;

              return (
                <div
                  key={p.id}
                  className="p-3.5 bg-card border border-emerald-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-bold text-xs tabular-nums">
                        Mesa {p.mesa || p.numeroMesa || "?"}
                      </span>
                      <span className="text-xs font-bold text-foreground truncate">
                        {p.nomeCliente || "Cliente"}
                      </span>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[11px] font-bold border",
                          p.entregaDireta
                            ? "bg-sky-50 text-sky-900 border-sky-200"
                            : ehAcaiteria
                              ? "bg-purple-50 text-[#54236F] border-purple-200"
                              : "bg-emerald-50 text-emerald-800 border-emerald-200"
                        )}
                      >
                        {p.entregaDireta
                          ? "Entrega direta"
                          : ehAcaiteria
                            ? "Montagem pronta"
                            : "Pronto na cozinha"}
                      </span>
                    </div>

                    <div className="text-xs text-muted-foreground mt-1.5 space-y-0.5">
                      {p.itens.map((it, iIdx) => (
                        <p key={iIdx} className="leading-snug">
                          <span className="font-bold text-foreground tabular-nums">{it.quantidade}x</span>{" "}
                          {it.nome}
                          {it.composicaoSnapshot?.tamanho
                            ? ` (${it.composicaoSnapshot.tamanho})`
                            : ""}
                        </p>
                      ))}
                      {p.itensEntregaDireta && p.itensEntregaDireta.length > 0 && (
                        <p className="text-[11px] font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded-md px-2 py-1 mt-1">
                          + Retirar também (entrega direta):{" "}
                          {p.itensEntregaDireta.map((d) => `${d.quantidade}x ${d.nome}`).join(", ")}
                        </p>
                      )}
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    disabled={estaAtualizando}
                    onClick={() => handleMarcarEntregue(p.refPath, p.id, p.pedidoRefPath)}
                    className="h-11 px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shrink-0 flex items-center justify-center gap-1.5 shadow-xs active:scale-95 transition-all"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{estaAtualizando ? "Entregando..." : "Marcar Entregue"}</span>
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* RESUMO DO SALÃO */}
      <div className="mt-6 flex flex-wrap items-center gap-3 text-xs font-semibold">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span className="w-2.5 h-2.5 rounded-full bg-neutral-400" />
          Livre
        </span>
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-600" />
          Ocupada
        </span>
        <span className="flex items-center gap-1.5 text-amber-900">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
          Chamando
        </span>
        <span
          className={`flex items-center gap-1.5 tabular-nums ${
            mesasComContaPedida > 0
              ? "text-primary font-bold"
              : "text-muted-foreground"
          }`}
        >
          <span className="relative flex w-2.5 h-2.5">
            {mesasComContaPedida > 0 && (
              <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
            )}
            <span className="relative inline-flex rounded-full w-2.5 h-2.5 bg-primary" />
          </span>
          Conta Pedida ({mesasComContaPedida})
        </span>
      </div>

      {/* GRID DO MAPA DE MESAS */}
      <main className="flex-1 mt-6">
        {carregandoMesas && mesas.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4" aria-busy="true">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="p-4 sm:p-5 rounded-3xl border border-border bg-card min-h-[168px] animate-pulse flex flex-col justify-between"
              >
                <div className="flex items-start justify-between">
                  <div className="w-10 h-10 rounded-2xl bg-muted" />
                  <div className="h-5 w-16 rounded-full bg-muted" />
                </div>
                <div className="space-y-2">
                  <div className="h-3.5 w-20 rounded bg-muted" />
                  <div className="h-5 w-24 rounded bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {mesas.map((m) => {
            const ehChamado = Boolean(m.chamandoGarcom);
            const ehConta = m.status === "conta_pedida";
            const ehPagaOcupada = m.status === "paga_ocupada";
            const ehOcupada = m.status === "ocupada";
            const totalMesa = m.comandas.reduce((acc, c) => acc + c.subtotal, 0);

            const cfg = configsMesas[m.numero];
            const isAtiva = cfg ? cfg.ativa !== false : true;
            const isReservada = cfg?.statusEstrutural === "reservada";
            const garcomTitular = cfg?.modoAtendimento === "garcom_fixo" ? cfg.garcomFixoNome : null;
            const ehMinhaPraca = cfg?.garcomFixoId && (cfg.garcomFixoId === colaboradorAtivo?.uid || cfg.garcomFixoId === user?.uid);

            return (
              <div
                key={m.numero}
                role={isAtiva ? "button" : undefined}
                tabIndex={isAtiva ? 0 : undefined}
                aria-label={isAtiva ? `Abrir detalhes da Mesa ${m.numero}` : `Mesa ${m.numero} inativa`}
                onClick={() => isAtiva && setMesaSelecionada(m)}
                onKeyDown={(e) => {
                  if (!isAtiva) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setMesaSelecionada(m);
                  }
                }}
                className={`p-4 sm:p-5 rounded-3xl border-2 text-left transition-all relative flex flex-col justify-between gap-3 min-h-[168px] select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isAtiva ? "cursor-pointer active:scale-[0.98]" : "cursor-default opacity-50"
                } ${
                  !isAtiva
                    ? "border-dashed border-border bg-muted/40"
                    : ehMinhaPraca && isAtiva
                    ? "ring-2 ring-sky-500/40 shadow-sm"
                    : ""
                } ${
                  ehChamado
                    ? "bg-amber-50 border-amber-400 ring-2 ring-amber-400/40 shadow-md"
                    : ehConta
                    ? "bg-red-50/90 border-red-400 shadow-sm"
                    : ehPagaOcupada
                    ? "bg-emerald-50/90 border-emerald-500 shadow-sm hover:border-emerald-600"
                    : ehOcupada
                    ? "bg-sky-50/70 border-sky-400 hover:border-sky-500 shadow-xs"
                    : isReservada
                    ? "bg-purple-50/80 border-purple-300 shadow-xs"
                    : "bg-card border-border hover:border-neutral-300"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-lg shrink-0 tabular-nums ${
                      !isAtiva
                        ? "bg-muted text-muted-foreground"
                        : ehChamado
                        ? "bg-amber-400 text-neutral-950"
                        : ehConta
                        ? "bg-primary text-primary-foreground"
                        : ehPagaOcupada
                        ? "bg-emerald-700 text-white"
                        : ehOcupada
                        ? "bg-sky-700 text-white"
                        : isReservada
                        ? "bg-purple-700 text-white"
                        : "bg-muted text-neutral-700"
                    }`}
                  >
                    {m.numero}
                  </div>

                  <div className="flex flex-col items-end gap-1 min-w-0">
                    {!isAtiva && (
                      <Badge variant="outline" className="text-xs uppercase font-bold text-muted-foreground border-border">
                        Inativa
                      </Badge>
                    )}

                    {isReservada && isAtiva && (
                      <Badge className="bg-purple-700 text-white text-xs font-bold px-2 py-0.5 shadow-xs">
                        Reserva {cfg.reserva?.horario ? `(${cfg.reserva.horario})` : ""}
                      </Badge>
                    )}

                    {garcomTitular && isAtiva && (
                      <span className="text-xs font-bold text-sky-800 bg-sky-100 border border-sky-300 px-2 py-0.5 rounded-md truncate max-w-[110px]">
                        {garcomTitular}
                      </span>
                    )}

                    {ehChamado && (
                      <Badge className="bg-amber-400 text-neutral-950 text-xs font-bold uppercase tracking-wider px-2 py-0.5 flex items-center gap-1 shadow-xs">
                        <Bell className="w-3 h-3 fill-neutral-950" />
                        Garçom!
                      </Badge>
                    )}

                    {ehConta && !ehChamado && (
                      <Badge className={`${
                        m.comandas.some((cmd) => cmd.metodoPagamento === "pix")
                          ? "bg-teal-700 text-white border-teal-600"
                          : "bg-primary text-primary-foreground"
                      } text-xs font-bold uppercase tracking-wider px-2 py-0.5 flex items-center gap-1 shadow-xs`}>
                        {m.comandas.some((cmd) => cmd.metodoPagamento === "pix") ? (
                          <>
                            <QrCode className="w-3 h-3" />
                            PIX Solicitado
                          </>
                        ) : (
                          "Pediu Conta"
                        )}
                      </Badge>
                    )}

                    {ehPagaOcupada && !ehChamado && (
                      <Badge className="bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider px-2 py-0.5 shadow-xs flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Paga / Ocupada
                      </Badge>
                    )}

                    {mesasOfflineSet.has(m.numero) && (
                      <Badge className="bg-amber-400 text-neutral-950 border border-amber-500 text-xs font-bold uppercase tracking-wider px-2 py-0.5 shadow-xs flex items-center gap-1">
                        <WifiOff className="w-3 h-3" />
                        Aguardando envio
                      </Badge>
                    )}

                    {m.alertaUpsell && (
                      <Badge className="bg-purple-100 text-purple-900 border border-purple-300 text-xs font-bold px-2 py-0.5 shadow-xs flex items-center gap-1">
                        +15m paga
                      </Badge>
                    )}
                  </div>
                </div>

                <div>
                  {m.comandas.length > 0 ? (
                    <>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium tabular-nums">
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          {m.comandas.length} {m.comandas.length === 1 ? "pessoa" : "pessoas"}
                        </span>
                      </div>
                      <span className="text-base font-bold text-foreground block mt-1 tracking-tight tabular-nums">
                        {totalMesa.toLocaleString("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        })}
                      </span>
                    </>
                  ) : isReservada && isAtiva ? (
                    <div className="space-y-1.5">
                      <span className="text-xs text-purple-900 font-bold block truncate">
                        {cfg?.reserva?.nomeCliente || "Mesa Reservada"}
                      </span>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (!restauranteId) return;
                          try {
                            await salvarConfigMesa(restauranteId, m.numero, {
                              statusEstrutural: "livre",
                              reserva: deleteField() as any,
                            });
                          } catch (err) {
                            console.error("Falha ao liberar reserva:", err);
                            notificarToast("Não foi possível liberar a reserva.", "erro");
                          }
                        }}
                        className="w-full min-h-11 py-2 px-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        Liberar Reserva
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground font-semibold block">Mesa Livre</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}
      </main>

      {/* MODAL OPERACIONAL DE CONTROLE DA MESA */}
      <MesaDetalheModal
        mesa={mesaSelecionada}
        isOpen={!!mesaSelecionada}
        onClose={() => setMesaSelecionada(null)}
        slug={slug}
        restauranteId={restaurante?.id || restauranteId}
        nomeRestaurante={restaurante?.nome || nomeRestaurante}
        cardapio={cardapioRestaurante.length > 0 ? cardapioRestaurante : undefined}
        especializacao={restaurante?.especializacao}
        opcoesGlobais={opcoesGlobais}
        configSelfService={configSelfService}
        onAbrirConferenciaSelfService={(opts) => {
          setMesaSelecionada(null);
          setConferenciaSelfServiceAlvo({
            destino: opts.destino,
            correcao: opts.correcao || null,
          });
        }}
        pedidosOffline={pedidosOffline}
        taxaServicoPercentual={restaurante?.configuracoes?.taxaServico}
        permitirPagamentoAntecipado={Boolean(restaurante?.configuracoes?.permitirPagamentoAntecipado)}
        garcomLogado={colaboradorAtivo || (user ? { uid: user.uid, nome: user.displayName || "Garçom" } : undefined)}
        garconsDisponiveis={garconsAtivos}
        onAssumirMesa={handleAssumirMesa}
        onTransferirMesa={handleTransferirMesa}
        onMarcarPago={handleMarcarComoPago}
        onLiberarMesa={handleLiberarMesa}
        onAtenderGarcom={handleAtenderGarcom}
        onLancarItem={(num, nome, item, qtd, obs, composicao) => {
          const precoUnitario = composicao?.precoUnitarioFinal ?? item.precoBase;
          const valor = Number((precoUnitario * qtd).toFixed(2));
          let clienteIdDestino: string | undefined = undefined;

          setMesas((prev) =>
            prev.map((m) => {
              if (m.numero === num) {
                const comandaExistente = m.comandas.find(
                  (c) => c.nomeCliente.toLowerCase() === nome.toLowerCase()
                );
                let novasComandas: ComandaGarcom[];
                if (comandaExistente) {
                  clienteIdDestino = comandaExistente.id;
                  novasComandas = m.comandas.map((c) =>
                    c.id === comandaExistente.id
                      ? {
                          ...c,
                          subtotal: c.subtotal + valor,
                          itens: [
                            ...c.itens,
                            {
                              nome: item.nome,
                              quantidade: qtd,
                              precoFinal: precoUnitario,
                              modificadores: composicao?.modificadores,
                              perfilOperacional: item.perfilOperacional,
                            },
                          ],
                        }
                      : c
                  );
                } else {
                  const novoCId = `cli-${Date.now().toString(36)}`;
                  clienteIdDestino = novoCId;
                  novasComandas = [
                    ...m.comandas,
                    {
                      id: novoCId,
                      nomeCliente: nome,
                      subtotal: valor,
                      status: "aguardando_pratos",
                      itens: [
                        {
                          nome: item.nome,
                          quantidade: qtd,
                          precoFinal: precoUnitario,
                          modificadores: composicao?.modificadores,
                          perfilOperacional: item.perfilOperacional,
                        },
                      ],
                    },
                  ];
                }
                return { ...m, status: "ocupada", comandas: novasComandas };
              }
              return m;
            })
          );

          setMesaSelecionada((prev) => {
            if (!prev || prev.numero !== num) return prev;
            const comandaExistente = prev.comandas.find(
              (c) => c.nomeCliente.toLowerCase() === nome.toLowerCase()
            );
            if (comandaExistente) {
              return {
                ...prev,
                status: "ocupada",
                comandas: prev.comandas.map((c) =>
                  c.id === comandaExistente.id
                    ? {
                        ...c,
                        subtotal: c.subtotal + valor,
                        itens: [
                          ...c.itens,
                          {
                            nome: item.nome,
                            quantidade: qtd,
                            precoFinal: precoUnitario,
                            modificadores: composicao?.modificadores,
                            perfilOperacional: item.perfilOperacional,
                          },
                        ],
                      }
                    : c
                ),
              };
            }
            return {
              ...prev,
              status: "ocupada",
              comandas: [
                ...prev.comandas,
                {
                  id: `cli-${Date.now().toString(36)}`,
                  nomeCliente: nome,
                  subtotal: valor,
                  status: "aguardando_pratos",
                  itens: [
                    {
                      nome: item.nome,
                      quantidade: qtd,
                      precoFinal: precoUnitario,
                      modificadores: composicao?.modificadores,
                      perfilOperacional: item.perfilOperacional,
                    },
                  ],
                },
              ],
            };
          });

          // Injeção real no Firestore para a estação/salão receber
          if (restauranteId) {
            lancarItemManualFirestore({
              restauranteId,
              slug,
              mesaNumero: num,
              clienteNome: nome,
              clienteId: clienteIdDestino,
              item,
              quantidade: qtd,
              observacao: obs,
              modificadores: composicao?.modificadores,
              precoUnitarioFinal: precoUnitario,
            }).catch((err) => {
              console.warn("Falha ao injetar item lançado pelo garçom no Firestore:", err);
            });
          }
        }}
      />

      {/* MODAL SCANNER DE QR CODE DE CONTINGÊNCIA */}
      <QrScannerModal
        isOpen={scannerAberto}
        onClose={() => setScannerAberto(false)}
        onTicketLido={handleTicketLido}
        cardapio={cardapioRestaurante}
      />

      {/* MODAL RÁPIDO DO CONFERENTE SELF-SERVICE */}
      {configSelfService?.ativo && (restaurante?.id || restauranteId) && (
        <SelfServiceConferenciaModal
          isOpen={Boolean(conferenciaSelfServiceAlvo)}
          onClose={() => setConferenciaSelfServiceAlvo(null)}
          restauranteId={restaurante?.id || restauranteId || ""}
          configSelfService={configSelfService}
          mesas={mesas}
          operadorNome={colaboradorAtivo?.nome || user?.displayName || undefined}
          destinoInicial={conferenciaSelfServiceAlvo?.destino}
          correcaoInicial={conferenciaSelfServiceAlvo?.correcao}
        />
      )}
    </div>
  );
}
