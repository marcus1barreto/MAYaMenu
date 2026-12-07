// src/lib/restaurante-service.ts
// Serviço para resolução de restaurante e cardápio dinâmicos via Firestore
// com fallback resiliente para mock offline

import { db, functions } from "@/lib/firebase";
import { httpsCallable } from "firebase/functions";
import {
  collection,
  collectionGroup,
  query,
  where,
  orderBy,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  writeBatch,
  onSnapshot,
  limit,
  serverTimestamp,
  type Unsubscribe,
  type QuerySnapshot,
  type DocumentData,
} from "firebase/firestore";
import type {
  Restaurante,
  MenuItem,
  PedidoRodada,
  PedidoComRef,
  StatusPedido,
  ComandaCliente,
  ConfigSelfService,
  ModalidadeSelfService,
  OpcaoComposicaoGlobal,
  ModificadorSelecionadoPedido,
  SelfServiceLancamentoSnapshot,
} from "@/types";
import { RESTAURANTE_DEMO, CARDAPIO_DEMO } from "@/lib/mock-data";
import { normalizarItemCardapio } from "@/lib/modificadores";
import { normalizarEspecializacao } from "@/lib/especializacoes";
import { millisOu } from "@/lib/datas";
import { enfileirarPedidoOffline } from "@/lib/offline-queue";

/**
 * Verifica se um slug já está em uso por outro restaurante no Firestore
 */
export async function verificarSlugDisponivel(slug: string): Promise<boolean> {
  const slugLimpo = slug.trim().toLowerCase();
  if (!slugLimpo) return false;

  try {
    // 1. Checa trava direta na coleção de slugs se existir
    const travaDoc = await getDoc(doc(db, "slugs", slugLimpo));
    if (travaDoc.exists()) {
      return false;
    }

    // 2. Consulta em restaurantes
    const q = query(
      collection(db, "restaurantes_publicos"),
      where("slug", "==", slugLimpo),
      limit(1)
    );
    const snap = await getDocs(q);
    return snap.empty;
  } catch (err) {
    console.warn("Falha na consulta de unicidade do slug (permitindo em modo resiliente):", err);
    return true;
  }
}

function mapearRestaurantePublico(
  id: string,
  data: Record<string, unknown>,
  fallbackSlug: string
): Restaurante {
  const cfg = ((data.configuracoes as Record<string, unknown> | undefined) || {}) as Partial<
    Restaurante["configuracoes"]
  >;
  return {
    id,
    ownerId: (data.ownerId as string) || id,
    slug: (data.slug as string) || fallbackSlug,
    nome: (data.nome as string) || "Restaurante",
    whatsapp: typeof data.whatsapp === "string" ? data.whatsapp : undefined,
    especializacao: normalizarEspecializacao(data.especializacao),
    uf: typeof data.uf === "string" ? data.uf : undefined,
    municipio: typeof data.municipio === "string" ? data.municipio : undefined,
    modulos: (data.modulos as Restaurante["modulos"]) || undefined,
    plano: data.plano as Restaurante["plano"],
    maxMesas: data.maxMesas as number | undefined,
    maxPratos: data.maxPratos as number | undefined,
    suspenso: data.suspenso as boolean | undefined,
    cardapioAtualizadoEm:
      typeof data.cardapioAtualizadoEm === "string" ? data.cardapioAtualizadoEm : null,
    licenca: data.licenca as Restaurante["licenca"],
    configuracoes: {
      corPrimaria: cfg.corPrimaria || "#087A35",
      tema: cfg.tema || "light",
      logoUrl: cfg.logoUrl,
      capaUrl: cfg.capaUrl || "",
      modoOperacao: cfg.modoOperacao || "hibrido",
      modoFilaKds: cfg.modoFilaKds || "sequencial",
      taxaServico: typeof cfg.taxaServico === "number" ? cfg.taxaServico : 10,
      suspenso: cfg.suspenso,
      pixConfig: cfg.pixConfig,
      ...(cfg.selfService ? { selfService: cfg.selfService as ConfigSelfService } : {}),
    },
  };
}

/**
 * Busca restaurante pelo `slug` no Firestore de forma estrita (Tenant Existence Guard).
 * Se o documento não existir, retorna null para interromper e exibir fallback.
 */
export async function obterRestaurantePorSlugValido(slug: string): Promise<Restaurante | null> {
  const slugLimpo = slug.trim().toLowerCase();
  if (!slugLimpo) return null;

  try {
    // 1. Consulta por campo 'slug'
    const q = query(
      collection(db, "restaurantes_publicos"),
      where("slug", "==", slugLimpo),
      limit(1)
    );

    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const docSnap = snapshot.docs[0];
      return mapearRestaurantePublico(docSnap.id, docSnap.data(), slugLimpo);
    }

    // 2. Consulta pelo UID direto do documento
    const directDoc = await getDoc(doc(db, "restaurantes_publicos", slugLimpo));
    if (directDoc.exists()) {
      return mapearRestaurantePublico(directDoc.id, directDoc.data(), slugLimpo);
    }

    // Documento não existe
    if (slugLimpo === "demo") {
      return { ...RESTAURANTE_DEMO, slug: "demo" };
    }
    return null;
  } catch (err) {
    console.warn("Falha na checagem estrita de existência do restaurante:", err);
    // Em caso de erro de rede (offline), permite renderizar se já tiver dados em cache local
    return {
      ...RESTAURANTE_DEMO,
      slug: slugLimpo,
    };
  }
}

/**
 * Escuta os dados e configurações do restaurante em tempo real com onSnapshot (usado pelo MenuView do Cliente).
 */
export function escutarRestaurante(
  restauranteId: string,
  onAtualizacao: (restaurante: Restaurante) => void
): Unsubscribe {
  const isDemo = restauranteId === "rest-demo-alpha" || restauranteId === "demo";
  const restRef = doc(db, "restaurantes_publicos", restauranteId);

  return onSnapshot(
    restRef,
    (snapshot) => {
      if (snapshot.exists()) {
        onAtualizacao(mapearRestaurantePublico(snapshot.id, snapshot.data(), "demo"));
      } else if (isDemo) {
        onAtualizacao(RESTAURANTE_DEMO);
      }
    },
    (err) => {
      console.warn("Listener do restaurante em tempo real indisponível:", err);
      if (isDemo) {
        onAtualizacao(RESTAURANTE_DEMO);
      }
    }
  );
}

/**
 * Busca cardápio do restaurante no Firestore.
 * Se o restaurante for demo, retorna o cardápio demo.
 * Para outros restaurantes, retorna a lista do Firestore (ou [] se vazio).
 */
export async function obterCardapioDoRestaurante(restauranteId: string): Promise<MenuItem[]> {
  const isDemo = restauranteId === "rest-demo-alpha" || restauranteId === "demo";
  try {
    const snap = await getDocs(collection(db, "restaurantes", restauranteId, "cardapio"));
    if (!snap.empty) {
      const itens: MenuItem[] = [];
      snap.forEach((d) => {
        itens.push(normalizarItemCardapio({ id: d.id, ...(d.data() as Omit<MenuItem, "id">) }));
      });
      return ordenarItensCardapioPatrocinio(itens);
    }
    // Coleção vazia
    return isDemo ? CARDAPIO_DEMO : [];
  } catch (err) {
    console.warn("Falha ao buscar cardápio no Firestore:", err);
    return isDemo ? CARDAPIO_DEMO : [];
  }
}

/**
 * Escuta o cardápio em tempo real com onSnapshot (usado pelo Admin e Cliente).
 * Respeita coleções vazias para que novos restaurantes entrem no Guided Empty State.
 */
/**
 * Função de ordenação com prioridade contratual para itens de patrocinadores B2B
 * (ficam no topo geral e no topo de suas categorias).
 */
export function ordenarItensCardapioPatrocinio(itens: MenuItem[]): MenuItem[] {
  return [...itens].sort((a, b) => {
    const aPat = Boolean(a.origemPatrocinadorId || a.seloPatrocinador || (a as any).posicaoFixaTopo);
    const bPat = Boolean(b.origemPatrocinadorId || b.seloPatrocinador || (b as any).posicaoFixaTopo);

    if (aPat && !bPat) return -1;
    if (!aPat && bPat) return 1;

    const ordemA = a.ordem !== undefined ? a.ordem : 9999;
    const ordemB = b.ordem !== undefined ? b.ordem : 9999;
    if (ordemA !== ordemB) return ordemA - ordemB;

    return a.nome.localeCompare(b.nome);
  });
}

export function escutarCardapio(
  restauranteId: string,
  onAtualizacao: (itens: MenuItem[]) => void
): Unsubscribe {
  const isDemo = restauranteId === "rest-demo-alpha" || restauranteId === "demo";
  const colRef = collection(db, "restaurantes", restauranteId, "cardapio");

  return onSnapshot(
    colRef,
    (snapshot) => {
      if (!snapshot.empty) {
        const itens: MenuItem[] = [];
        snapshot.forEach((d) => {
          itens.push(normalizarItemCardapio({ id: d.id, ...(d.data() as Omit<MenuItem, "id">) }));
        });
        const itensOrdenados = ordenarItensCardapioPatrocinio(itens);
        onAtualizacao(itensOrdenados);
      } else {
        onAtualizacao(isDemo ? CARDAPIO_DEMO : []);
      }
    },
    (err) => {
      console.warn("Listener do cardápio indisponível (offline/fallback):", err);
      onAtualizacao(isDemo ? CARDAPIO_DEMO : []);
    }
  );
}

/**
 * Atualiza o status ativo/esgotado de um item de cardápio no Firestore.
 */
export async function alternarDisponibilidadePrato(
  restauranteId: string,
  itemId: string,
  ativo: boolean
): Promise<void> {
  const itemRef = doc(db, "restaurantes", restauranteId, "cardapio", itemId);
  await updateDoc(itemRef, { ativo });
}

/**
 * Salva ou cria um novo prato no cardápio do restaurante no Firestore.
 */
export async function salvarItemCardapio(
  restauranteId: string,
  item: MenuItem
): Promise<void> {
  const itemRef = doc(db, "restaurantes", restauranteId, "cardapio", item.id);
  const { id, ...resto } = normalizarItemCardapio(item);
  await setDoc(itemRef, resto, { merge: true });
}

/**
 * Importa múltiplos itens de cardápio em lote atômico (máximo 400 por envio).
 */
export async function importarItensCardapioBatch(
  restauranteId: string,
  itens: MenuItem[]
): Promise<number> {
  if (!restauranteId || itens.length === 0) return 0;
  if (itens.length > 400) {
    throw new Error("Limite máximo de 400 itens por importação em lote.");
  }

  const batch = writeBatch(db);
  for (const item of itens) {
    const itemRef = doc(db, "restaurantes", restauranteId, "cardapio", item.id);
    const { id, ...resto } = normalizarItemCardapio(item);
    batch.set(itemRef, resto, { merge: true });
  }
  await batch.commit();
  return itens.length;
}

/**
 * Exclui um item do cardápio do restaurante no Firestore.
 */
export async function excluirItemCardapio(
  restauranteId: string,
  itemId: string,
  fotoUrl?: string
): Promise<void> {
  const { deleteDoc } = await import("firebase/firestore");
  const itemRef = doc(db, "restaurantes", restauranteId, "cardapio", itemId);
  await deleteDoc(itemRef);

  if (fotoUrl) {
    try {
      const { excluirFotoPrato } = await import("@/lib/storage-service");
      await excluirFotoPrato(fotoUrl);
    } catch (e) {
      console.warn("Aviso ao limpar foto do prato excluído no Storage:", e);
    }
  }
}

/**
 * Realiza a troca (swap) direta da posição de 'ordem' entre dois itens adjacentes.
 */
export async function trocarOrdemItens(
  restauranteId: string,
  itemA: { id: string; ordem: number },
  itemB: { id: string; ordem: number }
): Promise<void> {
  const batch = writeBatch(db);
  const refA = doc(db, "restaurantes", restauranteId, "cardapio", itemA.id);
  const refB = doc(db, "restaurantes", restauranteId, "cardapio", itemB.id);

  batch.update(refA, { ordem: itemB.ordem });
  batch.update(refB, { ordem: itemA.ordem });

  await batch.commit();
}

/**
 * Fixa o item imediatamente no topo (ordem: 0) e reordena os demais da mesma categoria.
 */
export async function fixarItemNoTopo(
  restauranteId: string,
  itemId: string,
  itensDaCategoria: MenuItem[]
): Promise<void> {
  const batch = writeBatch(db);

  // O item selecionado fica com ordem 0
  const refTopo = doc(db, "restaurantes", restauranteId, "cardapio", itemId);
  batch.update(refTopo, { ordem: 0 });

  // Os outros itens recebem ordens sequenciais 1, 2, 3...
  let proximaOrdem = 1;
  for (const item of itensDaCategoria) {
    if (item.id !== itemId) {
      const refOutro = doc(db, "restaurantes", restauranteId, "cardapio", item.id);
      batch.update(refOutro, { ordem: proximaOrdem });
      proximaOrdem++;
    }
  }

  await batch.commit();
}

/**
 * Escuta os tickets do KDS diretamente na subcoleção isolada /kds_tickets.
 * A Cozinha NÃO lê as mesas. Lê apenas a fila de tickets pendentes.
 */
export function escutarPedidosKds(
  restauranteId: string,
  onAtualizacao: (pedidos: any[]) => void
): Unsubscribe {
  const idFinal = (restauranteId || "demo").trim();
  const kdsCollectionRef = collection(db, "restaurantes", idFinal, "kds_tickets");

  // O banco retorna apenas o que a cozinha/estação precisa produzir ou finalizar AGORA. Zero sobrecarga de histórico.
  const q = query(
    kdsCollectionRef,
    where("status", "in", ["a_fazer", "em_preparo", "pronto"])
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const lista: any[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        let horarioFormatado = "Agora";
        if (data.criadoEm?.toDate) {
          horarioFormatado = data.criadoEm.toDate().toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
          });
        }
        lista.push({
          ...data,
          id: d.id,
          refPath: d.ref.path,
          horario: horarioFormatado,
        });
      });

      // Ordena por data crescente (FIFO - mais antigos primeiro para a esteira marchar)
      lista.sort((a, b) => millisOu(a.criadoEm) - millisOu(b.criadoEm));

      onAtualizacao(lista);
    },
    (err) => console.warn("Listener do KDS falhou:", err)
  );
}

/**
 * Atualiza o status de preparo do pedido no Firestore ('a_fazer' -> 'pronto' -> 'entregue').
 * Mantém ticket no KDS e pedido na comanda pai da mesa sincronizados atomicamente.
 */
export async function atualizarStatusPedido(
  refPath: string,
  novoStatus: StatusPedido,
  options?: { pedidoRefPath?: string; kdsRefPath?: string }
): Promise<void> {
  if (novoStatus === "cancelado") {
    throw new Error("Cancelamento de pedido deve ser executado via cancelarPedidoFirestore.");
  }

  const batch = writeBatch(db);
  const alvoRef = doc(db, refPath);
  batch.update(alvoRef, { status: novoStatus, atualizadoEm: serverTimestamp() });

  if (options?.pedidoRefPath) {
    const pedidoOriginalRef = doc(db, options.pedidoRefPath);
    batch.update(pedidoOriginalRef, { status: novoStatus, atualizadoEm: serverTimestamp() });
  } else {
    // Quando a atualização parte de /restaurantes/{restId}/mesas/{mesa}/comandas_abertas/{clienteId}/pedidos/{pedidoId},
    // sincroniza também o ticket correspondente em /restaurantes/{restId}/kds_tickets/{pedidoId} caso exista.
    const matchPedido = refPath.match(
      /^restaurantes\/([^/]+)\/mesas\/[^/]+\/comandas_abertas\/[^/]+\/pedidos\/([^/]+)$/
    );
    const kdsPath = options?.kdsRefPath || (matchPedido ? `restaurantes/${matchPedido[1]}/kds_tickets/${matchPedido[2]}` : null);
    if (kdsPath && kdsPath !== refPath) {
      const kdsRef = doc(db, kdsPath);
      try {
        const kdsSnap = await getDoc(kdsRef);
        if (kdsSnap.exists()) {
          batch.update(kdsRef, { status: novoStatus, atualizadoEm: serverTimestamp() });
        }
      } catch {
        // Se não puder ler o KDS, segue com atualização do pedido principal
      }
    }
  }

  // Ticket KDS e pedido original mudam juntos ou não mudam.
  await batch.commit();
}

/**
 * Escuta pedidos de entrega direta que já nascem com status 'pronto' (requerProducao === false),
 * consultando diretamente as comandas ativas do salão sem depender de novos índices de collectionGroup.
 */
export function escutarPedidosEntregaDiretaProntos(
  restauranteId: string,
  comandasAtivas: Array<{ id: string; mesa: number | string }>,
  onAtualizacao: (pedidos: Array<PedidoComRef & { entregaDireta: true }>) => void
): Unsubscribe {
  const idFinal = (restauranteId || "demo").trim();
  const comandasUnicas = new Map<string, { id: string; mesa: string }>();
  for (const c of comandasAtivas) {
    const cId = String(c?.id || "").trim();
    const mesaStr = String(c?.mesa ?? "").trim();
    if (!cId || !mesaStr) continue;
    comandasUnicas.set(`${mesaStr}:${cId}`, { id: cId, mesa: mesaStr });
  }

  if (!idFinal || comandasUnicas.size === 0) {
    onAtualizacao([]);
    return () => {};
  }

  const porComanda = new Map<string, Array<PedidoComRef & { entregaDireta: true }>>();
  const emitir = () => {
    const todos: Array<PedidoComRef & { entregaDireta: true }> = [];
    porComanda.forEach((arr) => todos.push(...arr));
    todos.sort((a, b) => millisOu(a.criadoEm) - millisOu(b.criadoEm));
    onAtualizacao(todos);
  };

  const unsubs: Unsubscribe[] = [];
  comandasUnicas.forEach(({ id: cId, mesa: mesaStr }, chave) => {
    const pedRef = collection(
      db,
      "restaurantes",
      idFinal,
      "mesas",
      mesaStr,
      "comandas_abertas",
      cId,
      "pedidos"
    );
    const q = query(pedRef, where("status", "==", "pronto"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const lista: Array<PedidoComRef & { entregaDireta: true }> = [];
        snap.forEach((d) => {
          const data = d.data() as PedidoRodada;
          if (data.requerProducao !== false) return;
          lista.push({
            ...data,
            id: d.id,
            clienteId: data.clienteId || cId,
            mesa: data.mesa ?? mesaStr,
            refPath: d.ref.path,
            entregaDireta: true,
          });
        });
        porComanda.set(chave, lista);
        emitir();
      },
      (err) => {
        console.warn("Aviso ao escutar pedidos de entrega direta:", err);
      }
    );
    unsubs.push(unsub);
  });

  return () => {
    unsubs.forEach((u) => u());
  };
}

/**
 * Cancela um pedido via transação segura no backend, sincronizando KDS e recalculando o subtotal da comanda.
 */
export async function cancelarPedidoFirestore(
  restauranteId: string,
  mesa: number | string,
  clienteId: string,
  pedidoId: string,
  motivo?: string
): Promise<{ sucesso: boolean; idempotente?: boolean; subtotalAtualizado?: number }> {
  const cancelarFn = httpsCallable<
    { restauranteId: string; mesa: number | string; clienteId: string; pedidoId: string; motivo?: string },
    { sucesso: boolean; idempotente?: boolean; subtotalAtualizado?: number }
  >(functions, "cancelarPedidoBackend");
  const res = await cancelarFn({ restauranteId, mesa, clienteId, pedidoId, motivo });
  return res.data;
}

/**
 * Escuta as comandas abertas ativas (arquivada == false) de um restaurante via collectionGroup.
 * Possui fallback automático caso o índice composto ainda esteja em criação no Firestore.
 */
export function escutarComandasSalão(
  restauranteIdOuSlug: string,
  onAtualizacao: (comandas: (ComandaCliente & { refPath: string })[]) => void,
  _slugAlternativo?: string
): Unsubscribe {
  let ativo = true;
  let unsubAtual: Unsubscribe | null = null;

  const processarSnapshot = (snapshot: QuerySnapshot<DocumentData>) => {
    if (!ativo) return;
    const lista: (ComandaCliente & { refPath: string })[] = [];
    snapshot.docs.forEach((d) => {
      const data = d.data() as ComandaCliente & { arquivada?: boolean };
      if (data.arquivada === true) return;
      lista.push({
        ...data,
        id: d.id,
        refPath: d.ref.path,
      });
    });
    onAtualizacao(lista);
  };

  const iniciarFallback = () => {
    if (!ativo) return;
    const qFallback = query(
      collectionGroup(db, "comandas_abertas"),
      where("restauranteId", "==", restauranteIdOuSlug)
    );
    unsubAtual = onSnapshot(qFallback, processarSnapshot, (err) => {
      console.warn("Listener de comandas do salão indisponível:", err);
    });
  };

  const qPrimaria = query(
    collectionGroup(db, "comandas_abertas"),
    where("restauranteId", "==", restauranteIdOuSlug),
    where("arquivada", "==", false)
  );

  unsubAtual = onSnapshot(qPrimaria, processarSnapshot, (err) => {
    if ((err as { code?: string })?.code === "failed-precondition") {
      iniciarFallback();
      return;
    }
    console.warn("Listener de comandas do salão indisponível:", err);
  });

  return () => {
    ativo = false;
    if (unsubAtual) {
      unsubAtual();
      unsubAtual = null;
    }
  };
}

/**
 * Escuta os pedidos/rodadas de uma mesa específica em tempo real para exibir os pratos nas comandas.
 */
export function escutarPedidosMesa(
  restauranteIdOuSlug: string,
  mesaNumero: number | string,
  onAtualizacao: (pedidos: PedidoComRef[]) => void,
  slugAlternativo?: string,
  comandasIds?: string[]
): Unsubscribe {
  const numMesa = Number(mesaNumero) || mesaNumero;
  const idCanonical = (restauranteIdOuSlug || slugAlternativo || "").trim();
  if (!idCanonical) {
    onAtualizacao([]);
    return () => {};
  }

  // Quando as comandas ativas da mesa são informadas, escuta diretamente suas
  // subcoleções `pedidos` (sem depender de índices/regras de collectionGroup).
  if (Array.isArray(comandasIds)) {
    const idsLimpos = Array.from(new Set(comandasIds.map((id) => String(id || "").trim()).filter(Boolean)));
    if (idsLimpos.length === 0) {
      onAtualizacao([]);
      return () => {};
    }

    const pedidosPorComanda = new Map<string, PedidoComRef[]>();
    const emitir = () => {
      const todos: PedidoComRef[] = [];
      pedidosPorComanda.forEach((arr) => todos.push(...arr));
      onAtualizacao(todos);
    };

    const unsubs = idsLimpos.map((clienteId) => {
      const colRef = collection(
        db,
        "restaurantes",
        idCanonical,
        "mesas",
        String(mesaNumero),
        "comandas_abertas",
        clienteId,
        "pedidos"
      );
      return onSnapshot(
        colRef,
        (snapshot) => {
          const lista: PedidoComRef[] = [];
          snapshot.forEach((d) => {
            const dados = d.data() as PedidoRodada;
            lista.push({
              ...dados,
              clienteId: dados.clienteId || clienteId,
              id: d.id,
              refPath: d.ref.path,
            });
          });
          pedidosPorComanda.set(clienteId, lista);
          emitir();
        },
        (err) => {
          console.warn(`Listener de pedidos da comanda ${clienteId} (Mesa ${mesaNumero}) indisponível:`, err);
          pedidosPorComanda.set(clienteId, []);
          emitir();
        }
      );
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }

  // Fallback via collectionGroup apenas para chamadas sem comandasIds.
  const q = query(
    collectionGroup(db, "pedidos"),
    where("restauranteId", "==", idCanonical)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const lista: PedidoComRef[] = [];
      snapshot.forEach((d) => {
        const dados = d.data() as PedidoRodada & { mesa?: number | string; numeroMesa?: number | string };
        const mesaDoPedido = dados.numeroMesa ?? dados.mesa;
        const mesmaMesa =
          Number.isFinite(Number(numMesa)) && Number.isFinite(Number(mesaDoPedido))
            ? Number(mesaDoPedido) === Number(numMesa)
            : String(mesaDoPedido) === String(numMesa);
        if (!mesmaMesa) return;
        lista.push({ ...dados, id: d.id, refPath: d.ref.path });
      });
      onAtualizacao(lista);
    },
    (err) => {
      console.warn(`Listener de pedidos da Mesa ${mesaNumero} indisponível:`, err);
      onAtualizacao([]);
    }
  );
}

/**
 * Marca uma comanda específica como 'pago' no Firestore (ação exclusiva do lojista/garçom).
 */
export async function marcarComandaPagaFirestore(
  restauranteId: string,
  mesaNumero: number | string,
  clienteId: string
): Promise<void> {
  // O backend fecha a comanda e cria, na mesma transação, o evento de sell-out
  // derivado dos itens efetivamente gravados e validados pelo servidor.
  const fecharComandaFn = httpsCallable(functions, "fecharComandaBackend");
  await fecharComandaFn({
    restauranteId,
    mesa: mesaNumero,
    clienteId,
  });
}

/**
 * Desativa permanentemente uma mesa pelo backend, revogando o QR e preservando auditoria.
 */
export async function desativarMesaFirestore(
  restauranteId: string,
  mesaNumero: number | string
): Promise<void> {
  const desativarFn = httpsCallable(functions, "desativarMesaBackend");
  await desativarFn({ restauranteId, mesa: mesaNumero });
}

/**
 * Cliente solicita a presença do Garçom na mesa com anti-flooding integrado.
 */
export async function chamarGarcomFirestore(params: {
  restauranteId: string;
  mesaNumero: number | string;
  clienteId: string;
  nomeCliente?: string;
  motivo?: string;
  slug?: string;
  qrCredencial: string;
}): Promise<void> {
  const chamarFn = httpsCallable(functions, "chamarGarcomBackend");
  await chamarFn({
    restauranteId: params.restauranteId || params.slug,
    mesa: params.mesaNumero,
    nomeCliente: params.nomeCliente || "Cliente",
    motivo: params.motivo || "Atendimento",
    qrCredencial: params.qrCredencial,
  });
}

/**
 * Garçom atende e desativa o chamado da mesa.
 */
export async function atenderGarcomFirestore(
  restauranteId: string,
  mesaNumero: number | string,
  clienteId: string
): Promise<void> {
  const comandaRef = doc(
    db,
    "restaurantes",
    restauranteId,
    "mesas",
    String(mesaNumero),
    "comandas_abertas",
    clienteId
  );

  await updateDoc(comandaRef, {
    "chamadoGarcom.ativo": false,
    atualizadoEm: serverTimestamp(),
  });
}

/**
 * Garçom/Admin liga ou desliga a taxa de serviço; o cliente enxerga o mesmo valor em tempo real.
 */
export async function definirTaxaServicoMesa(
  restauranteId: string,
  mesaNumero: number | string,
  comandasIds: string[],
  ativa: boolean
): Promise<void> {
  const definirTaxaFn = httpsCallable(functions, "definirTaxaServicoMesaBackend");
  await definirTaxaFn({
    restauranteId,
    mesa: mesaNumero,
    comandasIds,
    ativa,
  });
}

/**
 * Libera a mesa fechando as comandas, limpando os pedidos filhos e registrando o histórico no backend.
 */
export async function liberarMesaFirestore(
  restauranteId: string,
  mesaNumero: number | string,
  comandasIds: string[],
  opcoes?: {
    forcar?: boolean;
    motivoEncerramento?: string;
    observacaoEncerramento?: string;
  }
): Promise<void> {
  const liberarMesaFn = httpsCallable(functions, "liberarMesaBackend");
  await liberarMesaFn({
    restauranteId,
    mesa: mesaNumero,
    comandasIds,
    ...(opcoes?.forcar ? {
      forcar: true,
      motivoEncerramento: opcoes.motivoEncerramento,
      observacaoEncerramento: opcoes.observacaoEncerramento || "",
    } : {}),
  });
}

/**
 * Escuta as sessões encerradas no histórico para a inteligência de salão (Heatmap & Faturamento Real)
 */
export function escutarHistoricoSessoesMesas(
  restauranteId: string,
  onAtualizacao: (sessoes: import("@/types").HistoricoSessaoMesa[]) => void
): Unsubscribe {
  const colRef = collection(
    db,
    "restaurantes",
    restauranteId,
    "historico_sessoes_mesas"
  );
  const q = query(colRef, orderBy("liberadaEm", "desc"), limit(100));

  try {
    return onSnapshot(
      q,
      (snapshot) => {
        const lista: import("@/types").HistoricoSessaoMesa[] = [];
        snapshot.forEach((d) => {
          lista.push({
            ...(d.data() as import("@/types").HistoricoSessaoMesa),
            id: d.id,
          });
        });
        onAtualizacao(lista);
      },
      (err) => {
        console.warn("Falha ao escutar histórico de sessões das mesas:", err);
        onAtualizacao([]);
      }
    );
  } catch {
    return () => {};
  }
}

/**
 * Escuta as métricas consolidadas (documento agregador econômico) do mês atual
 */
export function escutarMetricasConsolidadas(
  restauranteId: string,
  onAtualizacao: (metricas: { totalFaturado: number; totalSessoes: number; totalClientes: number } | null) => void
): Unsubscribe {
  const agora = new Date();
  const chaveMes = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`;
  const docRef = doc(db, "restaurantes", restauranteId, "metricas_consolidadas", chaveMes);

  try {
    return onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          onAtualizacao({
            totalFaturado: Number(d.totalFaturado) || 0,
            totalSessoes: Number(d.totalSessoes) || 0,
            totalClientes: Number(d.totalClientes) || 0,
          });
        } else {
          onAtualizacao(null);
        }
      },
      (err) => {
        console.warn("Falha ao escutar métricas consolidadas:", err);
        onAtualizacao(null);
      }
    );
  } catch {
    return () => {};
  }
}

/**
 * Injeta o Ticket lido por QR Code na contingência diretamente no Firestore.
 */
export async function injetarTicketContingencia(
  restauranteId: string,
  ticket: {
    id: string;
    mesa: number | string;
    clienteId: string;
    nomeCliente: string;
    itens: {
      menuItemId: string;
      quantidade: number;
      modificadores?: { grupo: string; opcao: string }[];
      observacoes?: string;
    }[];
  }
): Promise<{ subtotal: number; pedidoId: string }> {
  // Mesmo em contingência, preços e itens são recalculados pelo servidor.
  // Nunca gravar comanda, pedido ou KDS diretamente do navegador.
  const lancarGarcomFn = httpsCallable(functions, "lancarPedidoGarcom");
  const resposta = await lancarGarcomFn({
    restauranteId,
    pedidoId: ticket.id,
    mesa: ticket.mesa,
    clienteId: ticket.clienteId,
    nomeCliente: ticket.nomeCliente,
    itens: ticket.itens.map((item) => ({
      menuItemId: item.menuItemId,
      quantidade: item.quantidade,
      modificadores: item.modificadores || [],
      observacoes: item.observacoes || "",
    })),
  });
  const dados = resposta.data as { subtotal?: number; pedidoId?: string };
  if (typeof dados.subtotal !== "number" || typeof dados.pedidoId !== "string") {
    throw new Error("O backend não confirmou o subtotal autoritativo do pedido.");
  }
  return { subtotal: dados.subtotal, pedidoId: dados.pedidoId };
}

/**
 * Lança um item manualmente em uma mesa (ação do Garçom ou Admin).
 * Cria o documento na subcoleção 'pedidos' com status 'a_fazer' (garantindo injeção no KDS)
 * e atualiza o subtotal acumulado na comanda pai via increment.
 */
export async function lancarItemManualFirestore(params: {
  restauranteId: string;
  slug?: string;
  mesaNumero: number | string;
  clienteNome: string;
  clienteId?: string;
  item: MenuItem;
  quantidade: number;
  observacao?: string;
  modificadores?: ModificadorSelecionadoPedido[];
  precoUnitarioFinal?: number;
}): Promise<void> {
  const idFinal = (params.restauranteId || params.slug || "demo").trim();
  const cId = params.clienteId || `garcom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const pedidoId = `ped-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const precoUnitario =
    typeof params.precoUnitarioFinal === "number" && Number.isFinite(params.precoUnitarioFinal)
      ? params.precoUnitarioFinal
      : Number(params.item.precoBase) || 0;
  const subtotalItem = Number((precoUnitario * params.quantidade).toFixed(2));
  const modificadoresLimpos: ModificadorSelecionadoPedido[] = (params.modificadores || []).map((m) => ({
    grupo: m.grupo,
    opcao: m.opcao,
    ...(m.precoAdicional !== undefined ? { precoAdicional: m.precoAdicional } : {}),
    ...(m.quantidade && m.quantidade > 1 ? { quantidade: m.quantidade } : {}),
    ...(m.grupoId ? { grupoId: m.grupoId } : {}),
    ...(m.opcaoId ? { opcaoId: m.opcaoId } : {}),
    ...(m.opcaoGlobalId ? { opcaoGlobalId: m.opcaoGlobalId } : {}),
    ...(m.papel ? { papel: m.papel } : {}),
  }));

  const itensMapeados = [
    {
      menuItemId: params.item.id,
      nome: params.item.nome,
      quantidade: params.quantidade,
      precoFinal: precoUnitario,
      precoUnitarioEsperadoCentavos: Math.round(precoUnitario * 100),
      modificadores: modificadoresLimpos,
      observacoes: params.observacao || "",
      tempoPreparoEstimado: params.item.tempoPreparoEstimado,
    },
  ];

  // 1. ZONA DE SOMBRA: Se o dispositivo já estiver sem conexão, salva diretamente na fila IndexedDB
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enfileirarPedidoOffline({
      id: pedidoId,
      restauranteId: idFinal,
      slug: params.slug || idFinal,
      mesaNumero: params.mesaNumero,
      clienteNome: params.clienteNome.trim(),
      clienteId: cId,
      itens: itensMapeados,
      subtotal: subtotalItem,
      observacao: params.observacao,
      criadoEmMillis: Date.now(),
      tentativas: 0,
      status: "pendente",
      origem: "garcom",
    });
    return;
  }

  // 2. DISPARO ONLINE TRANSACIONAL & IDEMPOTENTE NO BACKEND
  try {
    const lancarGarcomFn = httpsCallable(functions, "lancarPedidoGarcom");
    await lancarGarcomFn({
      restauranteId: idFinal,
      slug: params.slug || idFinal,
      pedidoId,
      mesa: params.mesaNumero,
      clienteId: cId,
      nomeCliente: params.clienteNome.trim(),
      itens: itensMapeados,
      subtotal: subtotalItem,
      subtotalEsperadoCentavos: Math.round(subtotalItem * 100),
    });
  } catch (err: any) {
    const code = String(err?.code || "");
    const erroPermanente =
      code.includes("permission-denied") ||
      code.includes("unauthenticated") ||
      code.includes("invalid-argument") ||
      code.includes("not-found") ||
      code.includes("failed-precondition") ||
      code.includes("already-exists");
    if (erroPermanente) {
      throw err;
    }

    console.warn("Falha de rede ao submeter pedido do garçom. Roteando para fila IndexedDB offline:", err);
    // Em caso de falha de conexão ou timeout, enfileira o mesmo pedidoId para persistência idempotente
    await enfileirarPedidoOffline({
      id: pedidoId,
      restauranteId: idFinal,
      slug: params.slug || idFinal,
      mesaNumero: params.mesaNumero,
      clienteNome: params.clienteNome.trim(),
      clienteId: cId,
      itens: itensMapeados,
      subtotal: subtotalItem,
      observacao: params.observacao,
      criadoEmMillis: Date.now(),
      tentativas: 1,
      status: "pendente",
      origem: "garcom",
      ultimoErro: String(err?.message || err),
    });
  }
}

/**
 * Escuta todos os pedidos/rodadas já realizados por um cliente específico na sua comanda.
 */
export function escutarPedidosCliente(
  restauranteId: string,
  mesaNumero: number | string,
  clienteId: string,
  onAtualizacao: (pedidos: PedidoRodada[]) => void
): Unsubscribe {
  const colRef = collection(
    db,
    "restaurantes",
    restauranteId,
    "mesas",
    String(mesaNumero),
    "comandas_abertas",
    clienteId,
    "pedidos"
  );

  const q = query(colRef, orderBy("criadoEm", "asc"));

  return onSnapshot(
    q,
    (snapshot) => {
      const lista: PedidoRodada[] = [];
      snapshot.forEach((d) => {
        lista.push({ ...(d.data() as PedidoRodada), id: d.id });
      });
      onAtualizacao(lista);
    },
    (err) => {
      console.error(`Erro ao escutar pedidos do cliente ${clienteId} na mesa ${mesaNumero}:`, err);
    }
  );
}

/**
 * Garçom assume o atendimento das comandas ativas de uma mesa
 */
export async function assumirAtendimentoMesa(
  restauranteId: string,
  mesaNumero: number | string,
  garcom: { uid: string; nome: string; fotoUrl?: string }
): Promise<void> {
  const comandasCol = collection(
    db,
    "restaurantes",
    restauranteId,
    "mesas",
    String(mesaNumero),
    "comandas_abertas"
  );

  const snap = await getDocs(comandasCol);
  const { writeBatch } = await import("firebase/firestore");
  const batch = writeBatch(db);

  snap.forEach((d) => {
    const data = d.data();
    if (data.status !== "pago" && !data.arquivada) {
      batch.update(d.ref, {
        garcomResponsavel: {
          uid: garcom.uid,
          nome: garcom.nome,
          fotoUrl: garcom.fotoUrl || null,
          assumidoEm: serverTimestamp(),
        },
        "chamadoGarcom.ativo": false,
        atualizadoEm: serverTimestamp(),
      });
    }
  });

  await batch.commit();
}

/**
 * Transfere o atendimento da mesa para outro garçom (troca de turno / substituição)
 */
export async function transferirAtendimentoMesa(
  restauranteId: string,
  mesaNumero: number | string,
  novoGarcom: { uid: string; nome: string; fotoUrl?: string },
  garcomAnteriorNome?: string
): Promise<void> {
  const comandasCol = collection(
    db,
    "restaurantes",
    restauranteId,
    "mesas",
    String(mesaNumero),
    "comandas_abertas"
  );

  const snap = await getDocs(comandasCol);
  const { writeBatch } = await import("firebase/firestore");
  const batch = writeBatch(db);

  snap.forEach((d) => {
    const data = d.data();
    if (data.status !== "pago" && !data.arquivada) {
      batch.update(d.ref, {
        garcomResponsavel: {
          uid: novoGarcom.uid,
          nome: novoGarcom.nome,
          fotoUrl: novoGarcom.fotoUrl || null,
          assumidoEm: serverTimestamp(),
          transferidoDe: garcomAnteriorNome || "Outro Garçom",
        },
        atualizadoEm: serverTimestamp(),
      });
    }
  });

  await batch.commit();
}

function ordenarOpcoesGlobais(lista: OpcaoComposicaoGlobal[]): OpcaoComposicaoGlobal[] {
  return [...lista].sort((a, b) => {
    const ordemA = a.ordem ?? 9999;
    const ordemB = b.ordem ?? 9999;
    if (ordemA !== ordemB) return ordemA - ordemB;
    return a.nome.localeCompare(b.nome);
  });
}

export async function obterOpcoesComposicao(
  restauranteId: string
): Promise<OpcaoComposicaoGlobal[]> {
  if (!restauranteId || restauranteId === "rest-demo-alpha" || restauranteId === "demo") {
    return [];
  }
  try {
    const snap = await getDocs(
      collection(db, "restaurantes", restauranteId, "opcoes_composicao")
    );
    const lista: OpcaoComposicaoGlobal[] = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      lista.push({
        id: d.id,
        nome: String(data.nome || ""),
        tipo: (data.tipo as OpcaoComposicaoGlobal["tipo"]) || "complemento",
        descricao: typeof data.descricao === "string" ? data.descricao : undefined,
        fotoUrl: typeof data.fotoUrl === "string" ? data.fotoUrl : undefined,
        precoAdicionalPadrao: Number(data.precoAdicionalPadrao) || 0,
        ativo: data.ativo !== false,
        ordem: typeof data.ordem === "number" ? data.ordem : undefined,
        atualizadoEm: typeof data.atualizadoEm === "string" ? data.atualizadoEm : undefined,
      });
    });
    return ordenarOpcoesGlobais(lista);
  } catch (err) {
    console.warn("Falha ao carregar biblioteca de opções de composição:", err);
    return [];
  }
}

export function escutarOpcoesComposicao(
  restauranteId: string,
  onAtualizacao: (opcoes: OpcaoComposicaoGlobal[]) => void
): Unsubscribe {
  if (!restauranteId || restauranteId === "rest-demo-alpha" || restauranteId === "demo") {
    onAtualizacao([]);
    return () => {};
  }
  const colRef = collection(db, "restaurantes", restauranteId, "opcoes_composicao");
  return onSnapshot(
    colRef,
    (snap) => {
      const lista: OpcaoComposicaoGlobal[] = [];
      snap.forEach((d) => {
        const data = d.data() || {};
        lista.push({
          id: d.id,
          nome: String(data.nome || ""),
          tipo: (data.tipo as OpcaoComposicaoGlobal["tipo"]) || "complemento",
          descricao: typeof data.descricao === "string" ? data.descricao : undefined,
          fotoUrl: typeof data.fotoUrl === "string" ? data.fotoUrl : undefined,
          precoAdicionalPadrao: Number(data.precoAdicionalPadrao) || 0,
          ativo: data.ativo !== false,
          ordem: typeof data.ordem === "number" ? data.ordem : undefined,
          atualizadoEm: typeof data.atualizadoEm === "string" ? data.atualizadoEm : undefined,
        });
      });
      onAtualizacao(ordenarOpcoesGlobais(lista));
    },
    (err) => {
      console.warn("Listener de opcoes_composicao indisponível:", err);
      onAtualizacao([]);
    }
  );
}

export async function salvarOpcaoComposicao(
  restauranteId: string,
  opcao: OpcaoComposicaoGlobal
): Promise<void> {
  const { id, ...dados } = opcao;
  const payload = {
    nome: dados.nome.trim(),
    tipo: dados.tipo,
    precoAdicionalPadrao: Math.max(0, Number(dados.precoAdicionalPadrao) || 0),
    ativo: dados.ativo !== false,
    ...(dados.descricao?.trim() ? { descricao: dados.descricao.trim() } : {}),
    ...(dados.fotoUrl?.trim() ? { fotoUrl: dados.fotoUrl.trim() } : {}),
    ...(typeof dados.ordem === "number" ? { ordem: dados.ordem } : {}),
    atualizadoEm: new Date().toISOString(),
  };
  await setDoc(
    doc(db, "restaurantes", restauranteId, "opcoes_composicao", id),
    payload,
    { merge: true }
  );
}

export async function alternarDisponibilidadeOpcaoComposicao(
  restauranteId: string,
  opcaoId: string,
  ativo: boolean
): Promise<void> {
  await updateDoc(doc(db, "restaurantes", restauranteId, "opcoes_composicao", opcaoId), {
    ativo,
    atualizadoEm: new Date().toISOString(),
  });
}

export async function excluirOpcaoComposicao(
  restauranteId: string,
  opcaoId: string
): Promise<void> {
  const { deleteDoc } = await import("firebase/firestore");
  await deleteDoc(doc(db, "restaurantes", restauranteId, "opcoes_composicao", opcaoId));
}

export async function abrirSessaoSelfServiceFirestore(params: {
  restauranteId: string;
  slug?: string;
  mesa: number | string;
  mesaToken?: string;
  qrCredencial?: string;
  nomeCliente: string;
}): Promise<{
  sucesso: boolean;
  restauranteId: string;
  mesa: number;
  clienteId: string;
  nomeCliente: string;
  comandaQrCodigo: string;
  comandaQrExpiraEm: number;
  mesaToken?: string | null;
}> {
  const abrirFn = httpsCallable<
    typeof params,
    {
      sucesso: boolean;
      restauranteId: string;
      mesa: number;
      clienteId: string;
      nomeCliente: string;
      comandaQrCodigo: string;
      comandaQrExpiraEm: number;
      mesaToken?: string | null;
    }
  >(functions, "abrirSessaoSelfServiceBackend");
  const resp = await abrirFn(params);
  return resp.data;
}

export async function lancarConsumoSelfServiceFirestore(params: {
  restauranteId: string;
  pedidoId: string;
  comandaQrCodigo?: string;
  mesa?: number | string;
  clienteId?: string;
  nomeCliente?: string;
  modalidade: ModalidadeSelfService;
  pesoBrutoG?: number;
  taraG?: number;
  taraRecipienteId?: string;
  quantidade?: number;
  valorEsperadoCentavos?: number;
  observacao?: string;
  operadorNome?: string;
  corrigindoPedidoId?: string;
  motivoCorrecao?: string;
  reabrirSeContaPedida?: boolean;
}): Promise<{
  sucesso: boolean;
  idempotente?: boolean;
  pedidoId: string;
  kdsTicketId: null;
  requerProducao: false;
  valorLancado: number;
  subtotalComanda: number;
  selfServiceSnapshot?: SelfServiceLancamentoSnapshot;
}> {
  const lancarFn = httpsCallable<
    typeof params,
    {
      sucesso: boolean;
      idempotente?: boolean;
      pedidoId: string;
      kdsTicketId: null;
      requerProducao: false;
      valorLancado: number;
      subtotalComanda: number;
      selfServiceSnapshot?: SelfServiceLancamentoSnapshot;
    }
  >(functions, "lancarConsumoSelfServiceBackend");
  const resp = await lancarFn(params);
  return resp.data;
}
