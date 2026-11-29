"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { QrScannerModal } from "./qr-scanner-modal";
import type { TicketPayload } from "@/lib/ticket";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Users,
  QrCode,
  DollarSign,
  Receipt,
  CheckCircle2,
  Clock,
  Sparkles,
  Smartphone,
  ChevronRight,
  ExternalLink,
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
  UserCheck,
  LogOut,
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MesaDetalheModal } from "@/components/salao/mesa-detalhe-modal";
import { useSafeAuth } from "@/context/auth-context";
import { db } from "@/lib/firebase";
import { collectionGroup, query, where, onSnapshot } from "firebase/firestore";
import type { ComandaCliente, PedidoRodada, PedidoComRef, StatusPedido } from "@/types";
import { getLimitesLicenca } from "@/lib/licenca-limites";
import { parseDateToMillis, millisOu } from "@/lib/datas";
import {
  escutarComandasSalão,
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
  modificadores?: { grupo: string; opcao: string; precoAdicional?: number }[];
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
  const { maxMesas } = getLimitesLicenca(restaurante);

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

  const [pedidosProntos, setPedidosProntos] = useState<PedidoComRef[]>([]);
  const [atualizandoPedidoId, setAtualizandoPedidoId] = useState<string | null>(null);

  const [pedidosOffline, setPedidosOffline] = useState<PedidoFilaOffline[]>([]);
  const [sincronizandoOffline, setSincronizandoOffline] = useState(false);
  const [audioAtivo, setAudioAtivo] = useState(true);

  // Estados de Turno e Identidade do Garçom
  const [colaboradorAtivo, setColaboradorAtivo] = useState<{ uid?: string; nome?: string; fotoUrl?: string } | null>(null);
  const [statusTurno, setStatusTurno] = useState<StatusTurno>("fora_de_turno");
  const [garconsAtivos, setGarconsAtivos] = useState<Array<{ uid: string; nome: string; fotoUrl?: string }>>([]);
  const [alterandoTurno, setAlterandoTurno] = useState(false);
  const [configsMesas, setConfigsMesas] = useState<Record<number, ConfigMesa>>({});

  // Escuta configurações estruturais de mesas (ativas, reservas, praças)
  useEffect(() => {
    const restId = restauranteId || restaurante?.id;
    if (!restId) return;
    const unsub = escutarConfigsMesas(restId, (dados) => {
      setConfigsMesas(dados);
    });
    return () => unsub();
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
    if (!confirm("Deseja realmente encerrar seu serviço por hoje?")) return;
    setAlterandoTurno(true);
    try {
      await encerrarTurno(restId, uid);
    } catch (e) {
      console.warn("Falha ao encerrar turno:", e);
    } finally {
      setAlterandoTurno(false);
    }
  };

  const handleBloquearTerminal = () => {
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

  // 1. Escuta todas as comandas abertas do salão em tempo real com expurgo explícito de 'removed'
  useEffect(() => {
    if (bloqueadoPorAutoatendimento) return;
    const idBusca = restaurante?.id || restauranteId || slug || restaurante?.slug;
    if (!idBusca) return;

    const q = query(
      collectionGroup(db, "comandas_abertas"),
      where("restauranteId", "==", idBusca)
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        setComandas((prevComandas) => {
          let lista = [...prevComandas];

          snapshot.docChanges().forEach((change) => {
            const docId = change.doc.id;
            if (change.type === "removed") {
              // Remoção explícita da comanda ao ser liberada / arquivada
              lista = lista.filter((c) => c.id !== docId);
            } else if (change.type === "added" || change.type === "modified") {
              const data = change.doc.data() as ComandaCliente;
              if ((data as any).arquivada === true) {
                // Comanda liberada/arquivada: remove do mapa do salão
                lista = lista.filter((c) => c.id !== docId);
                return;
              }
              // Se a comanda tem chamado ativo e foi modificada/adicionada recentemente, emite sinal sonoro
              if (data.chamadoGarcom?.ativo) {
                audioAlertService.tocarChamadoGarcom();
              }

              const comandaItem: ComandaCliente & { refPath: string } = {
                ...data,
                id: docId,
                refPath: change.doc.ref.path,
              };
              const index = lista.findIndex((c) => c.id === docId);
              if (index >= 0) {
                lista[index] = comandaItem;
              } else {
                lista.push(comandaItem);
              }
            }
          });

          // Reconstrói as mesas com base nas comandas ativas e no limite de mesas do plano
          const mapa = new Map<number, MesaOperacional>();
          for (let i = 1; i <= maxMesas; i++) {
            mapa.set(i, { numero: i, status: "livre", comandas: [] });
          }

          // Popula com comandas do Firestore (somente ativas, ignorando arquivadas)
          for (const c of lista) {
            if ((c as any).arquivada === true) continue;
            const numMesa = Number(c.mesa) || 1;
            const mesaAtual = mapa.get(numMesa) || { numero: numMesa, status: "livre", comandas: [] };

            const garcomChamadoAtivo = Boolean(c.chamadoGarcom?.ativo);

            mesaAtual.comandas.push({
              id: c.id,
              nomeCliente: c.nomeCliente,
              subtotal: c.subtotal || 0,
              status: c.status,
              metodoPagamento: c.metodoPagamento,
              itens: [],
              chamadoGarcom: c.chamadoGarcom,
            });

            if (garcomChamadoAtivo) {
              mesaAtual.chamandoGarcom = true;
            }

            // Define o status global da mesa com a regra de "paga_ocupada" e alerta de tolerância
            if (c.status === "conta_pedida") {
              mesaAtual.status = "conta_pedida";
            } else if (c.status === "pago") {
              // Se já temos comanda paga, checa se TODAS as comandas da mesa foram pagas
              const todasPagas = mesaAtual.comandas.every((cmd) => cmd.status === "pago");
              if (todasPagas && mesaAtual.status !== "conta_pedida") {
                mesaAtual.status = "paga_ocupada";

                // Registra o momento em que a conta foi paga a partir de atualizadoEm
                const millisPago = parseDateToMillis(c.atualizadoEm);

                if (millisPago) {
                  if (!mesaAtual.pagoEm || millisPago > mesaAtual.pagoEm) {
                    mesaAtual.pagoEm = millisPago;
                  }
                }

                // Alerta Proativo de Upsell: verifica se já ultrapassou o tempo de tolerância
                if (mesaAtual.pagoEm) {
                  const minutosPassados = (Date.now() - mesaAtual.pagoEm) / (1000 * 60);
                  if (minutosPassados >= TEMPO_TOLERANCIA_MINUTOS) {
                    mesaAtual.alertaUpsell = true;
                  }
                }
              }
            } else if (mesaAtual.status !== "conta_pedida" && mesaAtual.status !== "paga_ocupada") {
              mesaAtual.status = "ocupada";
            }

            mapa.set(numMesa, mesaAtual);
          }

          const novasMesas = Array.from(mapa.values());
          setMesas(novasMesas);

          // Sincroniza a mesa selecionada se estiver aberta no modal
          setMesaSelecionada((prevSelecionada) => {
            if (!prevSelecionada) return null;
            const mesaAtualizada = mapa.get(prevSelecionada.numero);
            return mesaAtualizada || { numero: prevSelecionada.numero, status: "livre", comandas: [] };
          });

          return lista;
        });
      },
      (err) => {
        console.warn("Listener de comandas do salão no Garçom indisponível:", err);
      }
    );

    return () => unsub();
  }, [restauranteId, restaurante?.id, slug, restaurante?.slug, maxMesas, bloqueadoPorAutoatendimento]);

  // 2. Escuta pedidos prontos na cozinha (Bandeja / Avisos de Entrega) em tempo real
  useEffect(() => {
    if (bloqueadoPorAutoatendimento) return;
    const idBusca = restaurante?.id || restauranteId || slug || restaurante?.slug;
    if (!idBusca) return;

    const q = query(
      collectionGroup(db, "pedidos"),
      where("restauranteId", "==", idBusca)
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const prontos: PedidoComRef[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as PedidoRodada;
          if (data.status === "pronto") {
            prontos.push({
              ...data,
              id: docSnap.id,
              refPath: docSnap.ref.path,
            });
          }
        });

        // Se entraram novos pedidos prontos, emite alerta de entrega
        snapshot.docChanges().forEach((change) => {
          if (change.type === "added" && (change.doc.data() as PedidoRodada).status === "pronto") {
            audioAlertService.tocarPedidoPronto();
          }
        });

        // Ordena por data de criação (mais antigos primeiro para agilizar a entrega)
        prontos.sort((a, b) => millisOu(a.criadoEm) - millisOu(b.criadoEm));

        setPedidosProntos(prontos);
      },
      (err) => {
        console.warn("Aviso ao escutar pedidos prontos na cozinha:", err);
        setPedidosProntos([]);
      }
    );

    return () => unsub();
  }, [restauranteId, restaurante?.id, slug, restaurante?.slug, bloqueadoPorAutoatendimento]);

  // Carimbar pedido como entregue
  const handleMarcarEntregue = async (refPath: string, pedidoId: string) => {
    setAtualizandoPedidoId(pedidoId);
    try {
      await atualizarStatusPedido(refPath, "entregue");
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
      alert(err instanceof Error ? err.message : "Não foi possível confirmar o pagamento.");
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
      alert("Não há comandas identificadas para liberar esta mesa.");
      return false;
    }
    // O backend é a autoridade sobre o estado pago; não usar snapshot React possivelmente defasado.
    try {
      await liberarMesaFirestore(idRestauranteFinal, mesaNumero, comandasIds);
    } catch (err: any) {
      console.warn("Falha ao liberar mesa no Firestore:", err);
      alert("Erro ao liberar: " + (err?.message || "Falha na comunicação com o servidor"));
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
      alert("Erro ao assumir a mesa. Tente novamente.");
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
      alert(`Mesa ${mesaNumero} transferida com sucesso para ${novoGarcom.nome}!`);
    } catch (err) {
      console.error("Falha ao transferir mesa:", err);
      alert("Erro ao transferir a mesa. Tente novamente.");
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

  const mesasComContaPedida = mesas.filter((m) => m.status === "conta_pedida").length;

  if (bloqueadoPorAutoatendimento) {
    return (
      <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center p-6 text-center">
        <div className="p-4 bg-rose-600/20 rounded-full mb-4">
          <Utensils className="w-10 h-10 text-rose-500" />
        </div>
        <h1 className="text-2xl font-black text-white tracking-tight mb-2">
          Restaurante em Modo Autoatendimento
        </h1>
        <p className="text-sm text-neutral-400 max-w-md mb-8 leading-relaxed">
          O atendimento por garçons está desativado para este estabelecimento. Os pedidos são gerenciados diretamente pelo KDS da Cozinha e retirados no balcão.
        </p>
        <Link href="/admin">
          <Button className="h-12 px-6 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-lg shadow-rose-950/40">
            Voltar ao Painel Admin
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground p-4 sm:p-6 flex flex-col">
      {/* CABEÇALHO DA VISÃO DO GARÇOM */}
      <header className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-rose-600 rounded-2xl shadow-lg">
            <Receipt className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">Mapa de Mesas do Salão</h1>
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
              <div className="w-7 h-7 rounded-full bg-rose-500/20 text-rose-500 font-black text-xs flex items-center justify-center">
                {colaboradorAtivo?.nome ? colaboradorAtivo.nome[0].toUpperCase() : "G"}
              </div>
            )}
            <div className="flex flex-col text-left pr-1">
              <span className="font-bold leading-tight text-foreground truncate max-w-[110px] sm:max-w-[150px]">
                {colaboradorAtivo?.nome || "Garçom"}
              </span>
              <div className="flex items-center gap-1.5">
                {statusTurno === "em_servico" ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-500">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                    Em Serviço
                  </span>
                ) : statusTurno === "pausa" ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-500">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    Em Pausa
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-muted-foreground">
                    <span className="w-1.5 h-1.5 rounded-full bg-neutral-500" />
                    Fora de Turno
                  </span>
                )}
              </div>
            </div>

            {/* Ações Rápidas de Turno */}
            <div className="flex items-center gap-1 border-l border-border pl-2">
              {statusTurno === "em_servico" ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={alterandoTurno}
                    onClick={handlePausarTurno}
                    title="Pausar serviço (refeição ou descanso)"
                    className="h-7 px-2 text-[10px] text-amber-500 hover:text-amber-400 hover:bg-amber-500/10 rounded-lg flex items-center gap-1"
                  >
                    <Pause className="w-3 h-3" />
                    <span className="hidden md:inline">Pausar</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={alterandoTurno}
                    onClick={handleEncerrarTurno}
                    title="Encerrar turno de serviço"
                    className="h-7 px-2 text-[10px] text-neutral-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg flex items-center gap-1"
                  >
                    <Square className="w-3 h-3" />
                    <span className="hidden md:inline">Sair</span>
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
                  className="h-7 px-2 text-[10px] text-emerald-500 hover:text-emerald-400 hover:bg-emerald-500/10 rounded-lg flex items-center gap-1 font-bold"
                >
                  <Play className="w-3 h-3 fill-emerald-500" />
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
                  className="h-7 px-2 text-[10px] text-emerald-500 hover:text-emerald-400 hover:bg-emerald-500/10 rounded-lg flex items-center gap-1 font-bold"
                >
                  <Play className="w-3 h-3 fill-emerald-500" />
                  <span>Iniciar</span>
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleBloquearTerminal}
                title="Trocar colaborador (bloquear com PIN)"
                className="h-7 px-1.5 text-muted-foreground hover:text-foreground rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {/* INDICADOR DE GARÇONS EM SERVIÇO */}
          {garconsAtivos.length > 0 && (
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-card border border-border text-xs text-muted-foreground" title="Total de garçons em serviço ativo no momento">
              <Users className="w-3.5 h-3.5 text-emerald-500" />
              <span className="font-bold text-foreground">{garconsAtivos.length}</span>
              <span>no salão</span>
            </div>
          )}
          {pedidosOffline.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs font-semibold shadow-xs">
              <WifiOff className="w-4 h-4 text-amber-500 shrink-0 animate-pulse" />
              <span>
                {pedidosOffline.length} {pedidosOffline.length === 1 ? "pedido offline" : "pedidos offline"}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={sincronizandoOffline}
                onClick={handleForcarDrenagem}
                className="h-7 px-2 text-[10px] uppercase font-bold text-amber-400 hover:text-amber-300 hover:bg-amber-500/20 rounded-lg flex items-center gap-1 transition-all"
              >
                <RefreshCw className={`w-3 h-3 ${sincronizandoOffline ? "animate-spin" : ""}`} />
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
            className={`h-10 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all ${
              audioAtivo
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                : "bg-muted border-border text-muted-foreground"
            }`}
            title={audioAtivo ? "Alertas sonoros ativados" : "Alertas sonoros silenciados"}
          >
            {audioAtivo ? <Volume2 className="w-4 h-4 text-emerald-500" /> : <VolumeX className="w-4 h-4 text-muted-foreground" />}
            <span className="hidden sm:inline">{audioAtivo ? "Som Ativo" : "Silenciado"}</span>
          </Button>

          <Button
            type="button"
            onClick={() => setScannerAberto(true)}
            className="h-10 px-4 bg-card border border-border hover:bg-muted text-rose-500 font-bold text-xs rounded-xl flex items-center gap-2 shadow-xs transition-all"
          >
            <QrCode className="w-4 h-4 text-rose-500" />
            <span>Ler QR Code (Contingência)</span>
          </Button>
        </div>
      </header>

      {/* BANNER DE STATUS DE TURNO DO GARÇOM */}
      {statusTurno === "fora_de_turno" && (
        <div className="mt-4 p-4 rounded-2xl bg-amber-500/10 border-2 border-amber-500/30 shadow-md flex flex-col sm:flex-row items-center justify-between gap-3 text-amber-500">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5 text-amber-500" />
            </div>
            <div className="text-left">
              <h3 className="text-sm font-black text-foreground">Você está Fora de Serviço</h3>
              <p className="text-xs text-muted-foreground">
                Inicie seu serviço para se tornar apto a aceitar mesas e receber alertas sonoros de chamados.
              </p>
            </div>
          </div>
          <Button
            type="button"
            disabled={alterandoTurno}
            onClick={handleIniciarTurno}
            className="w-full sm:w-auto h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all shrink-0"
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
        <div className="mt-4 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-500 font-bold">
            <Pause className="w-4 h-4 shrink-0" />
            <span>Serviço em pausa (refeição/descanso). Alertas sonoros silenciados temporariamente.</span>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={alterandoTurno}
            onClick={handleIniciarTurno}
            className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shrink-0 flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            <span>Retomar</span>
          </Button>
        </div>
      )}

      {/* ALERTA DE SUCESSO DE INJEÇÃO */}
      {feedbackInjecao && (
        <div className="mt-4 p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-xl flex items-center gap-2 animate-bounce">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{feedbackInjecao}</span>
        </div>
      )}

      {/* BANDEJA DE AVISOS DE ENTREGA (PRATOS PRONTOS NA COZINHA) */}
      {pedidosProntos.length > 0 && (
        <section className="mt-4 p-4 bg-gradient-to-r from-amber-950/60 via-amber-900/40 to-orange-950/60 border-2 border-amber-500/60 rounded-2xl shadow-xl shadow-amber-950/40 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500" />
              </span>
              <h2 className="text-sm font-black text-amber-300 flex items-center gap-1.5 uppercase tracking-wide">
                <ChefHat className="w-4 h-4 text-amber-400" />
                Bandeja de Entrega ({pedidosProntos.length}{" "}
                {pedidosProntos.length === 1 ? "pronto" : "prontos"})
              </h2>
            </div>
            <Badge className="bg-amber-500 text-neutral-950 text-[10px] font-black uppercase px-2 py-0.5">
              Pronto para Servir
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {pedidosProntos.map((p) => {
              const estaAtualizando = atualizandoPedidoId === p.id;
              const totalItens = p.itens.reduce((acc, it) => acc + (it.quantidade || 1), 0);

              return (
                <div
                  key={p.id}
                  className="p-3 bg-neutral-900/90 border border-amber-500/40 rounded-xl flex items-center justify-between gap-3 shadow-md"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 font-black text-xs">
                        Mesa {p.mesa || p.numeroMesa || "?"}
                      </span>
                      <span className="text-xs font-bold text-white truncate">
                        {p.nomeCliente || "Cliente"}
                      </span>
                    </div>

                    <p className="text-[11px] text-neutral-300 truncate mt-1">
                      {p.itens.map((it) => `${it.quantidade}x ${it.nome}`).join(", ")}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    disabled={estaAtualizando}
                    onClick={() => handleMarcarEntregue(p.refPath, p.id)}
                    className="h-9 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] rounded-lg shrink-0 flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{estaAtualizando ? "Entregando..." : "Marcar como Entregue"}</span>
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* RESUMO DO SALÃO */}
      <div className="mt-6 flex items-center gap-3 text-xs font-semibold">
        <span className="flex items-center gap-1.5 text-neutral-400">
          <span className="w-2.5 h-2.5 rounded-full bg-neutral-700" />
          Livre
        </span>
        <span className="flex items-center gap-1.5 text-neutral-400">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
          Ocupada
        </span>
        <span
          className={`flex items-center gap-1.5 ${
            mesasComContaPedida > 0
              ? "text-rose-400 font-bold"
              : "text-neutral-400"
          }`}
        >
          <span className="relative flex w-2.5 h-2.5">
            {mesasComContaPedida > 0 && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
            )}
            <span className="relative inline-flex rounded-full w-2.5 h-2.5 bg-rose-500" />
          </span>
          Conta Pedida ({mesasComContaPedida})
        </span>
      </div>

      {/* GRID DO MAPA DE MESAS */}
      <main className="flex-1 mt-6">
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
                onClick={() => isAtiva && setMesaSelecionada(m)}
                className={`p-5 rounded-3xl border-2 text-left transition-all relative overflow-hidden flex flex-col justify-between h-40 select-none ${
                  isAtiva ? "cursor-pointer active:scale-95" : "cursor-default opacity-40"
                } ${
                  !isAtiva
                    ? "opacity-30 border-dashed border-border bg-muted/20"
                    : ehMinhaPraca && isAtiva
                    ? "ring-1 ring-blue-500/50 shadow-md"
                    : ""
                } ${
                  ehChamado
                    ? "bg-amber-950/30 border-amber-400 ring-2 ring-amber-400/50 shadow-xl shadow-amber-950/50 animate-pulse"
                    : ehConta
                    ? "bg-rose-950/20 border-rose-500 shadow-lg shadow-rose-950/40"
                    : ehPagaOcupada
                    ? "bg-emerald-950/30 border-emerald-500 ring-1 ring-emerald-500/40 shadow-lg shadow-emerald-950/50 hover:border-emerald-400"
                    : ehOcupada
                    ? "bg-card border-amber-500/60 hover:border-amber-500 shadow-xs"
                    : "bg-card/40 border-border"
                }`}
              >
                <div className="flex items-start justify-between">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center font-black text-lg ${
                      !isAtiva
                        ? "bg-neutral-800 text-neutral-500"
                        : ehChamado
                        ? "bg-amber-400 text-neutral-950 animate-bounce"
                        : ehConta
                        ? "bg-rose-600 text-white"
                        : ehPagaOcupada
                        ? "bg-emerald-600 text-white"
                        : ehOcupada
                        ? "bg-amber-500 text-neutral-950"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {m.numero}
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    {!isAtiva && (
                      <Badge variant="outline" className="text-[9px] uppercase font-bold text-neutral-500 border-neutral-700">
                        Inativa
                      </Badge>
                    )}

                    {isReservada && isAtiva && (
                      <Badge className="bg-purple-600/90 text-white text-[9px] font-black uppercase tracking-wider px-2 py-0.5 shadow-sm">
                        Reserva {cfg.reserva?.horario ? `(${cfg.reserva.horario})` : ""}
                      </Badge>
                    )}

                    {garcomTitular && isAtiva && (
                      <span className="text-[10px] font-bold text-blue-400 bg-blue-500/10 border border-blue-500/30 px-1.5 py-0.5 rounded-md truncate max-w-[100px]">
                        👤 {garcomTitular}
                      </span>
                    )}

                    {ehChamado && (
                      <Badge className="bg-amber-400 text-neutral-950 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 flex items-center gap-1 shadow-md">
                        <Bell className="w-3 h-3 fill-neutral-950" />
                        Garçom!
                      </Badge>
                    )}

                    {ehConta && !ehChamado && (
                      <Badge className={`${
                        m.comandas.some((cmd) => cmd.metodoPagamento === "pix")
                          ? "bg-teal-600 text-white border-teal-400"
                          : "bg-rose-600 text-white"
                      } text-[10px] font-black uppercase tracking-wider px-2 py-0.5 flex items-center gap-1 shadow-sm`}>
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
                      <Badge className="bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider px-2 py-0.5 shadow-md flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Paga / Ocupada
                      </Badge>
                    )}

                    {pedidosOffline.some((p) => Number(p.mesaNumero) === m.numero) && (
                      <Badge className="bg-amber-600/90 text-white border border-amber-400/50 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 shadow-md flex items-center gap-1 animate-pulse">
                        <WifiOff className="w-3 h-3" />
                        Sync Pendente
                      </Badge>
                    )}

                    {m.alertaUpsell && (
                      <Badge className="bg-purple-900/90 text-purple-200 border border-purple-500/50 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 shadow-md flex items-center gap-1 animate-pulse">
                        ⏳ +15m parada (Sugerir Upsell?)
                      </Badge>
                    )}
                  </div>
                </div>

                <div>
                  {m.comandas.length > 0 ? (
                    <>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          {m.comandas.length} {m.comandas.length === 1 ? "pessoa" : "pessoas"}
                        </span>
                      </div>
                      <span className="text-base font-black text-foreground block mt-1 tracking-tight">
                        {totalMesa.toLocaleString("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        })}
                      </span>
                    </>
                  ) : isReservada && isAtiva ? (
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-purple-300 font-bold block truncate">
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
                          }
                        }}
                        className="w-full py-1 px-2 rounded-lg bg-purple-600/30 hover:bg-purple-600/50 border border-purple-400/40 text-purple-100 text-[10px] font-black uppercase tracking-wide transition-colors cursor-pointer"
                      >
                        Liberar Reserva
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground font-bold block">Mesa Livre</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* MODAL OPERACIONAL DE CONTROLE DA MESA */}
      <MesaDetalheModal
        mesa={mesaSelecionada}
        isOpen={!!mesaSelecionada}
        onClose={() => setMesaSelecionada(null)}
        slug={slug}
        restauranteId={restaurante?.id || restauranteId}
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
        onLancarItem={(num, nome, item, qtd, obs) => {
          const valor = item.precoBase * qtd;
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
                            { nome: item.nome, quantidade: qtd, precoFinal: item.precoBase },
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
                      itens: [{ nome: item.nome, quantidade: qtd, precoFinal: item.precoBase }],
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
                          { nome: item.nome, quantidade: qtd, precoFinal: item.precoBase },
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
                  itens: [{ nome: item.nome, quantidade: qtd, precoFinal: item.precoBase }],
                },
              ],
            };
          });

          // Injeção real no Firestore para o KDS da cozinha receber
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
      />
    </div>
  );
}
