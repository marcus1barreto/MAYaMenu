"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { ComandaCliente, FichaTecnicaItem, MenuItem } from "@/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Clock, CheckCircle, ChefHat, AlertTriangle, Printer, Volume2, VolumeX, BookOpen, Lock } from "lucide-react";
import { db } from "@/lib/firebase";
import { collectionGroup, query, where, onSnapshot, type QuerySnapshot, type DocumentData } from "firebase/firestore";
import { escutarCardapio, escutarPedidosKds, atualizarStatusPedido, atenderGarcomFirestore } from "@/lib/restaurante-service";
import { escutarFichasTecnicas } from "@/lib/fichas-tecnicas-service";
import { FichaTecnicaConsultaModal } from "@/components/cozinha/ficha-tecnica-modal";
import { imprimirComandaKds } from "@/lib/kds-printer";
import { obterImpressoraSalva, esquecerImpressoraUSB } from "@/lib/web-serial";
import { audioAlertService } from "@/lib/audio-alerts";
import { useCacheMidiaOperacional } from "@/hooks/useCacheMidiaOperacional";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import { limparSessaoPinSetor } from "@/lib/qr-acesso-setor";
import { traduzirErroUsuario } from "@/lib/formatadores";

export interface PedidoKDS {
  id: string; // id do pedido
  refPath?: string; // caminho no Firestore
  mesa: number | string;
  clienteId: string;
  nomeCliente: string;
  garcomNome?: string;
  horario: string;
  criadoEm?: unknown;
  subtotal: number;
  status: "a_fazer" | "pronto" | "entregue";
  itens: {
    menuItemId: string;
    nome: string;
    quantidade: number;
    precoFinal: number;
    tempoPreparoEstimado?: number;
    modificadores?: { grupo: string; opcao: string }[];
    observacoes?: string;
  }[];
}

// Pedidos demonstrativos para operação e teste do KDS
export const PEDIDOS_INICIAIS_KDS: PedidoKDS[] = [
  {
    id: "comanda-mesa-12-cliente-a",
    mesa: 12,
    clienteId: "user-cliente-a",
    nomeCliente: "Cliente A",
    horario: "19:42",
    subtotal: 82.0,
    status: "a_fazer",
    itens: [
      {
        menuItemId: "item-burguer-artesanal",
        nome: "MAYaBurger Especial",
        quantidade: 2,
        precoFinal: 44.0,
        modificadores: [
          { grupo: "Ponto da Carne", opcao: "Ao Ponto" },
          { grupo: "Adicionais do Chef", opcao: "Bacon Crocante Duplo" },
        ],
        observacoes: "Sem cebola em 1 dos hambúrgueres",
      },
      {
        menuItemId: "item-coquetel-tropical",
        nome: "Coquetel Sunburst Maya",
        quantidade: 1,
        precoFinal: 29.0,
        modificadores: [{ grupo: "Versão", opcao: "Com Álcool (Gin Artesanal)" }],
      },
    ],
  },
  {
    id: "comanda-mesa-04-cliente-b",
    mesa: 4,
    clienteId: "user-cliente-b",
    nomeCliente: "Cliente B",
    horario: "19:48",
    subtotal: 38.0,
    status: "a_fazer",
    itens: [
      {
        menuItemId: "item-burguer-artesanal",
        nome: "MAYaBurger Especial",
        quantidade: 1,
        precoFinal: 38.0,
        modificadores: [{ grupo: "Ponto da Carne", opcao: "Bem Passado" }],
        observacoes: "Pão bem tostado por favor",
      },
    ],
  },
  {
    id: "comanda-mesa-07-cliente-c",
    mesa: 7,
    clienteId: "user-cliente-c",
    nomeCliente: "Cliente C",
    horario: "19:35",
    subtotal: 22.0,
    status: "pronto",
    itens: [
      {
        menuItemId: "item-sorvete-artesanal",
        nome: "Gelato Pistache & Frutas Vermelhas",
        quantidade: 1,
        precoFinal: 22.0,
        modificadores: [{ grupo: "Cobertura Adicional", opcao: "Farofa Crocante de Castanhas" }],
      },
    ],
  },
];

function calcularMinutosDecorridos(ped: PedidoKDS, agoraMs: number): number | null {
  const raw = ped.criadoEm as
    | { toMillis?: () => number; toDate?: () => Date; seconds?: number }
    | Date
    | number
    | string
    | undefined;
  let origemMs: number | null = null;
  if (raw) {
    if (typeof raw === "number" && Number.isFinite(raw)) {
      origemMs = raw;
    } else if (raw instanceof Date) {
      origemMs = raw.getTime();
    } else if (typeof raw === "string") {
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed)) origemMs = parsed;
    } else if (typeof raw === "object") {
      if (typeof raw.toMillis === "function") {
        origemMs = raw.toMillis();
      } else if (typeof raw.toDate === "function") {
        origemMs = raw.toDate().getTime();
      } else if (typeof raw.seconds === "number") {
        origemMs = raw.seconds * 1000;
      }
    }
  }
  if (origemMs === null && typeof ped.horario === "string") {
    const match = ped.horario.match(/^(\d{1,2}):(\d{2})$/);
    if (match) {
      const ref = new Date(agoraMs);
      ref.setHours(Number(match[1]), Number(match[2]), 0, 0);
      const diff = agoraMs - ref.getTime();
      if (diff >= 0 && diff < 12 * 60 * 60 * 1000) {
        origemMs = ref.getTime();
      }
    }
  }
  if (origemMs === null) return null;
  return Math.max(0, Math.floor((agoraMs - origemMs) / 60000));
}

export function KdsView({
  restauranteId,
  slug,
  nomeRestaurante = "MAYaMenu",
  isSandbox = false,
  dadosIniciais,
  modoFilaKds = "sequencial",
}: {
  restauranteId?: string;
  slug?: string;
  nomeRestaurante?: string;
  isSandbox?: boolean;
  dadosIniciais?: PedidoKDS[];
  modoFilaKds?: "sequencial" | "agrupamento";
}) {
  const [pedidos, setPedidos] = useState<PedidoKDS[]>(() => {
    if (dadosIniciais !== undefined) return dadosIniciais;
    return isSandbox ? PEDIDOS_INICIAIS_KDS : [];
  });
  const [carregandoPedidos, setCarregandoPedidos] = useState<boolean>(
    () => !isSandbox && dadosIniciais === undefined && Boolean(restauranteId || slug)
  );
  const [filtro, setFiltro] = useState<"todos" | "a_fazer" | "pronto">("todos");
  const [impressoraConectada, setImpressoraConectada] = useState<boolean>(false);
  const [imprimindoId, setImprimindoId] = useState<string | null>(null);
  const [audioAtivo, setAudioAtivo] = useState(true);
  const [fichasPorItem, setFichasPorItem] = useState<Record<string, FichaTecnicaItem>>({});
  const [cardapioPorId, setCardapioPorId] = useState<Record<string, MenuItem>>({});
  const [itemFichaConsulta, setItemFichaConsulta] = useState<{ nome: string; menuItemId: string } | null>(null);
  const [agoraMs, setAgoraMs] = useState<number>(() => Date.now());

  // Atualiza cronômetro decorrido dos tickets a cada 30 segundos
  useEffect(() => {
    const id = window.setInterval(() => setAgoraMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Verifica se há impressora pareada e estado do áudio
  useEffect(() => {
    setImpressoraConectada(Boolean(obterImpressoraSalva()));
    setAudioAtivo(audioAlertService.isHabilitado());
  }, []);

  const handleImprimirPedido = async (ped: PedidoKDS, forcarSelecao: boolean = false) => {
    setImprimindoId(ped.id);
    try {
      const res = await imprimirComandaKds(ped, nomeRestaurante, forcarSelecao);
      if (res.sucesso) {
        setImpressoraConectada(true);
      } else if (res.erro) {
        notificarToast(`Erro na impressão: ${res.erro}`, "erro");
      }
    } finally {
      setImprimindoId(null);
    }
  };

  // Conecta ao Firestore em tempo real escutando a subcoleção isolada kds_tickets
  useEffect(() => {
    if (isSandbox) return;
    const idBusca = restauranteId || slug;
    if (!idBusca) return;

    const unsub = escutarPedidosKds(idBusca, (listaAtualizada) => {
      setCarregandoPedidos(false);
      // Se a lista aumentou e há novos pedidos 'a_fazer', toca o alerta sonoro de novo pedido
      setPedidos((prev) => {
        const novosAFazer = listaAtualizada.filter((p) => p.status === "a_fazer");
        const anterioresAFazer = prev.filter((p) => p.status === "a_fazer");
        if (novosAFazer.length > anterioresAFazer.length) {
          audioAlertService.tocarNovoPedidoKds();
        }
        return listaAtualizada;
      });
    });

    const unsubCardapio = escutarCardapio(idBusca, (itensCard) => {
      const map: Record<string, MenuItem> = {};
      itensCard.forEach((m) => {
        map[m.id] = m;
      });
      setCardapioPorId(map);
    });
    const unsubFichas = escutarFichasTecnicas(idBusca, setFichasPorItem);

    return () => {
      unsub();
      unsubCardapio();
      unsubFichas();
    };
  }, [restauranteId, slug, isSandbox]);

  // Pré-cache operacional leve das fotos otimizadas do cardápio e fichas técnicas no KDS
  useCacheMidiaOperacional(
    restauranteId || slug,
    [
      ...Object.values(cardapioPorId).map((m) => m.fotoUrl),
      ...Object.values(fichasPorItem).map((f) => f.fotoReferenciaUrl),
    ],
    Boolean(!isSandbox && (restauranteId || slug))
  );

  const [chamadosAtendimento, setChamadosAtendimento] = useState<
    { id: string; mesa: number | string; nomeCliente?: string }[]
  >([]);

  useEffect(() => {
    if (!restauranteId || isSandbox) return;
    let ativo = true;
    let unsubAtual: (() => void) | null = null;

    const aplicarSnapshot = (snap: QuerySnapshot<DocumentData>) => {
      if (!ativo) return;
      const ativos = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Partial<ComandaCliente> & { arquivada?: boolean }) }))
        .filter((c) => c.arquivada !== true && c.chamadoGarcom?.ativo === true)
        .map((c) => ({
          id: c.id,
          mesa: c.mesa ?? "?",
          nomeCliente: c.nomeCliente?.trim() || undefined,
        }));
      setChamadosAtendimento(ativos);
    };

    const qFiltrada = query(
      collectionGroup(db, "comandas_abertas"),
      where("restauranteId", "==", restauranteId),
      where("chamadoGarcom.ativo", "==", true)
    );

    unsubAtual = onSnapshot(qFiltrada, aplicarSnapshot, (err) => {
      if ((err as { code?: string })?.code === "failed-precondition" && ativo) {
        const qFallback = query(
          collectionGroup(db, "comandas_abertas"),
          where("restauranteId", "==", restauranteId)
        );
        unsubAtual = onSnapshot(qFallback, aplicarSnapshot, () => {
          // Silencia erro caso sessão ainda esteja autenticando
        });
      }
    });

    return () => {
      ativo = false;
      if (unsubAtual) {
        unsubAtual();
        unsubAtual = null;
      }
    };
  }, [restauranteId, isSandbox]);

  // Ação essencial da cozinha: "MARCHAR" (Muda de A Fazer -> Pronto)
  const handleMarchar = async (id: string) => {
    const pedidoAlvo = pedidos.find((p) => p.id === id);
    if (!pedidoAlvo) return;

    // A transição é unidirecional: "pronto" não pode voltar para "a_fazer".
    if (pedidoAlvo.status !== "a_fazer") return;
    const novoStatus = "pronto";

    // Atualização otimista imediata na UI
    setPedidos((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          return {
            ...p,
            status: novoStatus,
          };
        }
        return p;
      })
    );

    // Se tiver caminho persistente no Firestore, atualiza em tempo real
    if (pedidoAlvo.refPath) {
      try {
        await atualizarStatusPedido(pedidoAlvo.refPath, novoStatus, {
          pedidoRefPath: (pedidoAlvo as any).pedidoRefPath,
        });
      } catch (err) {
        console.warn("Falha ao atualizar status do pedido no Firestore:", err);
        setPedidos((prev) =>
          prev.map((p) => p.id === id ? { ...p, status: pedidoAlvo.status } : p)
        );
      }
    }
  };

  // Ação de entrega na mesa: "SERVIR" (Muda de Pronto -> Entregue)
  const handleServir = async (id: string) => {
    const pedidoAlvo = pedidos.find((p) => p.id === id);
    if (!pedidoAlvo || pedidoAlvo.status !== "pronto") return;

    setPedidos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: "entregue" } : p))
    );

    if (pedidoAlvo.refPath) {
      try {
        await atualizarStatusPedido(pedidoAlvo.refPath, "entregue", {
          pedidoRefPath: (pedidoAlvo as any).pedidoRefPath,
        });
      } catch (err) {
        console.warn("Falha ao marcar pedido como servido:", err);
        setPedidos((prev) =>
          prev.map((p) => (p.id === id ? { ...p, status: "pronto" } : p))
        );
      }
    }
  };

  const pedidosAFazer = pedidos.filter((p) => p.status === "a_fazer");
  const pedidosProntos = pedidos.filter((p) => p.status === "pronto");

  // Ordenação inteligente do KDS
  const ordenarLista = (lista: PedidoKDS[]) => {
    if (modoFilaKds === "agrupamento") {
      // Passo 1: Descobrir o horário do pedido raiz (mais antigo) de cada mesa
      const tempoPrimeiroPedidoPorMesa: Record<string, string> = {};

      lista.forEach((ped) => {
        const mesaStr = String(ped.mesa);
        if (!tempoPrimeiroPedidoPorMesa[mesaStr] || ped.horario < tempoPrimeiroPedidoPorMesa[mesaStr]) {
          tempoPrimeiroPedidoPorMesa[mesaStr] = ped.horario;
        }
      });

      return [...lista].sort((a, b) => {
        const mesaA = String(a.mesa);
        const mesaB = String(b.mesa);

        // Passo 2: Se forem mesas diferentes, a mesa que chegou primeiro na loja ganha
        if (mesaA !== mesaB) {
          const tempoA = tempoPrimeiroPedidoPorMesa[mesaA];
          const tempoB = tempoPrimeiroPedidoPorMesa[mesaB];
          if (tempoA !== tempoB) {
            return tempoA.localeCompare(tempoB);
          }
          // Desempate por número numérico da mesa se os horários forem idênticos
          return mesaA.localeCompare(mesaB, undefined, { numeric: true });
        }

        // Passo 3: Mesma mesa? Prioriza o ticket que tem o prato mais demorado para sincronizar a entrega
        const tempoMaxA = Math.max(...a.itens.map((i) => i.tempoPreparoEstimado || 0));
        const tempoMaxB = Math.max(...b.itens.map((i) => i.tempoPreparoEstimado || 0));

        if (tempoMaxA !== tempoMaxB) {
          return tempoMaxB - tempoMaxA; // Ordem decrescente
        }

        // Desempate final pelo horário do ticket
        return a.horario.localeCompare(b.horario);
      });
    }

    // Sequencial padrão: Estrito FIFO por horário de chegada do ticket
    return [...lista].sort((a, b) => a.horario.localeCompare(b.horario));
  };

  const listaFiltrada =
    filtro === "todos"
      ? pedidos
      : filtro === "a_fazer"
        ? pedidosAFazer
        : pedidosProntos;

  const listaExibicao = ordenarLista(listaFiltrada);

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 p-4 sm:p-6 flex flex-col relative selection:bg-[#1456a0] selection:text-white">
      {/* BARRA SUPERIOR DO KDS - CLEAN LIGHT LUXURY */}
      <header className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 rounded-3xl bg-white border border-neutral-200/80 shadow-xs mb-6">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-[#1456a0] rounded-2xl shadow-md shadow-blue-900/20 flex items-center justify-center">
            <ChefHat className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg sm:text-2xl font-black tracking-tight flex flex-wrap items-center gap-2 text-neutral-900">
              <span>KDS da Cozinha</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1456a0] font-bold border border-blue-200">
                AO VIVO
              </span>
              {modoFilaKds === "agrupamento" ? (
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold uppercase tracking-wider border border-emerald-200">
                  Agrupamento Ágil Pro
                </span>
              ) : (
                <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 font-bold uppercase tracking-wider border border-neutral-200">
                  Fila Sequencial (FIFO)
                </span>
              )}
            </h1>
            <p className="text-xs text-neutral-500">{nomeRestaurante} • Visão Operacional da Cozinha</p>
          </div>
        </div>

        {/* CONTADORES RÁPIDOS E FILTROS */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* ATALHO LIVRO TÉCNICO DO CHEF */}
          <Link
            href={
              restauranteId
                ? `/cozinha/receitas?r=${encodeURIComponent(restauranteId)}`
                : slug
                  ? `/cozinha/receitas?r=${encodeURIComponent(slug)}`
                  : "/cozinha/receitas"
            }
            className={cn(
              buttonVariants({ variant: "outline" }),
              "min-h-11 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border bg-amber-50 border-amber-300 hover:bg-amber-100 text-amber-900 transition-all"
            )}
            title="Consultar Livro Técnico de Receitas e Componentes"
          >
            <BookOpen className="w-4 h-4 text-amber-800" />
            <span>Receitas</span>
          </Link>

          {/* BOTÃO MUDO / ÁUDIO DA COZINHA */}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const novo = !audioAtivo;
              audioAlertService.setHabilitado(novo);
              setAudioAtivo(novo);
            }}
            aria-label={audioAtivo ? "Silenciar alertas sonoros da cozinha" : "Ativar alertas sonoros da cozinha"}
            className={`min-h-11 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all ${
              audioAtivo
                ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                : "bg-neutral-100 border-neutral-200 hover:bg-neutral-200 text-neutral-700"
            }`}
            title={audioAtivo ? "Alertas sonoros ativados" : "Alertas sonoros silenciados"}
          >
            {audioAtivo ? <Volume2 className="w-4 h-4 text-emerald-700" /> : <VolumeX className="w-4 h-4 text-neutral-600" />}
            <span className="hidden sm:inline">{audioAtivo ? "Som Ativo" : "Silenciado"}</span>
          </Button>

          {/* BOTÃO PAREAMENTO DE IMPRESSORA TÉRMICA USB */}
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              if (impressoraConectada) {
                const confirmou = await confirmarAcao({
                  titulo: "Desconectar impressora USB",
                  descricao: "Deseja desconectar a impressora térmica pareada neste terminal?",
                  textoConfirmar: "Desconectar",
                });
                if (confirmou) {
                  esquecerImpressoraUSB();
                  setImpressoraConectada(false);
                }
              } else {
                try {
                  const { obterPortaImpressora } = await import("@/lib/web-serial");
                  await obterPortaImpressora(true);
                  setImpressoraConectada(true);
                } catch (e: unknown) {
                  notificarToast(traduzirErroUsuario(e, "Não foi possível conectar a impressora USB."), "erro");
                }
              }
            }}
            aria-label={impressoraConectada ? "Gerenciar impressora térmica USB conectada" : "Parear impressora térmica USB"}
            className={`min-h-11 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all ${
              impressoraConectada
                ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                : "bg-neutral-100 border-neutral-200 hover:bg-neutral-200 text-neutral-700"
            }`}
            title="Conectar ou gerenciar impressora térmica de bobina USB"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">
              {impressoraConectada ? "Impressora Conectada" : "Parear Impressora USB"}
            </span>
          </Button>

          {/* BOTÃO TROCAR OPERADOR / BLOQUEAR TERMINAL DA COZINHA */}
          {!isSandbox && (
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                const confirmou = await confirmarAcao({
                  titulo: "Trocar operador da cozinha",
                  descricao: "Deseja bloquear este terminal e solicitar o PIN ou crachá de outro operador?",
                  textoConfirmar: "Bloquear terminal",
                });
                if (!confirmou) return;
                const restId = restauranteId || slug;
                if (restId) limparSessaoPinSetor("cozinha", restId);
                limparSessaoPinSetor("cozinha");
                window.location.reload();
              }}
              aria-label="Trocar operador (bloquear terminal)"
              className="min-h-11 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-border bg-white hover:bg-neutral-100 text-neutral-700 transition-all"
              title="Bloquear terminal e trocar operador"
            >
              <Lock className="w-4 h-4 text-neutral-600" />
              <span className="hidden sm:inline">Trocar operador</span>
            </Button>
          )}

          <div className="flex flex-wrap items-center gap-1.5 bg-neutral-100 p-1.5 rounded-2xl border border-neutral-200/80 max-w-full">
            <button
              type="button"
              onClick={() => setFiltro("todos")}
              className={`min-h-11 px-3.5 py-2 rounded-xl text-xs font-bold transition-all tabular-nums ${
                filtro === "todos"
                  ? "bg-neutral-900 text-white shadow-xs"
                  : "text-neutral-700 hover:text-neutral-950"
              }`}
            >
              Todos ({pedidos.length})
            </button>
            <button
              type="button"
              onClick={() => setFiltro("a_fazer")}
              className={`min-h-11 px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 tabular-nums ${
                filtro === "a_fazer"
                  ? "bg-amber-400 text-neutral-950 shadow-xs"
                  : "text-amber-900 hover:text-amber-950"
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-700" />
              A Fazer ({pedidosAFazer.length})
            </button>
            <button
              type="button"
              onClick={() => setFiltro("pronto")}
              className={`min-h-11 px-3.5 py-2 rounded-xl text-xs font-bold transition-all tabular-nums ${
                filtro === "pronto"
                  ? "bg-emerald-700 text-white shadow-xs"
                  : "text-emerald-800 hover:text-emerald-950"
              }`}
            >
              Prontos ({pedidosProntos.length})
            </button>
          </div>
        </div>
      </header>

      {chamadosAtendimento.length > 0 && (
        <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0" />
            <span>Atendimento solicitado:</span>
            {chamadosAtendimento.map((ch) => (
              <span
                key={ch.id}
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-200/80 pl-3 pr-1.5 py-1 text-xs font-bold text-amber-950"
              >
                <span className="tabular-nums">
                  {ch.nomeCliente
                    ? `${ch.nomeCliente}, da Mesa ${ch.mesa}, solicita atendimento`
                    : `Mesa ${ch.mesa} solicita atendimento`}
                </span>
                {restauranteId && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await atenderGarcomFirestore(restauranteId, ch.mesa, ch.id);
                      } catch (err) {
                        console.warn("Falha ao concluir chamado de atendimento no KDS:", err);
                      }
                    }}
                    className="min-h-11 px-3.5 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Atender
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* QUADRO DE COMANDAS / PEDIDOS */}
      <main className="flex-1">
        {carregandoPedidos ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6 items-start" aria-busy="true">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-3xl border border-neutral-200 bg-white p-5 space-y-4 animate-pulse shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="h-6 w-24 rounded-lg bg-neutral-200" />
                  <div className="h-5 w-16 rounded-full bg-neutral-200" />
                </div>
                <div className="space-y-2.5">
                  <div className="h-4 w-full rounded bg-neutral-100" />
                  <div className="h-4 w-3/4 rounded bg-neutral-100" />
                  <div className="h-4 w-2/3 rounded bg-neutral-100" />
                </div>
                <div className="h-11 w-full rounded-xl bg-neutral-200" />
              </div>
            ))}
          </div>
        ) : listaExibicao.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center text-muted-foreground bg-white rounded-3xl border border-neutral-200/80 shadow-xs">
            <CheckCircle className="w-12 h-12 text-muted-foreground mb-2" />
            <p className="text-base font-bold text-neutral-800">Nenhum pedido nesta seção.</p>
            <p className="text-xs text-muted-foreground">Aguardando novas entradas do cardápio digital.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6 items-start">
            {listaExibicao.map((ped) => {
              const ehAFazer = ped.status === "a_fazer";
              const minutosDecorridos = calcularMinutosDecorridos(ped, agoraMs);
              const tempoMaxEstimado = Math.max(0, ...ped.itens.map((i) => i.tempoPreparoEstimado || 0));
              const limiteCritico = tempoMaxEstimado > 0 ? Math.max(tempoMaxEstimado, 15) : 20;
              const slaCritico = ehAFazer && minutosDecorridos !== null && minutosDecorridos >= limiteCritico;
              const slaAtencao =
                ehAFazer &&
                !slaCritico &&
                minutosDecorridos !== null &&
                minutosDecorridos >= 10;

              return (
                <div
                  key={ped.id}
                  className={`flex flex-col rounded-3xl border overflow-hidden transition-all ${
                    slaCritico
                      ? "bg-white border-destructive shadow-lg ring-2 ring-destructive/25"
                      : ehAFazer
                      ? "bg-white border-amber-300 shadow-lg shadow-amber-950/5 ring-1 ring-amber-400/20"
                      : "bg-white border-emerald-300 shadow-xs"
                  }`}
                >
                  {/* CABEÇALHO DO CARD (Mesa e Nome do Cliente) */}
                  <div
                    className={`p-4 flex items-center justify-between gap-2 border-b ${
                      slaCritico
                        ? "bg-red-50 border-red-200 text-red-950"
                        : ehAFazer
                        ? "bg-amber-50 border-amber-200 text-amber-950"
                        : "bg-emerald-50 border-emerald-200 text-emerald-950"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-lg tabular-nums shrink-0 ${
                          slaCritico
                            ? "bg-destructive text-destructive-foreground shadow-xs"
                            : ehAFazer
                            ? "bg-amber-400 text-neutral-950 shadow-xs"
                            : "bg-emerald-700 text-white shadow-xs"
                        }`}
                      >
                        {ped.mesa}
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs uppercase font-semibold tracking-wider text-muted-foreground block truncate tabular-nums">
                          Mesa {ped.mesa} {ped.garcomNome ? `• ${ped.garcomNome}` : ""}
                        </span>
                        <h3 className="text-base font-bold text-neutral-900 leading-tight truncate">
                          {ped.nomeCliente}
                        </h3>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0 tabular-nums">
                      <div className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{ped.horario}</span>
                      </div>
                      {ehAFazer && minutosDecorridos !== null && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-bold tabular-nums ${
                            slaCritico
                              ? "bg-destructive text-destructive-foreground"
                              : slaAtencao
                              ? "bg-amber-400 text-neutral-950"
                              : "bg-white text-neutral-800 border border-amber-300"
                          }`}
                          title={
                            slaCritico
                              ? "Tempo de espera acima do limite"
                              : slaAtencao
                              ? "Atenção ao tempo de preparo"
                              : "Tempo decorrido na fila"
                          }
                        >
                          {minutosDecorridos}m
                        </span>
                      )}
                    </div>
                  </div>

                  {/* ITENS DO PEDIDO COM DESTAQUE EM VERMELHO PARA MODIFICADORES */}
                  <div className="p-4 flex-1 space-y-3.5 divide-y divide-neutral-100">
                    {ped.itens.map((it, idx) => (
                      <div key={idx} className={idx > 0 ? "pt-3.5" : ""}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <span className="w-6 h-6 mt-0.5 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-900 font-bold text-xs flex items-center justify-center shrink-0 tabular-nums">
                              {it.quantidade}x
                            </span>
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <span className="text-sm font-bold text-neutral-900 leading-snug block break-words">
                                {it.nome}
                              </span>
                              {fichasPorItem[it.menuItemId] && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setItemFichaConsulta({
                                      nome: it.nome,
                                      menuItemId: it.menuItemId,
                                    })
                                  }
                                  className="min-h-11 px-3 py-1.5 inline-flex items-center gap-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold transition-colors"
                                  title="Abrir ficha técnica deste prato"
                                >
                                  <BookOpen className="w-3.5 h-3.5 text-amber-800" />
                                  <span>Ver Ficha Técnica</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Badge Dinâmico de Tempo de Preparo */}
                          {it.tempoPreparoEstimado && (
                            <div
                              className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold shrink-0 tabular-nums ${
                                it.tempoPreparoEstimado >= 30
                                  ? "bg-red-50 text-red-800 border border-red-300"
                                  : "bg-amber-50 text-amber-900 border border-amber-300"
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              <span>{it.tempoPreparoEstimado}m</span>
                            </div>
                          )}
                        </div>

                        {/* Modificadores em VERMELHO conforme especificação */}
                        {it.modificadores && it.modificadores.length > 0 && (
                          <div className="mt-2 pl-8 space-y-1">
                            {it.modificadores.map((mod, mIdx) => (
                              <div
                                key={mIdx}
                                className="inline-flex flex-wrap items-center gap-1.5 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[#123b68] text-xs font-bold uppercase tracking-wider mr-1.5 mb-1"
                              >
                                <span>{mod.grupo}:</span>
                                <span className="underline decoration-[#1456a0]">{mod.opcao}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Observações da cozinha */}
                        {it.observacoes && (
                          <div className="mt-1.5 pl-8">
                            <span className="text-xs font-semibold text-amber-900 italic bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-300 block break-words">
                              Obs: {it.observacoes}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* AÇÕES: IMPRIMIR CUPOM TÉRMICO E MARCHAR */}
                  <div className="p-3.5 bg-neutral-50/80 border-t border-neutral-100 flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleImprimirPedido(ped)}
                      disabled={imprimindoId === ped.id}
                      className="h-12 px-3 rounded-2xl border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 shadow-xs flex items-center justify-center gap-1.5 shrink-0"
                      title="Imprimir comanda de produção térmica (ESC/POS)"
                    >
                      <Printer className="w-4 h-4 text-neutral-600 shrink-0" />
                      <span className="hidden sm:inline text-xs font-bold">Imprimir</span>
                    </Button>

                    <Button
                      type="button"
                      onClick={() => (ehAFazer ? handleMarchar(ped.id) : handleServir(ped.id))}
                      className={`min-w-0 flex-1 h-12 px-3 rounded-2xl font-bold text-xs sm:text-sm tracking-tight shadow-md transition-all active:scale-[0.98] flex items-center justify-center gap-1.5 ${
                        ehAFazer
                          ? "bg-primary hover:bg-primary/90 text-primary-foreground shadow-primary/20"
                          : "bg-emerald-700 hover:bg-emerald-800 text-white shadow-emerald-700/20"
                      }`}
                    >
                      {ehAFazer ? (
                        <>
                          <ChefHat className="w-4 h-4 shrink-0" />
                          <span className="truncate">PRONTO PARA RETIRADA</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle className="w-4 h-4 shrink-0" />
                          <span className="truncate">Servir (Entregue)</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <FichaTecnicaConsultaModal
        open={Boolean(itemFichaConsulta)}
        onOpenChange={(open) => !open && setItemFichaConsulta(null)}
        itemNome={itemFichaConsulta?.nome || ""}
        menuItem={itemFichaConsulta ? cardapioPorId[itemFichaConsulta.menuItemId] : null}
        ficha={itemFichaConsulta ? fichasPorItem[itemFichaConsulta.menuItemId] : null}
      />
    </div>
  );
}
