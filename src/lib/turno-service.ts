import { db, functions } from "@/lib/firebase";
import { doc, updateDoc, onSnapshot, serverTimestamp } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

export type StatusTurno = "fora_de_turno" | "em_servico" | "pausa";

export interface DadosTurnoColaborador {
  uid: string;
  nome: string;
  role: "garcom" | "cozinha";
  statusTurno: StatusTurno;
  fotoUrl?: string;
  turnoIniciadoEm?: any;
  turnoPausadoEm?: any;
  turnoEncerradoEm?: any;
}

/**
 * Inicia o turno de serviço ativo de um colaborador
 */
export async function iniciarTurno(restauranteId: string, membroId: string): Promise<void> {
  if (!restauranteId || !membroId) return;
  const membroRef = doc(db, "restaurantes", restauranteId, "equipe", membroId);
  await updateDoc(membroRef, {
    statusTurno: "em_servico",
    turnoIniciadoEm: serverTimestamp(),
    atualizadoEm: serverTimestamp(),
  });
}

/**
 * Pausa temporariamente o turno de serviço (refeição, descanso)
 */
export async function pausarTurno(restauranteId: string, membroId: string): Promise<void> {
  if (!restauranteId || !membroId) return;
  const membroRef = doc(db, "restaurantes", restauranteId, "equipe", membroId);
  await updateDoc(membroRef, {
    statusTurno: "pausa",
    turnoPausadoEm: serverTimestamp(),
    atualizadoEm: serverTimestamp(),
  });
}

/**
 * Encerra o turno de serviço do colaborador
 */
export async function encerrarTurno(restauranteId: string, membroId: string): Promise<void> {
  if (!restauranteId || !membroId) return;
  const membroRef = doc(db, "restaurantes", restauranteId, "equipe", membroId);
  await updateDoc(membroRef, {
    statusTurno: "fora_de_turno",
    turnoEncerradoEm: serverTimestamp(),
    atualizadoEm: serverTimestamp(),
  });
}

/**
 * Escuta em tempo real o status de turno do colaborador logado
 */
export function escutarStatusTurno(
  restauranteId: string,
  membroId: string,
  onUpdate: (status: StatusTurno, dados?: DadosTurnoColaborador) => void
): () => void {
  if (!restauranteId || !membroId) return () => {};
  const membroRef = doc(db, "restaurantes", restauranteId, "equipe", membroId);

  return onSnapshot(
    membroRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as DadosTurnoColaborador;
        onUpdate(data.statusTurno || "fora_de_turno", data);
      } else {
        onUpdate("fora_de_turno");
      }
    },
    (err) => {
      console.warn("Aviso ao escutar status de turno:", err);
      onUpdate("fora_de_turno");
    }
  );
}

/**
 * Consulta os garçons atualmente em serviço ativo via Cloud Function segura (listarEquipePublica),
 * mantendo a coleção privada `equipe` fechada contra leitura direta de PINs/crachás por outros garçons.
 */
export function escutarGarconsEmServico(
  restauranteId: string,
  onUpdate: (garcons: Array<{ uid: string; nome: string; fotoUrl?: string }>) => void
): () => void {
  if (!restauranteId) return () => {};
  let ativo = true;

  const listarEquipeFn = httpsCallable<
    { restauranteId: string; role: "garcom" },
    {
      membros?: Array<{
        uid?: string;
        id?: string;
        nome?: string;
        fotoUrl?: string | null;
        statusTurno?: StatusTurno;
      }>;
    }
  >(functions, "listarEquipePublica");

  const carregar = async () => {
    try {
      const res = await listarEquipeFn({ restauranteId, role: "garcom" });
      if (!ativo) return;
      const lista = (res.data?.membros || [])
        .filter((m) => m.statusTurno === "em_servico")
        .map((m) => ({
          uid: String(m.uid || m.id || ""),
          nome: m.nome || "Garçom",
          fotoUrl: m.fotoUrl || undefined,
        }))
        .filter((m) => Boolean(m.uid));
      onUpdate(lista);
    } catch (err) {
      if (!ativo) return;
      console.warn("Aviso ao consultar garçons em serviço:", err);
      onUpdate([]);
    }
  };

  void carregar();
  const intervalo = setInterval(() => {
    void carregar();
  }, 30000);

  return () => {
    ativo = false;
    clearInterval(intervalo);
  };
}

