"use client";

import React, { useState, useEffect } from "react";
import {
  Lock,
  ChefHat,
  Receipt,
  QrCode,
  Loader2,
  AlertCircle,
  User,
  ArrowLeft,
  Check,
  Delete,
  UtensilsCrossed,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { auth, db, functions } from "@/lib/firebase";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { signInWithCustomToken } from "firebase/auth";
import { CrachaScannerModal, type CrachaPayload } from "./cracha-scanner-modal";
import {
  getColaboradorSessionKey,
  getPinUnlockedKey,
} from "@/lib/qr-acesso-setor";
import { usePresencaSetor } from "@/hooks/usePresencaSetor";
import { traduzirErroUsuario } from "@/lib/formatadores";

export interface ColaboradorItem {
  id: string;
  uid: string;
  nome: string;
  role: "cozinha" | "garcom";
  fotoUrl?: string | null;
}

interface PinLockGuardProps {
  role: "cozinha" | "garcom";
  restauranteId?: string;
  slug?: string;
  children: React.ReactNode;
}

function resolverRestauranteExplicito(restauranteId?: string, slug?: string): string | null {
  if (restauranteId) return restauranteId;
  if (slug) return slug;
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    return params.get("r") || params.get("restaurante") || null;
  }
  return null;
}

export function PinLockGuard({ role, restauranteId, slug, children }: PinLockGuardProps) {
  const [pinDigitado, setPinDigitado] = useState("");
  const [desbloqueado, setDesbloqueado] = useState(false);
  const [autenticando, setAutenticando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [scannerAberto, setScannerAberto] = useState(false);

  // Seleção de colaborador
  const [colaboradores, setColaboradores] = useState<ColaboradorItem[]>([]);
  const [carregandoColaboradores, setCarregandoColaboradores] = useState(true);
  const [colaboradorSelecionado, setColaboradorSelecionado] = useState<ColaboradorItem | null>(null);

  const targetRestId = resolverRestauranteExplicito(restauranteId, slug);

  // Recupera desbloqueio na sessão local SOMENTE se vinculado ao restaurante e validado pelas claims do Firebase Auth
  useEffect(() => {
    let ativo = true;
    async function validarSessaoSalva() {
      if (!targetRestId) {
        if (ativo) setDesbloqueado(false);
        return;
      }
      const salvo = sessionStorage.getItem(getPinUnlockedKey(role, targetRestId));
      if (salvo !== "true") {
        if (ativo) setDesbloqueado(false);
        return;
      }

      const currentUser = auth.currentUser;
      if (!currentUser || currentUser.isAnonymous) {
        sessionStorage.removeItem(getPinUnlockedKey(role, targetRestId));
        if (ativo) setDesbloqueado(false);
        return;
      }

      try {
        const tokenRes = await currentUser.getIdTokenResult();
        const claims = tokenRes?.claims || {};
        const claimRestId = claims.restauranteId as string | undefined;
        const claimRole = claims.role as string | undefined;
        const ehSuperadmin = claims.superadmin === true;
        const mesmoRestaurante = Boolean(
          claimRestId && (claimRestId === targetRestId || (slug && claimRestId === restauranteId))
        );
        const papelAutorizado = claimRole === role || claimRole === "owner";

        if (ativo && (ehSuperadmin || (papelAutorizado && mesmoRestaurante))) {
          setDesbloqueado(true);
        } else if (ativo) {
          sessionStorage.removeItem(`mayamenu_pin_unlocked_${role}_${targetRestId}`);
          setDesbloqueado(false);
        }
      } catch {
        if (ativo) setDesbloqueado(false);
      }
    }

    validarSessaoSalva();
    return () => {
      ativo = false;
    };
  }, [role, targetRestId, restauranteId, slug]);

  // Carrega lista pública de colaboradores do salão / cozinha
  useEffect(() => {
    let montado = true;
    if (!targetRestId) {
      setColaboradores([]);
      setCarregandoColaboradores(false);
      return;
    }

    async function buscarEquipe(restId: string) {
      try {
        // 1. Tenta obter via Cloud Function listarEquipePublica
        try {
          const listarFn = httpsCallable(functions, "listarEquipePublica");
          const res: any = await listarFn({ restauranteId: restId, role });
          if (res?.data?.membros && Array.isArray(res.data.membros) && res.data.membros.length > 0) {
            if (montado) {
              setColaboradores(res.data.membros);
              setCarregandoColaboradores(false);
              return;
            }
          }
        } catch {
          // Fallback para Firestore
        }

        // 2. Fallback: Consulta Firestore se as regras permitirem
        const equipeRef = collection(db, "restaurantes", restId, "equipe");
        const q = query(equipeRef, where("role", "==", role));
        const snap = await getDocs(q);

        const list: ColaboradorItem[] = [];
        snap.forEach((d) => {
          const m = d.data();
          if (
            m.ativo === false ||
            m.tipo === "qr_setor" ||
            m.ocultoListaPin === true ||
            d.id.startsWith("qr_setor_")
          ) {
            return;
          }
          list.push({
            id: d.id,
            uid: m.uid || d.id,
            nome: m.nome || "Colaborador",
            role: m.role || role,
            fotoUrl: m.fotoUrl || null,
          });
        });

        if (montado) {
          list.sort((a, b) => a.nome.localeCompare(b.nome));
          setColaboradores(list);
        }
      } catch (err) {
        console.warn("Aviso ao carregar equipe pública para seleção:", err);
      } finally {
        if (montado) {
          setCarregandoColaboradores(false);
        }
      }
    }

    buscarEquipe(targetRestId);
    return () => {
      montado = false;
    };
  }, [targetRestId, role]);

  // Autenticação segura via PIN numérico (suporta de 4 a 6 dígitos)
  const executarLoginPin = async (pinFinal: string) => {
    if (!targetRestId) {
      setErro("Estabelecimento não identificado. Use o link do restaurante ou escaneie seu crachá.");
      return;
    }

    if (!colaboradorSelecionado) {
      setErro("Selecione seu perfil de colaborador antes de digitar o PIN.");
      return;
    }

    if (!pinFinal || pinFinal.length < 4) {
      setErro("Digite pelo menos 4 números.");
      return;
    }

    setAutenticando(true);
    setErro(null);

    try {
      const loginPinFn = httpsCallable(functions, "loginComPin");
      const res = await loginPinFn({
        restauranteId: targetRestId,
        pin: pinFinal,
        role,
        colaboradorId: colaboradorSelecionado.id || colaboradorSelecionado.uid,
      });

      const data = res.data as { sucesso: boolean; token: string; restauranteId?: string; membro: any };
      if (data?.token && data.membro?.role === role) {
        await signInWithCustomToken(auth, data.token);
        const tenantAutenticado = data.restauranteId || targetRestId;
        sessionStorage.setItem(getPinUnlockedKey(role, tenantAutenticado), "true");
        sessionStorage.setItem(getColaboradorSessionKey(role, tenantAutenticado), JSON.stringify(data.membro));
        setDesbloqueado(true);
        return;
      }
      throw new Error("O PIN não corresponde a um colaborador deste terminal.");
    } catch (err: unknown) {
      console.warn("Autenticação de PIN via nuvem falhou:", err);
      const rawMsg = err instanceof Error ? err.message : "";
      const msg = rawMsg.includes("bloqueado temporariamente")
        ? rawMsg
        : rawMsg.includes("PIN incorreto")
        ? `PIN incorreto para ${colaboradorSelecionado.nome}.`
        : traduzirErroUsuario(err, "PIN inválido. Verifique os números e tente novamente.");
      setErro(msg);
      setTimeout(() => setPinDigitado(""), 900);
    } finally {
      setAutenticando(false);
    }
  };

  // Autenticação rápida via Crachá QR Code
  const handleCrachaLido = async (cracha: CrachaPayload) => {
    const restIdCracha = cracha.restauranteId || targetRestId;
    if (!restIdCracha) {
      setErro("Crachá sem identificador do restaurante.");
      return;
    }
    if (targetRestId && restIdCracha !== targetRestId) {
      try {
        const slugSnap = await getDoc(doc(db, "slugs", targetRestId));
        if (!slugSnap.exists() || slugSnap.data().ownerId !== restIdCracha) {
          setErro("Este crachá pertence a outro estabelecimento.");
          return;
        }
      } catch {
        setErro("Não foi possível validar o estabelecimento do crachá.");
        return;
      }
    }

    setAutenticando(true);
    setErro(null);

    try {
      const loginCrachaFn = httpsCallable(functions, "loginComCracha");
      const res = await loginCrachaFn({
        restauranteId: restIdCracha,
        crachaToken: cracha.crachaToken,
      });

      const data = res.data as { sucesso: boolean; token: string; restauranteId?: string; membro: any };
      if (!data?.token || data.membro?.role !== role || data.restauranteId !== restIdCracha) {
        throw new Error("Crachá não pertence a este perfil ou estabelecimento.");
      }
      await signInWithCustomToken(auth, data.token);
      sessionStorage.setItem(getPinUnlockedKey(role, data.restauranteId), "true");
      sessionStorage.setItem(getColaboradorSessionKey(role, data.restauranteId), JSON.stringify(data.membro));
      setDesbloqueado(true);
    } catch (err: any) {
      console.error("Falha ao autenticar com crachá:", err);
      setErro("Crachá não reconhecido ou expirado.");
    } finally {
      setAutenticando(false);
    }
  };

  const handleTecla = (digito: string) => {
    if (autenticando) return;
    // Permite digitar até 6 dígitos
    if (pinDigitado.length < 6) {
      const novo = pinDigitado + digito;
      setPinDigitado(novo);
      setErro(null);

      // Se completou 6 dígitos, submete automaticamente
      if (novo.length === 6) {
        executarLoginPin(novo);
      }
    }
  };

  const handleApagar = () => {
    if (autenticando) return;
    setPinDigitado((prev) => prev.slice(0, -1));
    setErro(null);
  };

  const colaboradorAtivoSessao = (() => {
    if (colaboradorSelecionado) {
      return { nome: colaboradorSelecionado.nome, id: colaboradorSelecionado.id };
    }
    if (typeof window === "undefined" || !targetRestId) return null;
    try {
      const raw = sessionStorage.getItem(getColaboradorSessionKey(role, targetRestId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { nome?: string; uid?: string; id?: string };
      return { nome: parsed.nome || null, id: parsed.id || parsed.uid || null };
    } catch {
      return null;
    }
  })();

  usePresencaSetor({
    habilitado: desbloqueado && Boolean(targetRestId),
    restauranteId: targetRestId,
    setor: role,
    colaboradorNome: colaboradorAtivoSessao?.nome,
    colaboradorId: colaboradorAtivoSessao?.id,
    onRevogada: () => {
      setDesbloqueado(false);
      setColaboradorSelecionado(null);
      setPinDigitado("");
    },
  });

  if (desbloqueado) {
    return <>{children}</>;
  }

  const ehCozinha = role === "cozinha";

  if (!targetRestId) {
    return (
      <div className="min-h-screen bg-neutral-50 flex flex-col items-center justify-center p-4 text-center">
        <div className="w-full max-w-sm p-6 bg-white border border-neutral-200 rounded-3xl shadow-xl space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-100 text-red-600 flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-black text-neutral-950">Estabelecimento não identificado</h2>
          <p className="text-xs text-neutral-600 leading-relaxed">
            Para sua segurança, acesse pelo link do painel do seu restaurante (<code className="font-mono">?r=ID</code>) ou escaneie seu Crachá QR Code.
          </p>
          <Button
            type="button"
            onClick={() => setScannerAberto(true)}
            className="w-full h-11 rounded-xl font-bold text-xs bg-[#1456a0] hover:bg-[#0f4582] text-white flex items-center justify-center gap-2"
          >
            <QrCode className="w-4 h-4" />
            <span>Escanear Crachá com Câmera</span>
          </Button>
          {erro && (
            <p className="text-xs font-semibold text-red-600">{erro}</p>
          )}
        </div>
        <CrachaScannerModal
          isOpen={scannerAberto}
          onClose={() => setScannerAberto(false)}
          onCrachaLido={handleCrachaLido}
        />
      </div>
    );
  }

  // Mostra a grade de seleção de colaboradores se nenhum tiver sido selecionado
  const exibirSelecaoColaboradores = !colaboradorSelecionado;

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col items-center justify-center p-4 select-none relative overflow-hidden selection:bg-[#1456a0] selection:text-white">
      <div className="relative w-full max-w-sm sm:max-w-md p-6 sm:p-8 bg-white border border-neutral-200/80 rounded-3xl shadow-xl flex flex-col items-center text-center overflow-hidden">

        {/* ─────────────────────────────────────────────────────────────
            TELA 1: SELEÇÃO DE COLABORADOR (QUEM ESTÁ ENTRANDO?)
           ───────────────────────────────────────────────────────────── */}
        {exibirSelecaoColaboradores ? (
          <div className="w-full flex flex-col items-center animate-in fade-in">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 shadow-md ${
                ehCozinha
                  ? "bg-amber-400 text-neutral-950 shadow-amber-400/20"
                  : "bg-primary text-primary-foreground shadow-primary/20"
              }`}
            >
              {ehCozinha ? <ChefHat className="w-7 h-7" /> : <UtensilsCrossed className="w-7 h-7" />}
            </div>

            <h2 className="text-xl font-black text-neutral-950 tracking-tight">
              {ehCozinha ? "KDS da Cozinha" : "Terminal do Garçom"}
            </h2>
            <p className="text-xs text-neutral-500 mt-1 mb-5">
              Selecione seu perfil para digitar seu <strong>PIN</strong>:
            </p>

            {/* Grid de Colaboradores para toque */}
            <div className="grid grid-cols-2 gap-3 w-full mb-5 max-h-60 overflow-y-auto p-1">
              {carregandoColaboradores ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-2xl border border-neutral-200 bg-neutral-50 animate-pulse flex flex-col items-center gap-2"
                  >
                    <div className="w-12 h-12 rounded-xl bg-neutral-200" />
                    <div className="h-3.5 w-20 rounded bg-neutral-200" />
                  </div>
                ))
              ) : (
                colaboradores.map((colab) => (
                  <button
                    key={colab.id}
                    type="button"
                    onClick={() => {
                      setColaboradorSelecionado(colab);
                      setPinDigitado("");
                      setErro(null);
                    }}
                    className="p-3 rounded-2xl border-2 border-neutral-200 hover:border-[#2874c7] hover:bg-blue-50/60 active:scale-95 transition-all flex flex-col items-center text-center gap-2 group shadow-2xs"
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-neutral-100 border border-neutral-200 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                      {colab.fotoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={colab.fotoUrl}
                          alt={colab.nome}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-6 h-6 text-neutral-400 group-hover:text-[#1456a0]" />
                      )}
                    </div>
                    <span className="text-xs font-black text-neutral-900 group-hover:text-[#1456a0] line-clamp-1">
                      {colab.nome}
                    </span>
                  </button>
                ))
              )}
            </div>

            {/* Opção Alternativa: Usar Crachá */}
            <div className="flex flex-col gap-2 w-full pt-2 border-t border-neutral-100">
              {!carregandoColaboradores && colaboradores.length === 0 && (
                <p className="text-xs text-neutral-500 py-2">
                  Nenhum colaborador com acesso de {ehCozinha ? "cozinha" : "garçom"} cadastrado neste restaurante.
                </p>
              )}
              <Button
                type="button"
                onClick={() => setScannerAberto(true)}
                className={`w-full h-10 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs ${
                  ehCozinha
                    ? "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200"
                    : "bg-blue-50 hover:bg-blue-100 text-[#1456a0] border border-blue-200"
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span>Escanear Crachá com Câmera</span>
              </Button>
            </div>
          </div>
        ) : (
          /* ─────────────────────────────────────────────────────────────
              TELA 2: TECLADO NUMÉRICO DE PIN (DE 4 A 6 DÍGITOS)
             ───────────────────────────────────────────────────────────── */
          <div className="w-full flex flex-col items-center animate-in fade-in">
            {/* Botão de Voltar para Seleção */}
            {colaboradores.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setColaboradorSelecionado(null);
                  setPinDigitado("");
                  setErro(null);
                }}
                className="self-start -mt-2 mb-2 min-h-11 px-2 -ml-2 text-xs font-bold text-neutral-600 hover:text-neutral-950 flex items-center gap-1.5 rounded-xl transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Trocar perfil</span>
              </button>
            )}

            {/* Cabeçalho com o colaborador selecionado ou ícone do papel */}
            {colaboradorSelecionado ? (
              <div className="flex flex-col items-center mb-3">
                <div className="w-16 h-16 rounded-2xl overflow-hidden bg-neutral-100 border-2 border-[#2874c7] shadow-md flex items-center justify-center mb-2">
                  {colaboradorSelecionado.fotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={colaboradorSelecionado.fotoUrl}
                      alt={colaboradorSelecionado.nome}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-8 h-8 text-neutral-400" />
                  )}
                </div>
                <h3 className="text-base font-black text-neutral-950">
                  Olá, {colaboradorSelecionado.nome}!
                </h3>
                <p className="text-xs text-neutral-500">
                  Digite seu <strong>PIN de 4 a 6 números</strong>:
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center mb-3">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-2 shadow-md ${
                    ehCozinha
                      ? "bg-amber-400 text-neutral-950 shadow-amber-400/20"
                      : "bg-primary text-primary-foreground shadow-primary/20"
                  }`}
                >
                  {ehCozinha ? <ChefHat className="w-7 h-7" /> : <Receipt className="w-7 h-7" />}
                </div>
                <h2 className="text-xl font-black text-neutral-950 tracking-tight">
                  {ehCozinha ? "KDS Cozinha" : "Terminal do Garçom"}
                </h2>
                <p className="text-xs text-neutral-500">
                  Digite o <strong>PIN numérico (4 a 6 dígitos)</strong>:
                </p>
              </div>
            )}

            {/* Indicador visual de até 6 dígitos */}
            <div className="flex items-center justify-center gap-2.5 my-4 min-h-[32px]">
              {autenticando ? (
                <div className="flex items-center gap-2 text-xs font-bold text-neutral-600 py-1">
                  <Loader2 className="w-4 h-4 animate-spin text-[#1456a0]" />
                  <span>Validando credencial...</span>
                </div>
              ) : (
                [0, 1, 2, 3, 4, 5].map((idx) => {
                  const preenchido = pinDigitado.length > idx;
                  return (
                    <div
                      key={idx}
                      className={`w-4 h-4 rounded-full transition-all duration-200 ${
                        erro
                          ? "bg-red-500 animate-bounce"
                          : preenchido
                          ? ehCozinha
                            ? "bg-amber-500 scale-110 shadow-sm shadow-amber-500/40"
                            : "bg-[#1456a0] scale-110 shadow-sm shadow-blue-900/35"
                          : "bg-neutral-200 border border-neutral-300"
                      }`}
                    />
                  );
                })
              )}
            </div>

            {/* Feedback de erro */}
            {erro && (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-700 mb-3 animate-in fade-in bg-red-50 px-3 py-1.5 rounded-xl border border-red-200">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 text-red-600" />
                <span>{erro}</span>
              </div>
            )}

            {/* Teclado Numérico Fat-Finger Harmonizado com Botão de Confirmar */}
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5 w-full max-w-[270px]">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                <button
                  key={num}
                  type="button"
                  disabled={autenticando}
                  onClick={() => handleTecla(num)}
                  className="h-12 sm:h-14 rounded-2xl bg-neutral-100 hover:bg-neutral-200 active:scale-95 text-neutral-900 font-black text-lg sm:text-xl transition-all shadow-2xs border border-neutral-200/80 disabled:opacity-50"
                >
                  {num}
                </button>
              ))}

              {/* Botão Apagar / Limpar */}
              <button
                type="button"
                disabled={autenticando}
                onClick={handleApagar}
                className="h-12 sm:h-14 rounded-2xl bg-neutral-50 hover:bg-neutral-100 active:scale-95 text-neutral-600 font-bold text-xs flex items-center justify-center gap-1 transition-all border border-neutral-200/60 disabled:opacity-50"
                title="Apagar último número"
              >
                <Delete className="w-4 h-4" />
                <span>Apagar</span>
              </button>

              {/* Tecla Zero */}
              <button
                type="button"
                disabled={autenticando}
                onClick={() => handleTecla("0")}
                className="h-12 sm:h-14 rounded-2xl bg-neutral-100 hover:bg-neutral-200 active:scale-95 text-neutral-900 font-black text-lg sm:text-xl transition-all shadow-2xs border border-neutral-200/80 disabled:opacity-50"
              >
                0
              </button>

              {/* Botão Entrar / Confirmar (Habilitado a partir de 4 números) */}
              <button
                type="button"
                disabled={autenticando || pinDigitado.length < 4}
                onClick={() => executarLoginPin(pinDigitado)}
                className={`h-12 sm:h-14 rounded-2xl font-bold text-xs uppercase flex items-center justify-center gap-1 transition-all shadow-2xs active:scale-95 ${
                  pinDigitado.length >= 4
                    ? "bg-emerald-700 hover:bg-emerald-800 text-white shadow-emerald-700/20 scale-102"
                    : "bg-neutral-100 text-neutral-600 border border-neutral-200 cursor-not-allowed"
                }`}
                title="Confirmar PIN"
              >
                <Check className="w-4 h-4" />
                <span>Entrar</span>
              </button>
            </div>

            {/* Atalho do Crachá no rodapé */}
            <div className="mt-4 pt-3 border-t border-neutral-100 w-full max-w-[270px] flex items-center justify-center">
              <button
                type="button"
                onClick={() => setScannerAberto(true)}
                className="min-h-11 px-3 rounded-xl text-xs text-neutral-700 hover:text-neutral-950 hover:bg-neutral-100 font-bold flex items-center gap-1.5 transition-colors"
              >
                <QrCode className="w-4 h-4 text-primary" />
                <span>Ou use a câmera para ler o crachá</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Leitor de Crachá QR Code */}
      <CrachaScannerModal
        isOpen={scannerAberto}
        onClose={() => setScannerAberto(false)}
        onCrachaLido={handleCrachaLido}
      />
    </div>
  );
}
