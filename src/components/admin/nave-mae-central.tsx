"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, getDocs, limit, query } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChefHat,
  Circle,
  HelpCircle,
  LayoutGrid,
  Loader2,
  Lock,
  LogOut,
  Maximize2,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  UtensilsCrossed,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { db, functions } from "@/lib/firebase";
import { getStatusPlanoComercial } from "@/lib/licenca-limites";
import { resolverTenantModulos } from "@/lib/taxonomia-canonica";
import {
  lerTokenQrSetorCache,
  montarUrlQrAcessoSetor,
  salvarTokenQrSetorCache,
} from "@/lib/qr-acesso-setor";
import { notificarToast } from "@/lib/feedback-ui";
import { traduzirErroUsuario } from "@/lib/formatadores";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EspecialistaAssistenteModal } from "@/components/suporte/especialista-assistente-modal";
import type { SetorQrAcesso, TenantModulos } from "@/types";

interface CardModuloConfig {
  id: string;
  titulo: string;
  subtitulo: string;
  href: string;
  icone: React.ReactNode;
  pilarFixo?: boolean;
  setorQr?: SetorQrAcesso;
  dicaQr?: string;
}

interface QrAmpliadoState {
  titulo: string;
  setor: SetorQrAcesso;
  url: string;
  dica: string;
}

interface AvisoSemEquipeState {
  setor: SetorQrAcesso;
  titulo: string;
  dica: string;
}

interface EstadoProntidao {
  carregado: boolean;
  temCardapio: boolean;
  temMesas: boolean;
  temEquipeCozinha: boolean;
  temEquipeGarcom: boolean;
  temVendas: boolean;
}

interface SessaoEquipeOnline {
  id: string;
  uid: string;
  setor: string;
  colaboradorNome: string;
  dispositivo: string;
  conectadoEm: string;
  ultimoSinalEm: string;
  ultimoSinalMs: number;
}

function calcularDiasRestantesTrial(trialFimEm?: string): number | null {
  if (!trialFimEm) return null;
  const fimMs = Date.parse(trialFimEm);
  if (!Number.isFinite(fimMs)) return null;
  const diffDias = Math.ceil((fimMs - Date.now()) / (24 * 60 * 60 * 1000));
  return Math.max(0, diffDias);
}

export function NaveMaeCentral() {
  const { user, restaurante, logout } = useAuth();

  const [tokensQr, setTokensQr] = useState<Partial<Record<SetorQrAcesso, string>>>({});
  const [gerandoQrSetor, setGerandoQrSetor] = useState<SetorQrAcesso | null>(null);
  const [qrAmpliado, setQrAmpliado] = useState<QrAmpliadoState | null>(null);
  const [avisoSemEquipe, setAvisoSemEquipe] = useState<AvisoSemEquipeState | null>(null);
  const [modalModulosAberto, setModalModulosAberto] = useState(false);
  const [salvandoModulo, setSalvandoModulo] = useState<string | null>(null);
  const [modalAjudaAberto, setModalAjudaAberto] = useState(false);
  const [modalOnlineAberto, setModalOnlineAberto] = useState(false);
  const [equipeOnline, setEquipeOnline] = useState<SessaoEquipeOnline[]>([]);
  const [carregandoOnline, setCarregandoOnline] = useState(false);
  const [desconectandoSessaoId, setDesconectandoSessaoId] = useState<string | null>(null);
  const [guiaOculto, setGuiaOculto] = useState(false);
  const [prontidao, setProntidao] = useState<EstadoProntidao>({
    carregado: false,
    temCardapio: false,
    temMesas: false,
    temEquipeCozinha: false,
    temEquipeGarcom: false,
    temVendas: false,
  });

  const statusPlano = getStatusPlanoComercial(restaurante);
  const planoComOperacao = statusPlano === "pro" || statusPlano === "trial";
  const diasRestantesTrial = useMemo(
    () => (statusPlano === "trial" ? calcularDiasRestantesTrial(restaurante?.trialFimEm) : null),
    [statusPlano, restaurante?.trialFimEm]
  );
  const modulos = useMemo(
    () => resolverTenantModulos(restaurante?.modulos),
    [restaurante?.modulos]
  );

  // Monitoramento em tempo real de pessoal logado nos terminais satélites
  const carregarEquipeOnline = async (silencioso = false) => {
    if (!user) return;
    if (!silencioso) setCarregandoOnline(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/admin/presenca", {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.sessoes)) {
        setEquipeOnline(data.sessoes);
      }
    } catch {
      // Silencioso em oscilação de rede
    } finally {
      if (!silencioso) setCarregandoOnline(false);
    }
  };

  useEffect(() => {
    if (!user || !restaurante?.id) return;
    void carregarEquipeOnline(true);
    const intervalo = window.setInterval(() => {
      void carregarEquipeOnline(true);
    }, 30_000);
    return () => window.clearInterval(intervalo);
  }, [user, restaurante?.id]);

  const handleDesconectarSessao = async (sessao: SessaoEquipeOnline) => {
    if (!user) return;
    setDesconectandoSessaoId(sessao.id);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(
        `/api/admin/presenca?sessaoId=${encodeURIComponent(sessao.id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${idToken}` },
        }
      );
      if (!res.ok) {
        throw new Error("Não foi possível desconectar este aparelho agora.");
      }
      setEquipeOnline((prev) => prev.filter((s) => s.id !== sessao.id));
      notificarToast(`${sessao.colaboradorNome} desconectado.`, "sucesso");
    } catch (err) {
      notificarToast(
        err instanceof Error ? err.message : "Erro ao desconectar sessão.",
        "erro"
      );
    } finally {
      setDesconectandoSessaoId(null);
    }
  };

  // Recupera preferência de ocultar o micro-guia inicial
  useEffect(() => {
    if (!restaurante?.id || typeof window === "undefined") return;
    const oculto = window.localStorage.getItem(`mayamenu_guia_central_oculto_${restaurante.id}`);
    setGuiaOculto(oculto === "1");
  }, [restaurante?.id]);

  // Leitura leve (limit 1) para prontidão do Minuto Zero: cardápio, mesas, equipe e vendas
  useEffect(() => {
    if (!restaurante?.id) return;
    let cancelado = false;

    const restId = restaurante.id;
    const modoBalcao = restaurante.configuracoes?.modoOperacao === "balcao";

    (async () => {
      try {
        const [cardapioSnap, mesasSnap, equipeSnap, vendasSnap] = await Promise.all([
          getDocs(query(collection(db, "restaurantes", restId, "cardapio"), limit(1))),
          getDocs(query(collection(db, "restaurantes", restId, "mesas"), limit(1))),
          getDocs(collection(db, "restaurantes", restId, "equipe")),
          getDocs(query(collection(db, "restaurantes", restId, "historico_comandas"), limit(1))).catch(
            () => null
          ),
        ]);

        if (cancelado) return;

        let temEquipeCozinha = false;
        let temEquipeGarcom = false;
        equipeSnap.forEach((docSnap) => {
          const d = docSnap.data() as {
            role?: string;
            ativo?: boolean;
            oculto?: boolean;
            vinculoQrSetor?: boolean;
          };
          if (d.ativo === false || d.oculto === true || d.vinculoQrSetor === true) return;
          if (d.role === "cozinha") temEquipeCozinha = true;
          if (d.role === "garcom") temEquipeGarcom = true;
        });

        setProntidao({
          carregado: true,
          temCardapio: !cardapioSnap.empty,
          temMesas: modoBalcao || !mesasSnap.empty,
          temEquipeCozinha,
          temEquipeGarcom,
          temVendas: Boolean(vendasSnap && !vendasSnap.empty),
        });
      } catch {
        if (!cancelado) {
          setProntidao((prev) => ({ ...prev, carregado: true }));
        }
      }
    })();

    return () => {
      cancelado = true;
    };
  }, [restaurante?.id, restaurante?.configuracoes?.modoOperacao]);

  // Carrega tokens de QR de setor já emitidos neste navegador (sem expor segredos no banco)
  useEffect(() => {
    if (!restaurante?.id) return;
    const setores: SetorQrAcesso[] = ["admin", "cozinha", "garcom"];
    const carregados: Partial<Record<SetorQrAcesso, string>> = {};
    for (const setor of setores) {
      const statusSetor = restaurante.acessosSetores?.[setor];
      if (!statusSetor?.ativo) continue;
      const tokenEmCache = lerTokenQrSetorCache(
        restaurante.id,
        setor,
        statusSetor.versao
      );
      if (tokenEmCache) {
        carregados[setor] = tokenEmCache;
      }
    }
    setTokensQr(carregados);
  }, [restaurante?.id, restaurante?.acessosSetores]);

  const executarGerarQrSetor = async (
    setor: SetorQrAcesso,
    titulo: string,
    dica: string,
    forcarRotacao = false
  ) => {
    if (!restaurante?.id) return;
    setGerandoQrSetor(setor);
    try {
      const jaAtivoNoBanco = Boolean(restaurante.acessosSetores?.[setor]?.ativo);
      const acao: "emitir" | "rotacionar" =
        forcarRotacao || jaAtivoNoBanco ? "rotacionar" : "emitir";

      const fn = httpsCallable<
        { restauranteId: string; setor: SetorQrAcesso; acao: "emitir" | "rotacionar" },
        { token?: string; versao?: number }
      >(functions, "gerenciarQrAcessoSetor");

      const res = await fn({
        restauranteId: restaurante.id,
        setor,
        acao,
      });

      const token = res.data?.token;
      if (!token) {
        throw new Error("O servidor não retornou o token do QR Code.");
      }
      const versao = typeof res.data?.versao === "number" ? res.data.versao : 1;
      salvarTokenQrSetorCache(restaurante.id, setor, token, versao);
      setTokensQr((prev) => ({ ...prev, [setor]: token }));

      const url = montarUrlQrAcessoSetor(
        typeof window !== "undefined" ? window.location.origin : "https://mayamenu.com.br",
        setor,
        restaurante.id,
        token
      );
      setQrAmpliado({ titulo, setor, url, dica });
      notificarToast(
        acao === "rotacionar"
          ? `Novo QR Code de ${titulo} gerado (o anterior foi substituído).`
          : `QR Code de ${titulo} pronto para leitura.`,
        "sucesso"
      );
    } catch (err) {
      notificarToast(
        traduzirErroUsuario(
          err,
          "Não foi possível gerar o QR Code deste módulo agora. Tente novamente."
        ),
        "erro"
      );
    } finally {
      setGerandoQrSetor(null);
    }
  };

  const handleSolicitarQrSetor = (
    setor: SetorQrAcesso,
    titulo: string,
    dica: string
  ) => {
    // Trava gentil: avisa antes de gerar QR de Cozinha/Garçom se ainda não houver colaborador cadastrado
    if (
      prontidao.carregado &&
      ((setor === "cozinha" && !prontidao.temEquipeCozinha) ||
        (setor === "garcom" && !prontidao.temEquipeGarcom))
    ) {
      setAvisoSemEquipe({ setor, titulo, dica });
      return;
    }
    void executarGerarQrSetor(setor, titulo, dica, false);
  };

  const handleAlternarModulo = async (chave: keyof TenantModulos, novoValor: boolean) => {
    if (!user) return;
    setSalvandoModulo(chave);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/admin/modulos", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          modulos: { [chave]: novoValor },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Não foi possível atualizar o módulo.");
      }
      notificarToast(
        novoValor ? "Módulo ativado na Central." : "Módulo ocultado da Central.",
        "sucesso"
      );
    } catch (err) {
      notificarToast(
        err instanceof Error ? err.message : "Erro ao atualizar módulo.",
        "erro"
      );
    } finally {
      setSalvandoModulo(null);
    }
  };

  const handleOcultarGuia = () => {
    setGuiaOculto(true);
    if (restaurante?.id && typeof window !== "undefined") {
      window.localStorage.setItem(`mayamenu_guia_central_oculto_${restaurante.id}`, "1");
    }
  };

  const origemAtual =
    typeof window !== "undefined" ? window.location.origin : "https://mayamenu.com.br";

  const cardsAtivos = useMemo<CardModuloConfig[]>(() => {
    const lista: CardModuloConfig[] = [];

    // Módulos operacionais ativos (quando plano permite + módulo ligado)
    if (planoComOperacao && modulos.pedidosMesaKds) {
      lista.push(
        {
          id: "operacoes",
          titulo: "Operações",
          subtitulo: "Salão, mesas e balcão",
          href: "/admin/operacao",
          icone: <LayoutGrid className="w-5 h-5" />,
          setorQr: "admin",
          dicaQr: "Para caixa ou balcão operacional (acesso confinado à operação).",
        },
        {
          id: "cozinha",
          titulo: "Cozinha",
          subtitulo: "Pedidos KDS em tempo real",
          href: restaurante?.id
            ? `/cozinha?r=${encodeURIComponent(restaurante.id)}`
            : "/cozinha",
          icone: <ChefHat className="w-5 h-5" />,
          setorQr: "cozinha",
          dicaQr: "Ao escanear, o colaborador seleciona seu nome e digita o PIN.",
        },
        {
          id: "garcom",
          titulo: "Garçom",
          subtitulo: "Pedidos e atendimento",
          href: restaurante?.id
            ? `/garcom?r=${encodeURIComponent(restaurante.id)}`
            : "/garcom",
          icone: <Users className="w-5 h-5" />,
          setorQr: "garcom",
          dicaQr: "Ao escanear, o garçom escolhe seu nome cadastrado e digita o PIN.",
        }
      );
    }

    // Pilar fixo 1: Cardápio (edição)
    lista.push({
      id: "cardapio",
      titulo: "Cardápio",
      subtitulo: "Editar pratos, fotos e preços",
      href: "/admin/gerencial?secao=cardapio",
      icone: <UtensilsCrossed className="w-5 h-5" />,
      pilarFixo: true,
    });

    // Módulo complementar: Espaço do Chef (quando ligado)
    if (modulos.laboratorioChef) {
      lista.push({
        id: "chef",
        titulo: "Espaço do Chef",
        subtitulo: "Receitas e fichas técnicas",
        href: restaurante?.id
          ? `/cozinha/receitas?r=${encodeURIComponent(restaurante.id)}`
          : "/cozinha/receitas",
        icone: <BookOpen className="w-5 h-5" />,
      });
    }

    // Módulo complementar: Inteligência (aparece automaticamente após a 1ª venda fechada)
    if (planoComOperacao && prontidao.temVendas) {
      lista.push({
        id: "inteligencia",
        titulo: "Inteligência",
        subtitulo: "Vendas e desempenho",
        href: "/admin/gerencial?secao=analytics",
        icone: <BarChart3 className="w-5 h-5" />,
      });
    }

    // Pilar fixo 2: Setup & Equipe
    lista.push({
      id: "setup",
      titulo: "Setup",
      subtitulo: "Mesas, equipe, PINs e Pix",
      href: "/admin/setup",
      icone: <SlidersHorizontal className="w-5 h-5" />,
      pilarFixo: true,
    });

    return lista;
  }, [
    planoComOperacao,
    modulos.pedidosMesaKds,
    modulos.laboratorioChef,
    prontidao.temVendas,
    restaurante?.id,
  ]);

  const rotuloPlano =
    statusPlano === "trial"
      ? diasRestantesTrial !== null
        ? `Avaliação Pro • ${diasRestantesTrial} ${diasRestantesTrial === 1 ? "dia restante" : "dias restantes"}`
        : "Avaliação Pro • 30 dias"
      : statusPlano === "pro"
        ? "Plano Pro ativo"
        : statusPlano === "essencial"
          ? "Plano Essencial"
          : "Acesso expirado";

  const temAlgumaEquipe = prontidao.temEquipeCozinha || prontidao.temEquipeGarcom;
  const exibirMicroGuia =
    prontidao.carregado && !guiaOculto && (!prontidao.temCardapio || !prontidao.temMesas);

  return (
    <div className="min-h-screen bg-[#f6f8fc] text-slate-900 flex flex-col">
      {/* CABEÇALHO SERENO DA NAVE-MÃE */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#1456a0] flex items-center justify-center shadow-sm shadow-blue-900/15 shrink-0">
              <svg
                viewBox="0 0 128 100"
                className="w-7 h-7 fill-white"
                aria-hidden="true"
              >
                <circle cx="64" cy="18" r="7" />
                <path d="M24 68c0-23 18-42 40-42s40 19 40 42H24Z" />
                <rect x="15" y="77" width="98" height="12" rx="6" />
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black tracking-tight text-[#0f2942] truncate leading-tight">
                {restaurante?.nome || "Central MAYaMenu"}
              </h1>
              <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
                Central Administrativa • {rotuloPlano}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setModalOnlineAberto(true);
                void carregarEquipeOnline(false);
              }}
              className="min-h-11 px-3 rounded-2xl border-slate-200 bg-white hover:bg-slate-50 text-[#123b68] font-bold text-xs sm:text-sm gap-1.5"
              title="Monitorar pessoal conectado nos setores"
            >
              <Radio
                className={`w-4 h-4 ${
                  equipeOnline.length > 0 ? "text-emerald-600 animate-pulse" : "text-slate-400"
                }`}
              />
              <span className="hidden sm:inline">Equipe</span>
              <span className="tabular-nums rounded-full bg-slate-100 px-1.5 py-0.5 text-xs font-black text-[#0f2942]">
                {equipeOnline.length}
              </span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => setModalModulosAberto(true)}
              className="min-h-11 px-3.5 rounded-2xl border-slate-200 bg-white hover:bg-slate-50 text-[#123b68] font-bold text-xs sm:text-sm gap-2"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#1456a0]" />
              <span>Módulos</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={() => logout()}
              aria-label="Sair da Central"
              title="Encerrar sessão"
              className="min-h-11 min-w-11 px-2.5 rounded-2xl text-slate-500 hover:text-[#1456a0] hover:bg-slate-100"
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* CONTEÚDO PRINCIPAL */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* MICRO-GUIA SERENO DO MINUTO ZERO (SOME SOZINHO QUANDO CONCLUIR) */}
        {exibirMicroGuia && (
          <section
            aria-label="Primeiros passos"
            className="rounded-3xl bg-white border border-[#1456a0]/20 p-4 sm:p-5 shadow-xs space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-black text-[#0f2942]">
                  Comece por aqui em 3 passos simples
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Este guia desaparece automaticamente assim que seu básico estiver pronto.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOcultarGuia}
                className="min-h-9 px-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1 shrink-0"
                title="Ocultar guia inicial"
              >
                <span className="hidden sm:inline">Ocultar</span>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Link
                href="/admin/gerencial?secao=cardapio"
                className={`min-h-14 rounded-2xl border p-3.5 flex items-center justify-between gap-2.5 transition-colors ${
                  prontidao.temCardapio
                    ? "bg-blue-50/50 border-[#1456a0]/25 text-[#123b68]"
                    : "bg-[#1456a0]/5 border-[#1456a0]/35 hover:bg-[#1456a0]/10 text-[#0f2942]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {prontidao.temCardapio ? (
                    <CheckCircle2 className="w-5 h-5 text-[#1456a0] shrink-0" />
                  ) : (
                    <Circle className="w-5 h-5 text-[#1456a0] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold leading-tight">1. Monte o cardápio</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {prontidao.temCardapio ? "Pratos cadastrados" : "Foto/PDF com IA ou manual"}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#1456a0] shrink-0" />
              </Link>

              <Link
                href="/admin/setup"
                className={`min-h-14 rounded-2xl border p-3.5 flex items-center justify-between gap-2.5 transition-colors ${
                  prontidao.temMesas
                    ? "bg-blue-50/50 border-[#1456a0]/25 text-[#123b68]"
                    : "bg-slate-50/70 border-slate-200 hover:border-[#1456a0]/40 text-[#0f2942]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {prontidao.temMesas ? (
                    <CheckCircle2 className="w-5 h-5 text-[#1456a0] shrink-0" />
                  ) : (
                    <Circle className="w-5 h-5 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold leading-tight">2. Defina suas mesas</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {prontidao.temMesas ? "Salão pronto" : "Mesas ou modo balcão"}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </Link>

              <Link
                href="/admin/setup?secao=equipe"
                className={`min-h-14 rounded-2xl border p-3.5 flex items-center justify-between gap-2.5 transition-colors ${
                  temAlgumaEquipe
                    ? "bg-blue-50/50 border-[#1456a0]/25 text-[#123b68]"
                    : "bg-slate-50/70 border-slate-200 hover:border-[#1456a0]/40 text-[#0f2942]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {temAlgumaEquipe ? (
                    <CheckCircle2 className="w-5 h-5 text-[#1456a0] shrink-0" />
                  ) : (
                    <Circle className="w-5 h-5 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold leading-tight">3. Cadastre a equipe</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {temAlgumaEquipe ? "Equipe pronta" : "Opcional • PINs e crachás"}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </Link>
            </div>
          </section>
        )}

        {/* GRADE DE MÓDULOS ATIVOS (2x2 NO MOBILE, 3 COLUNAS NO DESKTOP) */}
        <section aria-label="Módulos ativos">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-sm sm:text-base font-bold text-[#0f2942]">
                Escolha o módulo para trabalhar
              </p>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Toque no card para abrir ou use o QR Code para conectar a equipe.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5">
            {cardsAtivos.map((card) => {
              const tokenQr = card.setorQr ? tokensQr[card.setorQr] : undefined;
              const urlQr =
                card.setorQr && tokenQr && restaurante?.id
                  ? montarUrlQrAcessoSetor(origemAtual, card.setorQr, restaurante.id, tokenQr)
                  : null;
              const gerandoEste = card.setorQr !== undefined && gerandoQrSetor === card.setorQr;

              return (
                <div
                  key={card.id}
                  className="group rounded-3xl bg-white border border-slate-200/90 hover:border-[#1456a0]/45 shadow-xs hover:shadow-md transition-all flex flex-col justify-between overflow-hidden"
                >
                  {/* ZONA SUPERIOR: TOQUE DIRETO (LINK / PRESS) */}
                  <Link
                    href={card.href}
                    className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1456a0] rounded-t-3xl"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-11 h-11 rounded-2xl bg-[#1456a0]/10 text-[#1456a0] group-hover:bg-[#1456a0] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        {card.icone}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1456a0] pt-1">
                        <span className="hidden sm:inline">Abrir</span>
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>

                    <div>
                      <h2 className="text-base sm:text-lg font-black text-[#0f2942] leading-snug">
                        {card.titulo}
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500 leading-snug mt-1">
                        {card.subtitulo}
                      </p>
                    </div>
                  </Link>

                  {/* ZONA INFERIOR: QR CODE DO SETOR (PARA MÓDULOS OPERACIONAIS) OU RODAPÉ DO PILAR */}
                  {card.setorQr ? (
                    <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4">
                      {urlQr ? (
                        <button
                          type="button"
                          onClick={() =>
                            setQrAmpliado({
                              titulo: card.titulo,
                              setor: card.setorQr!,
                              url: urlQr,
                              dica: card.dicaQr || "",
                            })
                          }
                          className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50/50 hover:border-[#1456a0]/40 p-2.5 flex flex-col items-center justify-center gap-1.5 transition-colors"
                          title={`Ampliar QR Code de ${card.titulo}`}
                        >
                          <div className="p-2 rounded-xl bg-white border border-slate-100 shadow-2xs">
                            <QRCodeSVG
                              value={urlQr}
                              size={88}
                              level="M"
                              fgColor="#0f2942"
                              bgColor="#ffffff"
                            />
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1456a0]">
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span>Ampliar QR</span>
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={gerandoEste}
                          onClick={() =>
                            handleSolicitarQrSetor(
                              card.setorQr!,
                              card.titulo,
                              card.dicaQr || ""
                            )
                          }
                          className="w-full min-h-12 rounded-2xl border border-dashed border-[#1456a0]/35 bg-[#1456a0]/5 hover:bg-[#1456a0]/10 text-[#123b68] px-3 py-2.5 flex items-center justify-center gap-2 text-xs font-bold transition-colors disabled:opacity-60"
                        >
                          {gerandoEste ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin text-[#1456a0]" />
                              <span>Gerando QR...</span>
                            </>
                          ) : (
                            <>
                              <QrCode className="w-4 h-4 text-[#1456a0] shrink-0" />
                              <span>Gerar QR do setor</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="px-4 pb-4 sm:px-5 sm:pb-5 pt-1">
                      <Link
                        href={card.href}
                        className="w-full min-h-11 rounded-2xl bg-[#1456a0]/8 hover:bg-[#1456a0] text-[#123b68] hover:text-white px-3.5 py-2 flex items-center justify-between text-xs sm:text-sm font-bold transition-colors"
                      >
                        <span>{card.pilarFixo ? "Acessar pilar" : "Abrir módulo"}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* RODAPÉ LIMPO */}
      <footer className="mt-auto border-t border-slate-200/80 bg-white/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1456a0] shrink-0" />
            <span className="font-semibold text-slate-700">
              Sessão principal ativa
            </span>
            {restaurante?.identidadeEstabelecimento && (
              <span className="font-mono text-slate-500">
                • {restaurante.identidadeEstabelecimento}
              </span>
            )}
            {statusPlano === "trial" && (
              <span className="text-slate-500">• Sem cobrança automática</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalAjudaAberto(true)}
              className="min-h-10 px-3.5 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-[#123b68] font-bold text-xs gap-1.5"
            >
              <HelpCircle className="w-4 h-4 text-[#1456a0]" />
              <span>Ajuda com IA</span>
            </Button>
          </div>
        </div>
      </footer>

      {/* MODAL: TRAVA GENTIL — CADASTRE EQUIPE ANTES DO QR DE COZINHA / GARÇOM */}
      <Dialog
        open={Boolean(avisoSemEquipe)}
        onOpenChange={(o) => !o && setAvisoSemEquipe(null)}
      >
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader className="space-y-1.5">
            <DialogTitle className="text-lg font-black text-[#0f2942]">
              Cadastre a equipe de {avisoSemEquipe?.titulo} primeiro
            </DialogTitle>
            <DialogDescription className="text-sm text-slate-600 leading-relaxed">
              Quando alguém escanear o QR de <strong>{avisoSemEquipe?.titulo}</strong>, o sistema pedirá para selecionar o nome cadastrado e digitar o PIN pessoal. Ainda não há nenhum colaborador ativo nesse setor.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2.5 pt-2">
            <Link
              href="/admin/setup?secao=equipe"
              onClick={() => setAvisoSemEquipe(null)}
              className="w-full min-h-12 rounded-2xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <span>Cadastrar equipe agora</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const alvo = avisoSemEquipe;
                setAvisoSemEquipe(null);
                if (alvo) {
                  void executarGerarQrSetor(alvo.setor, alvo.titulo, alvo.dica, false);
                }
              }}
              className="w-full min-h-11 rounded-2xl text-xs font-bold text-slate-600"
            >
              Gerar QR mesmo assim
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL: QR CODE AMPLIADO EM ALTO CONTRASTE */}
      <Dialog open={Boolean(qrAmpliado)} onOpenChange={(o) => !o && setQrAmpliado(null)}>
        <DialogContent className="max-w-sm rounded-3xl p-6 text-center">
          <DialogHeader className="text-center space-y-1">
            <DialogTitle className="text-lg font-black text-[#0f2942] text-center">
              QR Code — {qrAmpliado?.titulo}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-slate-600 text-center">
              {qrAmpliado?.dica}
            </DialogDescription>
          </DialogHeader>

          {qrAmpliado && (
            <div className="flex flex-col items-center gap-4 pt-2">
              <div className="p-4 rounded-3xl bg-white border-2 border-slate-200 shadow-xs">
                <QRCodeSVG
                  value={qrAmpliado.url}
                  size={230}
                  level="M"
                  fgColor="#0f2942"
                  bgColor="#ffffff"
                />
              </div>

              <div className="flex items-center justify-center gap-2 w-full">
                <Button
                  type="button"
                  variant="outline"
                  disabled={gerandoQrSetor === qrAmpliado.setor}
                  onClick={() =>
                    void executarGerarQrSetor(
                      qrAmpliado.setor,
                      qrAmpliado.titulo,
                      qrAmpliado.dica,
                      true
                    )
                  }
                  className="min-h-11 flex-1 rounded-2xl text-xs font-bold gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Renovar QR</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => setQrAmpliado(null)}
                  className="min-h-11 flex-1 rounded-2xl bg-[#1456a0] hover:bg-[#0f4582] text-white text-xs font-bold"
                >
                  Fechar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL: ATIVAR / INATIVAR MÓDULOS DA CENTRAL */}
      <Dialog open={modalModulosAberto} onOpenChange={setModalModulosAberto}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-black text-[#0f2942]">
              Módulos da Central
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-slate-600">
              Mostre apenas os módulos que você usa no dia a dia. Pilares fixos permanecem sempre ativos.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 pt-2">
            {/* Pilares fixos */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#0f2942]">Cardápio &amp; Setup</p>
                <p className="text-xs text-slate-500">Edição de pratos, mesas, equipe e Pix</p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-1 text-xs font-bold text-[#1456a0] shrink-0">
                <Lock className="w-3 h-3" />
                Pilar fixo
              </span>
            </div>

            {/* Módulo opcional: Operações, Cozinha e Garçom */}
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#0f2942]">
                  Operações, Cozinha &amp; Garçom
                </p>
                <p className="text-xs text-slate-500">
                  {planoComOperacao
                    ? "Salão ao vivo, KDS da cozinha e app do garçom"
                    : "Disponível na avaliação Pro ou Plano Pro"}
                </p>
              </div>
              <Button
                type="button"
                disabled={!planoComOperacao || salvandoModulo === "pedidosMesaKds"}
                onClick={() =>
                  handleAlternarModulo("pedidosMesaKds", !modulos.pedidosMesaKds)
                }
                variant={modulos.pedidosMesaKds && planoComOperacao ? "default" : "outline"}
                className={`min-h-10 px-4 rounded-xl text-xs font-bold shrink-0 ${
                  modulos.pedidosMesaKds && planoComOperacao
                    ? "bg-[#1456a0] hover:bg-[#0f4582] text-white"
                    : ""
                }`}
              >
                {salvandoModulo === "pedidosMesaKds" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : modulos.pedidosMesaKds && planoComOperacao ? (
                  "Ativo"
                ) : (
                  "Inativo"
                )}
              </Button>
            </div>

            {/* Módulo opcional: Espaço do Chef */}
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#0f2942]">Espaço do Chef</p>
                <p className="text-xs text-slate-500">
                  Livro de receitas e fichas técnicas de preparo
                </p>
              </div>
              <Button
                type="button"
                disabled={salvandoModulo === "laboratorioChef"}
                onClick={() =>
                  handleAlternarModulo("laboratorioChef", !modulos.laboratorioChef)
                }
                variant={modulos.laboratorioChef ? "default" : "outline"}
                className={`min-h-10 px-4 rounded-xl text-xs font-bold shrink-0 ${
                  modulos.laboratorioChef
                    ? "bg-[#1456a0] hover:bg-[#0f4582] text-white"
                    : ""
                }`}
              >
                {salvandoModulo === "laboratorioChef" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : modulos.laboratorioChef ? (
                  "Ativo"
                ) : (
                  "Inativo"
                )}
              </Button>
            </div>

            {/* Inteligência: automática após 1ª venda */}
            {planoComOperacao && !prontidao.temVendas && (
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#0f2942]">Inteligência</p>
                  <p className="text-xs text-slate-500">
                    Aparece na Central após a 1ª venda fechada
                  </p>
                </div>
                <Link
                  href="/admin/gerencial?secao=analytics"
                  onClick={() => setModalModulosAberto(false)}
                  className="min-h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-[#123b68] text-xs font-bold inline-flex items-center shrink-0"
                >
                  Abrir
                </Link>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL: MONITORAMENTO DE PESSOAL LOGADO */}
      <Dialog open={modalOnlineAberto} onOpenChange={setModalOnlineAberto}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg font-black text-[#0f2942] flex items-center gap-2">
              <Radio className="w-5 h-5 text-[#1456a0]" />
              <span>Pessoal conectado agora ({equipeOnline.length})</span>
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-slate-600">
              Acompanhe quem está logado nos terminais auxiliares (Cozinha, Garçom e Operação) e desconecte quando precisar.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 pt-2 max-h-[55vh] overflow-y-auto">
            {carregandoOnline && equipeOnline.length === 0 ? (
              <div className="py-8 flex flex-col items-center gap-2 text-slate-500">
                <Loader2 className="w-6 h-6 animate-spin text-[#1456a0]" />
                <span className="text-xs font-semibold">Consultando terminais ativos...</span>
              </div>
            ) : equipeOnline.length === 0 ? (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-1">
                <p className="text-sm font-bold text-[#0f2942]">
                  Nenhum terminal auxiliar conectado
                </p>
                <p className="text-xs text-slate-500">
                  Assim que um colaborador entrar via QR de Cozinha, Garçom ou Operações, ele aparecerá aqui.
                </p>
              </div>
            ) : (
              equipeOnline.map((sessao) => {
                const rotuloSetor =
                  sessao.setor === "cozinha"
                    ? "Cozinha"
                    : sessao.setor === "garcom"
                      ? "Garçom"
                      : "Operações";
                const horaAtividade = sessao.ultimoSinalEm
                  ? new Date(sessao.ultimoSinalEm).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "agora";

                return (
                  <div
                    key={sessao.id}
                    className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <p className="text-sm font-black text-[#0f2942] truncate">
                          {sessao.colaboradorNome}
                        </p>
                        <span className="rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-xs font-bold text-[#1456a0]">
                          {rotuloSetor}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {sessao.dispositivo} • ativo às {horaAtividade}
                      </p>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={desconectandoSessaoId === sessao.id}
                      onClick={() => void handleDesconectarSessao(sessao)}
                      className="min-h-10 px-3 rounded-xl border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold shrink-0"
                    >
                      {desconectandoSessaoId === sessao.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        "Desconectar"
                      )}
                    </Button>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={carregandoOnline}
              onClick={() => void carregarEquipeOnline(false)}
              className="min-h-11 rounded-2xl text-xs font-bold gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${carregandoOnline ? "animate-spin" : ""}`} />
              <span>Atualizar</span>
            </Button>
            <Button
              type="button"
              onClick={() => setModalOnlineAberto(false)}
              className="min-h-11 px-5 rounded-2xl bg-[#1456a0] hover:bg-[#0f4582] text-white text-xs font-bold"
            >
              Fechar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <EspecialistaAssistenteModal
        open={modalAjudaAberto}
        onOpenChange={setModalAjudaAberto}
        origem="nave_mae_central"
      />
    </div>
  );
}
