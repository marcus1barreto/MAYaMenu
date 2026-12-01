"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  onIdTokenChanged,
  type User,
} from "firebase/auth";
import { doc, getDoc, onSnapshot, updateDoc } from "firebase/firestore";
import type { Restaurante } from "@/types";
import { RESTAURANTE_DEMO } from "@/lib/mock-data";
import { sincronizarCookieSessao } from "@/lib/superadmin-auth";

type RoleUsuario = "owner" | "admin" | "garcom" | "cozinha" | "superadmin" | null;

function extrairRoleDasClaims(claims: Record<string, unknown>): RoleUsuario {
  const roleBruta = claims.role;
  if (
    roleBruta === "owner" ||
    roleBruta === "admin" ||
    roleBruta === "garcom" ||
    roleBruta === "cozinha" ||
    roleBruta === "superadmin"
  ) {
    return roleBruta;
  }
  return claims.superadmin === true ? "superadmin" : null;
}

type AtualizacaoRestaurante = Omit<Partial<Restaurante>, "configuracoes"> & {
  configuracoes?: Partial<Restaurante["configuracoes"]>;
};

interface AuthContextType {
  user: User | null;
  restaurante: Restaurante | null;
  role: RoleUsuario;
  carregando: boolean;
  login: (email: string, pass: string) => Promise<void>;
  cadastrar: (
    email: string,
    pass: string,
    nomeRestaurante: string,
    slug: string,
    codigoLicenca: string,
    modoOperacao?: "com_garcom" | "hibrido" | "balcao",
    consentimento?: {
      termsAcceptedAt: string;
      termsVersion: string;
    }
  ) => Promise<void>;
  logout: () => Promise<void>;
  atualizarRestaurante: (dados: AtualizacaoRestaurante) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [restaurante, setRestaurante] = useState<Restaurante | null>(null);
  const [role, setRole] = useState<RoleUsuario>(null);
  const [carregando, setCarregando] = useState(true);

  // Monitora estado do Auth e escuta o documento do restaurante em tempo real
  useEffect(() => {
    let montado = true;
    let requisicaoSeq = 0;
    let unsubRestaurante: (() => void) | null = null;

    const desconectarRestaurante = () => {
      if (unsubRestaurante) {
        unsubRestaurante();
        unsubRestaurante = null;
      }
    };

    // Sincroniza apenas contas autenticadas não-anônimas com o cookie HttpOnly '__session' via /api/auth/session
    const unsubIdToken = onIdTokenChanged(auth, async (currentUser) => {
      if (!montado) return;
      if (currentUser && !currentUser.isAnonymous) {
        const tokenResult = await currentUser.getIdTokenResult();
        if (!montado) return;
        setRole(extrairRoleDasClaims(tokenResult.claims));
        void sincronizarCookieSessao(tokenResult.token);
      } else {
        void sincronizarCookieSessao(null);
      }
    });

    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      const seqAtual = ++requisicaoSeq;
      if (!montado) return;
      setUser(currentUser);
      desconectarRestaurante();

      if (currentUser && !currentUser.isAnonymous) {
        try {
          // Inspeciona claims do token (role e restauranteId para colaboradores da equipe)
          let targetRestId = currentUser.uid;
          try {
            const tokenResult = await currentUser.getIdTokenResult();
            if (!montado || seqAtual !== requisicaoSeq) return;
            setRole(extrairRoleDasClaims(tokenResult.claims));
            if (tokenResult.claims.restauranteId) {
              targetRestId = tokenResult.claims.restauranteId as string;
            }
          } catch (e) {
            if (!montado || seqAtual !== requisicaoSeq) return;
            console.warn("Não foi possível inspecionar claims do token:", e);
          }

          if (!montado || seqAtual !== requisicaoSeq) return;
          const restRef = doc(db, "restaurantes", targetRestId);

          unsubRestaurante = onSnapshot(
            restRef,
            (snap) => {
              if (!montado || seqAtual !== requisicaoSeq) return;
              if (snap.exists()) {
                setRestaurante({ id: snap.id, ...snap.data() } as Restaurante);
                setCarregando(false);
              } else {
                // A Rules permite get do tenant vinculado, não listagem da coleção privada.
                // Não tentar query por ownerId: falharia para owner/staff e incentivaria
                // ampliar indevidamente a leitura da raiz privada.
                const restLocalSalvo = localStorage.getItem(`mayamenu_rest_${currentUser.uid}`);
                setRestaurante(restLocalSalvo ? JSON.parse(restLocalSalvo) : null);
                setCarregando(false);
              }
            },
            (err) => {
              if (!montado || seqAtual !== requisicaoSeq) return;
              console.warn("Falha no listener do restaurante (usando cache local):", err);
              const restLocalSalvo = localStorage.getItem(`mayamenu_rest_${currentUser.uid}`);
              setRestaurante(restLocalSalvo ? JSON.parse(restLocalSalvo) : null);
              setCarregando(false);
            }
          );
        } catch {
          if (!montado || seqAtual !== requisicaoSeq) return;
          const restLocalSalvo = localStorage.getItem(`mayamenu_rest_${currentUser.uid}`);
          setRestaurante(restLocalSalvo ? JSON.parse(restLocalSalvo) : null);
          setCarregando(false);
        }
      } else {
        // Verifica se há sessão simulada puramente demo (estritamente fora de produção)
        const sessaoSimulada =
          process.env.NODE_ENV !== "production"
            ? localStorage.getItem("mayamenu_mock_auth")
            : null;
        if (sessaoSimulada) {
          setUser({
            uid: "owner-demo-uid",
            email: "admin@mayamenu.com",
            isAnonymous: false,
          } as unknown as User);
          setRestaurante(RESTAURANTE_DEMO);
        } else {
          setRestaurante(null);
        }
        setCarregando(false);
      }
    });

    return () => {
      montado = false;
      requisicaoSeq += 1;
      unsubIdToken();
      unsubAuth();
      desconectarRestaurante();
    };
  }, []);

  const login = async (email: string, pass: string) => {
    setCarregando(true);
    try {
      // Credencial explícita apenas para teste demonstrativo em desenvolvimento
      if (
        process.env.NODE_ENV !== "production" &&
        ((email.trim().toLowerCase() === "admin@mayamenu.com" && pass === "123456") ||
          (email.trim().toLowerCase() === "demo@mayamenu.com" && pass === "123456"))
      ) {
        localStorage.setItem("mayamenu_mock_auth", "true");
        setUser({
          uid: "owner-demo-uid",
          email: email.trim().toLowerCase(),
          isAnonymous: false,
        } as unknown as User);
        setRestaurante(RESTAURANTE_DEMO);
        return;
      }

      // Limpa qualquer flag mock remanescente antes de autenticar conta real
      localStorage.removeItem("mayamenu_mock_auth");
      const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
      const uid = cred.user.uid;

      // Resolve o tenant pelo claim emitido pelo backend (owner ou colaborador).
      // A leitura é um get pontual autorizado pelas Rules, nunca uma listagem da raiz privada.
      try {
        const tokenResult = await cred.user.getIdTokenResult();
        if (!cred.user.isAnonymous) {
          await sincronizarCookieSessao(tokenResult.token);
        }
        setRole(extrairRoleDasClaims(tokenResult.claims));
        const restauranteId = typeof tokenResult.claims.restauranteId === "string"
          ? tokenResult.claims.restauranteId
          : uid;
        const snap = await getDoc(doc(db, "restaurantes", restauranteId));
        if (snap.exists()) {
          setRestaurante({ id: snap.id, ...snap.data() } as Restaurante);
        } else {
          const cacheUid = localStorage.getItem(`mayamenu_rest_${uid}`);
          setRestaurante(cacheUid ? JSON.parse(cacheUid) : null);
        }
      } catch (err) {
        console.warn("Consulta do restaurante falhou, checando cache local:", err);
        const cacheUid = localStorage.getItem(`mayamenu_rest_${uid}`);
        setRestaurante(cacheUid ? JSON.parse(cacheUid) : null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao efetuar login";
      throw new Error(msg);
    } finally {
      setCarregando(false);
    }
  };

  const cadastrar = async (
    email: string,
    pass: string,
    nomeRestaurante: string,
    slug: string,
    codigoLicenca: string,
    modoOperacao?: "com_garcom" | "hibrido" | "balcao",
    consentimento?: {
      termsAcceptedAt: string;
      termsVersion: string;
    }
  ) => {
    setCarregando(true);
    try {
      // 1. Validação inicial da concessão (dispensada na avaliação gratuita de 30 dias)
      const { validarLicencaParaAtivacao, ativarLicencaEInstanciaAtomica } = await import(
        "@/lib/licenca-service"
      );
      if (!["TRIAL_30D", "FREE_AUTO"].includes(codigoLicenca.trim().toUpperCase())) {
        const validacao = await validarLicencaParaAtivacao(codigoLicenca);
        if (!validacao.valida) {
          throw new Error(validacao.motivo || "Código de concessão inválido ou já utilizado.");
        }
      }

      // Validação de unicidade do slug antes de criar qualquer conta
      const { verificarSlugDisponivel } = await import("@/lib/restaurante-service");
      const slugLimpo = slug.trim().toLowerCase();
      const slugDisponivel = await verificarSlugDisponivel(slugLimpo);
      if (!slugDisponivel) {
        throw new Error(`O endereço '/r/${slugLimpo}' já está em uso por outro restaurante. Por favor, escolha outro slug.`);
      }

      // Limpa mock anterior para nunca misturar com o Demo
      localStorage.removeItem("mayamenu_mock_auth");

      // 2. Cria usuário no Firebase Auth com recuperação de falha parcial
      let uid: string;
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass);
        uid = cred.user.uid;
      } catch (authErr: unknown) {
        const isEmailInUse =
          authErr instanceof Error &&
          (authErr.message.includes("auth/email-already-in-use") ||
            (authErr as { code?: string }).code === "auth/email-already-in-use");

        if (isEmailInUse) {
          throw new Error(
            "Não foi possível concluir o cadastro com este e-mail. Caso já tenha acesso, utilize a aba Entrar ou 'Esqueci minha senha'."
          );
        } else {
          console.warn("Falha no Firebase Auth:", authErr);
          throw authErr;
        }
      }

      const nomeLimpo = nomeRestaurante.trim();

      // 3. Queima atômica da licença e criação do restaurante
      const novoRest = await ativarLicencaEInstanciaAtomica({
        codigo: codigoLicenca,
        ownerUid: uid,
        restauranteNome: nomeLimpo,
        slug: slugLimpo,
        modoOperacao: modoOperacao || "hibrido",
        termsAcceptedAt: consentimento?.termsAcceptedAt,
        termsVersion: consentimento?.termsVersion,
      });

      // Salva referência do restaurante criado para resiliência local
      localStorage.setItem(`mayamenu_rest_${uid}`, JSON.stringify(novoRest));

      // Garante estado limpo e vazio para novo onboarding (Guided Empty State)
      setRestaurante(novoRest);
      setRole("owner");
      // Aguarda brevemente a trigger setRestaurantOwnerClaims propagar a claim owner para o token
      if (auth.currentUser) {
        for (let tentativa = 0; tentativa < 5; tentativa += 1) {
          const tokenRes = await auth.currentUser.getIdTokenResult(true).catch(() => null);
          if (tokenRes?.claims?.role === "owner") break;
          await new Promise((r) => setTimeout(r, 800));
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro no cadastro";
      throw new Error(msg);
    } finally {
      setCarregando(false);
    }
  };

  const logout = async () => {
    await sincronizarCookieSessao(null);
    localStorage.removeItem("mayamenu_mock_auth");
    try {
      await firebaseSignOut(auth);
    } catch {
      // Ignora se não conectado
    }
    setUser(null);
    setRole(null);
    setRestaurante(null);
  };

  const atualizarRestaurante = async (dados: AtualizacaoRestaurante) => {
    if (!restaurante) throw new Error("Restaurante não carregado; alteração não enviada.");
    const restRef = doc(db, "restaurantes", restaurante.id);
    const patch: Record<string, unknown> = { ...dados };
    const configuracoes = dados.configuracoes;
    delete patch.configuracoes;
    if (configuracoes) {
      // Atualiza somente as chaves informadas. Evita substituir todo o mapa e apagar
      // configurações que não fazem parte do formulário atual.
      for (const [chave, valor] of Object.entries(configuracoes)) {
        patch[`configuracoes.${chave}`] = valor;
      }
    }
    try {
      await updateDoc(restRef, patch);
    } catch (err) {
      console.error("Falha ao atualizar dados do restaurante no servidor:", err);
      throw err;
    }
    setRestaurante((prev) => (prev ? {
      ...prev,
      ...dados,
      configuracoes: configuracoes
        ? { ...(prev.configuracoes || {}), ...configuracoes }
        : prev.configuracoes,
    } : null));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        restaurante,
        role,
        carregando,
        login,
        cadastrar,
        logout,
        atualizarRestaurante,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}

export function useSafeAuth() {
  return useContext(AuthContext);
}

