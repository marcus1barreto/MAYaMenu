"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { QRCodeSVG } from "qrcode.react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  salvarConfigMesa,
  alternarStatusLoteMesas,
  escutarConfigsMesas,
  reativarMesaFirestore,
  emitirCredencialMesaFirestore,
  type ConfigMesa,
} from "@/lib/mesas-service";
import { desativarMesaFirestore } from "@/lib/restaurante-service";
import { db } from "@/lib/firebase";
import { collection, onSnapshot, query, where, deleteField } from "firebase/firestore";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import {
  CalendarClock,
  UserCheck,
  CheckCircle2,
  XCircle,
  Lock,
  Unlock,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";

interface SetupMesasProps {
  restauranteId: string;
  maxMesas: number;
  quantidadeSalao?: number;
  onAlterarQuantidadeSalao?: (novaQtd: number) => Promise<void>;
}

interface MembroGarcom {
  uid: string;
  nome: string;
  fotoUrl?: string;
}

export function SetupMesas({
  restauranteId,
  maxMesas,
  quantidadeSalao,
  onAlterarQuantidadeSalao,
}: SetupMesasProps) {
  const [configs, setConfigs] = useState<Record<number, ConfigMesa>>({});
  const [garcons, setGarcons] = useState<MembroGarcom[]>([]);
  const [salvandoNum, setSalvandoNum] = useState<number | null>(null);
  const [qtdMesasInput, setQtdMesasInput] = useState<string>("");
  const [aplicandoQtd, setAplicandoQtd] = useState(false);
  const [mostrarPausadas, setMostrarPausadas] = useState(false);
  const [qrReativacao, setQrReativacao] = useState<{
    mesa: number;
    url: string;
    qrCredencial: string;
    qrVersao: number;
  } | null>(null);

  // Modal de Reserva
  const [mesaParaReservar, setMesaParaReservar] = useState<number | null>(null);
  const [nomeClienteReserva, setNomeClienteReserva] = useState("");
  const [horarioReserva, setHorarioReserva] = useState("");
  const [qtdPessoasReserva, setQtdPessoasReserva] = useState("2");

  // Escuta as configurações das mesas
  useEffect(() => {
    if (!restauranteId) return;
    const unsub = escutarConfigsMesas(restauranteId, (dados) => {
      setConfigs(dados);
    });
    return () => unsub();
  }, [restauranteId]);

  // Escuta garçons disponíveis para atribuição de praça
  useEffect(() => {
    if (!restauranteId) return;
    const equipeCol = collection(db, "restaurantes", restauranteId, "equipe");
    const q = query(equipeCol, where("role", "==", "garcom"));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const lista: MembroGarcom[] = [];
        snap.forEach((d) => {
          const item = d.data();
          lista.push({
            uid: d.id,
            nome: item.nome || "Garçom",
            fotoUrl: item.fotoUrl,
          });
        });
        setGarcons(lista);
      },
      (err) => console.warn("Aviso ao buscar garçons para setup:", err)
    );

    return () => unsub();
  }, [restauranteId]);

  // Alternar ativação de uma mesa individual
  const handleToggleAtiva = async (
    num: number,
    estadoAtual: boolean,
    statusEstrutural?: ConfigMesa["statusEstrutural"]
  ) => {
    setSalvandoNum(num);
    try {
      if (estadoAtual) {
        // Desativação permanente: backend verifica comandas/KDS e revoga a credencial QR.
        await desativarMesaFirestore(restauranteId, num);
      } else {
        // Uma mesa desativada permanentemente só pode voltar por fluxo backend que emita
        // uma nova credencial QR. Não reativar alterando campos diretamente no cliente.
        if (statusEstrutural === "inativa") {
          const resultado = await reativarMesaFirestore(restauranteId, num);
          if (!resultado.qrCredencial || !resultado.slug || !resultado.qrVersao) {
            throw new Error("Mesa reativada sem nova credencial disponível. Solicite rotação do QR à administração.");
          }
          const url = new URL(`/r/${encodeURIComponent(resultado.slug)}`, window.location.origin);
          url.searchParams.set("mesa", String(num));
          url.searchParams.set("qr", resultado.qrCredencial);
          setQrReativacao({
            mesa: num,
            url: url.toString(),
            qrCredencial: resultado.qrCredencial,
            qrVersao: resultado.qrVersao,
          });
          return;
        }
        await salvarConfigMesa(restauranteId, num, { ativa: true });
      }
    } catch (err) {
      console.error("Falha ao alterar estado da mesa:", err);
      notificarToast(err instanceof Error ? err.message : "Não foi possível alterar o estado da mesa.", "erro");
    } finally {
      setSalvandoNum(null);
    }
  };

  // Emite ou rotaciona o QR físico; o segredo só é mostrado nesta sessão.
  const handleEmitirQr = async (num: number, rotacionar: boolean) => {
    if (!restauranteId) {
      notificarToast("Restaurante não identificado nesta sessão. Entre com a conta do proprietário da loja.", "aviso");
      return;
    }
    if (rotacionar) {
      const confirmou = await confirmarAcao({
        titulo: `Rotacionar QR da Mesa ${num}`,
        descricao: "Rotacionar o QR invalidará imediatamente o código físico anterior. Deseja continuar?",
        textoConfirmar: "Rotacionar QR",
        destrutivo: true,
      });
      if (!confirmou) return;
    }
    setSalvandoNum(num);
    try {
      const resultado = await emitirCredencialMesaFirestore(restauranteId, num, rotacionar);
      if (!resultado.qrCredencial || !resultado.slug || !resultado.qrVersao) {
        notificarToast("Esta mesa já possui QR configurado. Para obter um novo código, confirme a rotação.", "aviso");
        return;
      }
      const url = new URL(`/r/${encodeURIComponent(resultado.slug)}`, window.location.origin);
      url.searchParams.set("mesa", String(num));
      url.searchParams.set("qr", resultado.qrCredencial);
      setQrReativacao({
        mesa: num,
        url: url.toString(),
        qrCredencial: resultado.qrCredencial,
        qrVersao: resultado.qrVersao,
      });
    } catch (err) {
      console.error("Falha ao emitir QR da mesa:", err);
      notificarToast(err instanceof Error ? err.message : "Não foi possível emitir o QR da mesa.", "erro");
    } finally {
      setSalvandoNum(null);
    }
  };

  // Alterar modo de atendimento (livre ou garçom fixo)
  const handleAtribuirGarcom = async (num: number, garcomId: string) => {
    setSalvandoNum(num);
    try {
      if (garcomId === "livre") {
        await salvarConfigMesa(restauranteId, num, {
          modoAtendimento: "livre",
          garcomFixoId: deleteField(),
          garcomFixoNome: deleteField(),
        });
      } else {
        const garcomSelecionado = garcons.find((g) => g.uid === garcomId);
        await salvarConfigMesa(restauranteId, num, {
          modoAtendimento: "garcom_fixo",
          garcomFixoId: garcomId,
          garcomFixoNome: garcomSelecionado?.nome || "Garçom",
        });
      }
    } catch (err) {
      console.error("Falha ao atribuir garçom à mesa:", err);
    } finally {
      setSalvandoNum(null);
    }
  };

  // Salvar Reserva
  const handleConfirmarReserva = async () => {
    if (!mesaParaReservar || !nomeClienteReserva.trim()) return;
    setSalvandoNum(mesaParaReservar);
    try {
      await salvarConfigMesa(restauranteId, mesaParaReservar, {
        statusEstrutural: "reservada",
        reserva: {
          nomeCliente: nomeClienteReserva.trim(),
          horario: horarioReserva.trim() || "Hoje",
          quantidadePessoas: Number(qtdPessoasReserva) || 2,
        },
      });
      setMesaParaReservar(null);
      setNomeClienteReserva("");
      setHorarioReserva("");
    } catch (err) {
      console.error("Falha ao reservar mesa:", err);
    } finally {
      setSalvandoNum(null);
    }
  };

  // Liberar Reserva / Desbloquear Mesa
  const handleLiberarStatusEstrutural = async (num: number) => {
    setSalvandoNum(num);
    try {
      await salvarConfigMesa(restauranteId, num, {
        statusEstrutural: "livre",
        reserva: deleteField() as any,
      });
    } catch (err) {
      console.error("Falha ao liberar mesa:", err);
    } finally {
      setSalvandoNum(null);
    }
  };

  // Bloquear mesa para manutenção
  const handleToggleBloqueio = async (num: number, estaBloqueada: boolean) => {
    setSalvandoNum(num);
    try {
      await salvarConfigMesa(restauranteId, num, {
        statusEstrutural: estaBloqueada ? "livre" : "bloqueada",
      });
    } catch (err) {
      console.error("Falha ao bloquear/desbloquear mesa:", err);
    } finally {
      setSalvandoNum(null);
    }
  };

  // Estatísticas do Salão (respeita a quantidade real configurada de 1 até maxMesas)
  const totalSalao = Math.max(
    1,
    Math.min(maxMesas, quantidadeSalao ?? Math.min(maxMesas, 20))
  );
  const listaNumeros = Array.from({ length: totalSalao }, (_, i) => i + 1);
  const totalAtivas = listaNumeros.filter((n) => configs[n]?.ativa !== false).length;
  const totalInativas = totalSalao - totalAtivas;
  const totalReservadas = listaNumeros.filter((n) => configs[n]?.statusEstrutural === "reservada").length;
  const totalComGarcomFixo = listaNumeros.filter((n) => configs[n]?.modoAtendimento === "garcom_fixo").length;

  const aplicarQuantidadeSalao = async (novaQtd: number) => {
    const valor = Math.max(1, Math.min(maxMesas, Math.floor(novaQtd)));
    setAplicandoQtd(true);
    try {
      if (onAlterarQuantidadeSalao) {
        await onAlterarQuantidadeSalao(valor);
      } else {
        // Fallback para uso legado sem callback: ajusta apenas o lote dentro do limite seguro
        const ativar = Array.from({ length: valor }, (_, i) => i + 1);
        const pausar = listaNumeros.filter((n) => n > valor);
        if (ativar.length > 0 && ativar.length <= 400) {
          await alternarStatusLoteMesas(restauranteId, ativar, true);
        }
        if (pausar.length > 0 && pausar.length <= 400) {
          await alternarStatusLoteMesas(restauranteId, pausar, false);
        }
      }
      // Garante que mesas 1..valor previamente pausadas voltem a ficar ativas (sem estourar batch)
      const pausadasNoIntervalo = Array.from({ length: valor }, (_, i) => i + 1).filter(
        (n) => configs[n]?.ativa === false && configs[n]?.statusEstrutural !== "inativa"
      );
      if (pausadasNoIntervalo.length > 0 && pausadasNoIntervalo.length <= 400) {
        await alternarStatusLoteMesas(restauranteId, pausadasNoIntervalo, true);
      }
      setQtdMesasInput(String(valor));
      notificarToast(
        `Salão configurado para ${valor} ${valor === 1 ? "mesa" : "mesas"}.`,
        "sucesso"
      );
    } catch {
      notificarToast("Não foi possível ajustar a quantidade de mesas agora.", "erro");
    } finally {
      setAplicandoQtd(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* PAINEL DE CONTROLE RÁPIDO & MÉTRICAS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-card border border-border flex flex-col justify-between">
          <span className="text-xs font-bold text-muted-foreground uppercase">Capacidade Licenciada</span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-2xl font-bold text-foreground tabular-nums">{maxMesas}</span>
            <span className="text-xs text-muted-foreground">mesas</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-card border border-border flex flex-col justify-between">
          <span className="text-xs font-bold text-emerald-700 uppercase">Mesas Ativas</span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-2xl font-bold text-emerald-700 tabular-nums">{totalAtivas}</span>
            <span className="text-xs text-muted-foreground">abertas</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-card border border-border flex flex-col justify-between">
          <span className="text-xs font-bold text-purple-700 uppercase">Reservadas</span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-2xl font-bold text-purple-700 tabular-nums">{totalReservadas}</span>
            <span className="text-xs text-muted-foreground">hoje</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-card border border-border flex flex-col justify-between">
          <span className="text-xs font-bold text-sky-700 uppercase">Praças com Titular</span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-2xl font-bold text-sky-700 tabular-nums">{totalComGarcomFixo}</span>
            <span className="text-xs text-muted-foreground">mesas</span>
          </div>
        </div>
      </div>

      {/* SELEÇÃO RÁPIDA + CAMPO NUMÉRICO DE QUANTIDADE DE MESAS (1 ATÉ O LIMITE DO PLANO) */}
      <div className="p-4 rounded-2xl bg-card border border-border space-y-3.5 shadow-xs">
        <div>
          <h3 className="text-sm font-black text-[#0f2942]">
            Quantas mesas você atende no salão?
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Escolha um atalho ou digite qualquer número de 1 até {maxMesas} mesas (limite do seu plano).
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {Array.from(
            new Set([6, 10, 15, Math.min(maxMesas, 20)].filter((n) => n > 0 && n <= maxMesas))
          )
            .sort((a, b) => a - b)
            .map((qtd) => {
              const ativo = totalSalao === qtd;
              return (
                <button
                  key={qtd}
                  type="button"
                  disabled={aplicandoQtd}
                  onClick={() => void aplicarQuantidadeSalao(qtd)}
                  className={`min-h-12 px-3 py-2.5 rounded-2xl border-2 text-sm font-black tabular-nums transition-all disabled:opacity-60 ${
                    ativo
                      ? "bg-[#1456a0] text-white border-[#1456a0] shadow-xs"
                      : "bg-white text-[#0f2942] border-slate-200 hover:border-[#1456a0]/45"
                  }`}
                >
                  {qtd} mesas
                </button>
              );
            })}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const valor = parseInt(qtdMesasInput, 10);
            if (!Number.isFinite(valor) || valor < 1 || valor > maxMesas) {
              notificarToast(`Digite um número entre 1 e ${maxMesas} mesas.`, "aviso");
              return;
            }
            await aplicarQuantidadeSalao(valor);
          }}
          className="flex items-center gap-2 pt-1"
        >
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={maxMesas}
            value={qtdMesasInput}
            onChange={(e) => setQtdMesasInput(e.target.value)}
            placeholder={`Digite de 1 a ${maxMesas} mesas (atual: ${totalSalao})`}
            className="min-h-11 rounded-xl text-base sm:text-sm tabular-nums"
          />
          <Button
            type="submit"
            disabled={aplicandoQtd || !qtdMesasInput.trim()}
            className="min-h-11 px-5 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs sm:text-sm shrink-0"
          >
            {aplicandoQtd ? "Aplicando..." : "Aplicar"}
          </Button>
        </form>
      </div>

      {/* AÇÕES EM MASSA */}
      <div className="p-4 rounded-2xl bg-card border border-border flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div>
          <h3 className="text-sm font-bold text-foreground">Gerenciamento Operacional em Massa</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Ajuste a disponibilidade do salão para chuva, eventos fechados ou trocas de turno.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={async () => {
              const ok = await confirmarAcao({
                titulo: `Ativar todas as ${maxMesas} mesas?`,
                descricao:
                  "Todas as mesas licenciadas ficarão disponíveis para atendimento no salão.",
                textoConfirmar: "Ativar todas",
              });
              if (!ok) return;
              try {
                await alternarStatusLoteMesas(restauranteId, listaNumeros, true);
                notificarToast("Todas as mesas foram ativadas.", "sucesso");
              } catch {
                notificarToast("Não foi possível ativar as mesas agora.", "erro");
              }
            }}
            className="min-h-11 sm:min-h-10 px-3.5 text-xs font-bold border-border hover:bg-muted rounded-xl"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 mr-1.5" />
            Ativar Todas ({totalSalao})
          </Button>
          {totalSalao > 6 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                const metade = Math.ceil(totalSalao / 2);
                const faixa = listaNumeros.filter((n) => n > metade);
                const ok = await confirmarAcao({
                  titulo: "Pausar piso superior / varanda?",
                  descricao: `As mesas ${faixa[0]} a ${faixa[faixa.length - 1]} (${faixa.length} mesas) serão pausadas temporariamente.`,
                  textoConfirmar: "Pausar mesas",
                  destrutivo: true,
                });
                if (!ok) return;
                try {
                  await alternarStatusLoteMesas(restauranteId, faixa, false);
                  notificarToast(`${faixa.length} mesas pausadas.`, "sucesso");
                } catch {
                  notificarToast("Não foi possível pausar as mesas agora.", "erro");
                }
              }}
              className="min-h-11 sm:min-h-10 px-3.5 text-xs font-bold border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl"
            >
              <XCircle className="w-3.5 h-3.5 text-amber-800 mr-1.5" />
              Pausar Piso Superior / Varanda
            </Button>
          )}
        </div>
      </div>

      {/* FILTRO DE VISUALIZAÇÃO DAS MESAS PAUSADAS */}
      {totalInativas > 0 && (
        <div className="flex items-center justify-between gap-2 px-1">
          <p className="text-xs font-semibold text-slate-500">
            Exibindo{" "}
            <strong className="text-[#0f2942]">
              {mostrarPausadas ? totalSalao : totalAtivas}
            </strong>{" "}
            de {totalSalao} mesas ({totalInativas}{" "}
            {totalInativas === 1 ? "pausada oculta" : "pausadas ocultas"}).
          </p>
          <button
            type="button"
            onClick={() => setMostrarPausadas((v) => !v)}
            className="min-h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#123b68]"
          >
            {mostrarPausadas ? "Ocultar pausadas" : `Mostrar pausadas (${totalInativas})`}
          </button>
        </div>
      )}

      {/* GRADE DE CONFIGURAÇÃO DE MESAS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
        {(mostrarPausadas
          ? listaNumeros
          : listaNumeros.filter((n) => configs[n]?.ativa !== false)
        ).map((num) => {
          const cfg = configs[num] || {
            numero: num,
            ativa: true,
            statusEstrutural: "livre",
            modoAtendimento: "livre",
          };
          const isAtiva = cfg.ativa !== false;
          const isReservada = cfg.statusEstrutural === "reservada";
          const isBloqueada = cfg.statusEstrutural === "bloqueada";

          return (
            <div
              key={num}
              className={`p-4 rounded-2xl border-2 transition-all flex flex-col justify-between relative overflow-hidden ${!isAtiva
                ? "bg-muted/40 border-dashed border-border opacity-70"
                : isReservada
                  ? "bg-purple-50/70 border-purple-300 shadow-xs"
                  : isBloqueada
                    ? "bg-red-50/70 border-red-300 shadow-xs"
                    : "bg-card border-border hover:border-neutral-300 shadow-xs"
                }`}
            >
              {/* Topo do Card da Mesa */}
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shadow-xs tabular-nums ${!isAtiva
                      ? "bg-muted text-muted-foreground border border-border"
                      : isReservada
                        ? "bg-purple-700 text-white"
                        : isBloqueada
                          ? "bg-destructive text-destructive-foreground"
                          : "bg-neutral-900 text-white"
                      }`}
                  >
                    {num}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-foreground tabular-nums">Mesa {num}</h4>
                    <span className="text-xs text-muted-foreground font-semibold">
                      {!isAtiva ? "Desativada" : isReservada ? "Reservada" : isBloqueada ? "Manutenção" : "Disponível"}
                    </span>
                  </div>
                </div>

                {/* Switch Ativa / Inativa (>= 44x44px) */}
                <button
                  type="button"
                  onClick={() => handleToggleAtiva(num, isAtiva, cfg.statusEstrutural)}
                  aria-label={isAtiva ? `Desativar Mesa ${num}` : `Ativar Mesa ${num}`}
                  title={isAtiva ? "Desativar mesa no salão" : "Ativar mesa no salão"}
                  className="size-11 -m-2 flex items-center justify-center text-muted-foreground hover:text-foreground transition-all cursor-pointer rounded-xl"
                >
                  {isAtiva ? (
                    <ToggleRight className="w-6 h-6 text-emerald-700" />
                  ) : (
                    <ToggleLeft className="w-6 h-6 text-neutral-500" />
                  )}
                </button>
              </div>

              {/* Informações de Reserva Ativa */}
              {isReservada && cfg.reserva && (
                <div className="mt-3 p-2.5 rounded-xl bg-purple-100/70 border border-purple-300 text-xs text-purple-900 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold truncate">{cfg.reserva.nomeCliente}</span>
                    <button
                      type="button"
                      onClick={() => handleLiberarStatusEstrutural(num)}
                      className="min-h-11 px-2 text-xs font-bold text-red-700 hover:underline shrink-0 cursor-pointer"
                    >
                      Liberar
                    </button>
                  </div>
                  <div className="text-xs text-purple-950/80 flex items-center justify-between">
                    <span>Horário: <strong className="text-purple-950 tabular-nums">{cfg.reserva.horario}</strong></span>
                    <span className="tabular-nums">{cfg.reserva.quantidadePessoas || 2} pessoas</span>
                  </div>
                </div>
              )}

              {/* Seletor de Atendimento: Garçom da Mesa ou Livre */}
              <div className="mt-3 pt-3 border-t border-border space-y-1.5">
                <label htmlFor={`mesa-garcom-${num}`} className="text-xs uppercase font-bold text-muted-foreground flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-sky-700" />
                  <span>Garçom da Mesa (Praça)</span>
                </label>
                <select
                  id={`mesa-garcom-${num}`}
                  value={cfg.modoAtendimento === "garcom_fixo" ? cfg.garcomFixoId || "livre" : "livre"}
                  onChange={(e) => handleAtribuirGarcom(num, e.target.value)}
                  disabled={!isAtiva}
                  className="w-full min-h-11 sm:min-h-10 px-2.5 rounded-xl bg-background border border-border text-base sm:text-sm font-semibold text-foreground focus:outline-hidden focus:ring-2 focus:ring-ring disabled:opacity-50"
                >
                  <option value="livre">Garçom Livre (Qualquer um)</option>
                  {garcons.map((g) => (
                    <option key={g.uid} value={g.uid}>
                      {g.nome} (Titular)
                    </option>
                  ))}
                </select>
              </div>

              {/* Ações Estruturais da Mesa */}
              <div className="mt-3 pt-2.5 border-t border-border flex flex-wrap items-center justify-between gap-1.5">
                {isReservada ? (
                  <Badge variant="outline" className="text-xs text-purple-800 border-purple-300 bg-purple-50">
                    Mesa Reservada
                  </Badge>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={!isAtiva}
                    onClick={() => setMesaParaReservar(num)}
                    className="min-h-11 sm:min-h-10 px-3 text-xs font-bold text-purple-800 hover:text-purple-950 hover:bg-purple-50 rounded-xl flex items-center gap-1"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Reservar</span>
                  </Button>
                )}

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!isAtiva || isBloqueada || salvandoNum === num}
                  onClick={() => handleEmitirQr(num, cfg.qrConfigurado === true)}
                  className="min-h-11 sm:min-h-10 px-3 text-xs font-bold rounded-xl"
                  title={cfg.qrConfigurado ? "Rotacionar credencial e invalidar QR anterior" : "Emitir QR seguro desta mesa"}
                >
                  {cfg.qrConfigurado ? "Rotacionar QR" : "Gerar QR"}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={!isAtiva}
                  onClick={() => handleToggleBloqueio(num, isBloqueada)}
                  className={`min-h-11 sm:min-h-10 px-3 text-xs font-bold rounded-xl flex items-center gap-1 ${isBloqueada
                    ? "text-destructive hover:bg-red-50"
                    : "text-muted-foreground hover:text-foreground"
                    }`}
                  title={isBloqueada ? "Desbloquear mesa" : "Bloquear mesa temporariamente"}
                >
                  {isBloqueada ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  <span>{isBloqueada ? "Bloqueada" : "Bloquear"}</span>
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* QR novo é exibido uma única vez após reativação; não é persistido em texto claro. */}
      <Dialog open={qrReativacao !== null} onOpenChange={(open) => !open && setQrReativacao(null)}>
        <DialogContent className="max-w-sm max-h-[90dvh] overflow-y-auto p-6 bg-card border border-border rounded-3xl shadow-2xl">
          <DialogHeader className="pr-8">
            <DialogTitle className="text-base font-bold text-foreground">
              Novo QR da Mesa {qrReativacao?.mesa}
            </DialogTitle>
          </DialogHeader>
          {qrReativacao && (
            <div className="space-y-3 text-center">
              <p className="text-xs text-muted-foreground">
                QR rotacionado para a versão {qrReativacao.qrVersao}. Substitua o código físico antigo.
              </p>
              <div className="mx-auto w-fit rounded-xl bg-white p-3 border border-border">
                <QRCodeSVG value={qrReativacao.url} size={224} level="H" />
              </div>
              <p className="break-all rounded-lg bg-muted p-2 text-xs font-mono text-muted-foreground">
                {qrReativacao.url}
              </p>
              <Button
                type="button"
                className="w-full h-11"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(qrReativacao.url);
                    notificarToast("Link do novo QR copiado.", "sucesso");
                  } catch {
                    notificarToast("Não foi possível copiar automaticamente. Copie o link exibido.", "aviso");
                  }
                }}
              >
                Copiar link do novo QR
              </Button>
              <p className="text-xs text-amber-800 font-medium">
                A credencial só é exibida nesta confirmação. Feche o diálogo depois de salvar ou imprimir o novo QR.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL DE RESERVA DE MESA */}
      <Dialog open={mesaParaReservar !== null} onOpenChange={(open) => !open && setMesaParaReservar(null)}>
        <DialogContent className="max-w-sm w-[95vw] max-h-[90dvh] overflow-y-auto p-5 sm:p-6 bg-card border border-border rounded-3xl shadow-2xl">
          <DialogHeader className="pb-2 pr-10 border-b border-border">
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2 tabular-nums">
              <CalendarClock className="w-5 h-5 text-purple-700 shrink-0" />
              <span>Reservar Mesa {mesaParaReservar}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label htmlFor="reserva-nome-cliente" className="text-xs font-bold text-muted-foreground block mb-1">
                Nome do Cliente *
              </label>
              <Input
                id="reserva-nome-cliente"
                placeholder="Ex: Família Silva ou Marcus"
                value={nomeClienteReserva}
                onChange={(e) => setNomeClienteReserva(e.target.value)}
                className="min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl"
                autoFocus
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="reserva-horario" className="text-xs font-bold text-muted-foreground block mb-1">
                  Horário
                </label>
                <Input
                  id="reserva-horario"
                  inputMode="numeric"
                  placeholder="Ex: 20:30"
                  value={horarioReserva}
                  onChange={(e) => setHorarioReserva(e.target.value)}
                  className="min-h-11 sm:min-h-10 text-base sm:text-sm tabular-nums rounded-xl"
                />
              </div>
              <div>
                <label htmlFor="reserva-qtd-pessoas" className="text-xs font-bold text-muted-foreground block mb-1">
                  Qtd. Pessoas
                </label>
                <Input
                  id="reserva-qtd-pessoas"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="30"
                  value={qtdPessoasReserva}
                  onChange={(e) => setQtdPessoasReserva(e.target.value)}
                  className="min-h-11 sm:min-h-10 text-base sm:text-sm tabular-nums rounded-xl"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setMesaParaReservar(null)}
                className="min-h-11 sm:min-h-10 text-xs rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleConfirmarReserva}
                disabled={!nomeClienteReserva.trim()}
                className="min-h-11 sm:min-h-10 px-4 bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs rounded-xl"
              >
                Confirmar Reserva
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

