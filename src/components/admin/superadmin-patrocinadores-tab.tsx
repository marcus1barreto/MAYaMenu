"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
  Plus,
  Copy,
  Check,
  Search,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  Mail,
  User,
  Store,
  TrendingUp,
  Tag,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { PatrocinadorB2B } from "@/types/b2b";
import {
  cadastrarPatrocinadorSuperadmin,
  alternarStatusPatrocinador,
  reemitirChavePatrocinador,
  isChaveB2BValidaFormato,
  vincularRestauranteManualSuperadmin,
} from "@/lib/b2b-service";
import { db } from "@/lib/firebase";
import { collection, getDocs } from "firebase/firestore";

interface SuperadminPatrocinadoresTabProps {
  patrocinadores: PatrocinadorB2B[];
  ehSuperAdmin: boolean;
  onNotificarSucesso: (msg: string) => void;
  onNotificarErro: (msg: string) => void;
}

export function SuperadminPatrocinadoresTab({
  patrocinadores,
  ehSuperAdmin,
  onNotificarSucesso,
  onNotificarErro,
}: SuperadminPatrocinadoresTabProps) {
  const [filtro, setFiltro] = useState("");
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [modalNovoAberto, setModalNovoAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // Campos do formulário
  const [nomeFantasia, setNomeFantasia] = useState("");
  const [razaoSocial, setRazaoSocial] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [contatoNome, setContatoNome] = useState("");
  const [contatoEmail, setContatoEmail] = useState("");
  const [contatoTelefone, setContatoTelefone] = useState("");
  const [contatoCargo, setContatoCargo] = useState("");
  const [totalCotas, setTotalCotas] = useState("50");
  const [validadeMeses, setValidadeMeses] = useState("6");

  // Modal de sucesso pós-criação e reemissão de chave
  const [patrocinadorRecemCriado, setPatrocinadorRecemCriado] = useState<{
    nome: string;
    chaveAcessoB2B: string;
    codigoVoucherInicial: string;
  } | null>(null);
  const [reemitindoId, setReemitindoId] = useState<string | null>(null);
  const [chaveReemitidaModal, setChaveReemitidaModal] = useState<{
    nome: string;
    chaveAcessoB2B: string;
  } | null>(null);

  // Estados para Vinculação Manual de Restaurante Existente a Lote de Patrocínio
  const [modalVincularAberto, setModalVincularAberto] = useState(false);
  const [restaurantesDisponiveis, setRestaurantesDisponiveis] = useState<Array<{ id: string; nome: string; slug: string; plano?: string }>>([]);
  const [patrocinadorSelecionadoId, setPatrocinadorSelecionadoId] = useState<string>("");
  const [lotesPatrocinador, setLotesPatrocinador] = useState<any[]>([]);
  const [loteSelecionadoId, setLoteSelecionadoId] = useState<string>("");
  const [restauranteSelecionadoId, setRestauranteSelecionadoId] = useState<string>("");
  const [vinculandoManual, setVinculandoManual] = useState(false);

  const handleAbrirModalVincular = async () => {
    setModalVincularAberto(true);
    try {
      const snap = await getDocs(collection(db, "restaurantes"));
      const lista: Array<{ id: string; nome: string; slug: string; plano?: string }> = [];
      snap.forEach((d) => {
        const data = d.data() as any;
        lista.push({
          id: d.id,
          nome: data.nome || "Sem Nome",
          slug: data.slug || "",
          plano: data.plano || "free",
        });
      });
      lista.sort((a, b) => a.nome.localeCompare(b.nome));
      setRestaurantesDisponiveis(lista);
      if (lista.length > 0 && !restauranteSelecionadoId) {
        setRestauranteSelecionadoId(lista[0].id);
      }

      const patIdInicial = patrocinadorSelecionadoId || patrocinadores[0]?.id || "";
      if (patIdInicial) {
        setPatrocinadorSelecionadoId(patIdInicial);
        carregarLotesDoPatrocinador(patIdInicial);
      }
    } catch (err: any) {
      console.warn("Falha ao carregar restaurantes para vinculo:", err);
    }
  };

  const carregarLotesDoPatrocinador = async (patId: string) => {
    try {
      const colLotes = collection(db, "patrocinadores", patId, "lotes_licencas");
      const snapLotes = await getDocs(colLotes);
      const listaLotes: any[] = [];
      snapLotes.forEach((d) => {
        listaLotes.push({ id: d.id, ...d.data() });
      });
      setLotesPatrocinador(listaLotes);
      if (listaLotes.length > 0) {
        setLoteSelecionadoId(listaLotes[0].id);
      } else {
        setLoteSelecionadoId("");
      }
    } catch (err) {
      console.warn("Falha ao buscar lotes:", err);
    }
  };

  const handleTrocarPatrocinador = (patId: string) => {
    setPatrocinadorSelecionadoId(patId);
    carregarLotesDoPatrocinador(patId);
  };

  const handleConfirmarVinculoManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patrocinadorSelecionadoId || !loteSelecionadoId || !restauranteSelecionadoId) {
      onNotificarErro("Selecione o Patrocinador, o Lote e o Restaurante.");
      return;
    }

    const rest = restaurantesDisponiveis.find((r) => r.id === restauranteSelecionadoId);
    if (!rest) {
      onNotificarErro("Restaurante selecionado inválido.");
      return;
    }

    setVinculandoManual(true);
    try {
      const res = await vincularRestauranteManualSuperadmin({
        patrocinadorId: patrocinadorSelecionadoId,
        loteId: loteSelecionadoId,
        restauranteId: rest.id,
        nomeRestaurante: rest.nome,
        slugRestaurante: rest.slug,
      });

      if (!res.sucesso) {
        throw new Error(res.mensagem || "Falha ao vincular restaurante.");
      }

      onNotificarSucesso(`Restaurante "${rest.nome}" vinculado ao patrocínio com sucesso! +6 meses e itens injetados.`);
      setModalVincularAberto(false);
    } catch (err: any) {
      onNotificarErro(err?.message || "Erro durante o vínculo manual.");
    } finally {
      setVinculandoManual(false);
    }
  };

  const patrocinadoresFiltrados = patrocinadores.filter((p) => {
    const q = filtro.toLowerCase();
    return (
      p.nomeFantasia.toLowerCase().includes(q) ||
      p.razaoSocial?.toLowerCase().includes(q) ||
      p.cnpj?.toLowerCase().includes(q) ||
      p.chaveAcessoB2B?.toLowerCase().includes(q) ||
      p.contatoResponsavel?.nome?.toLowerCase().includes(q)
    );
  });

  const handleCopiar = (texto: string, id: string) => {
    navigator.clipboard.writeText(texto);
    setCopiadoId(id);
    setTimeout(() => setCopiadoId(null), 2500);
  };

  const handleCriarPatrocinador = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ehSuperAdmin) {
      onNotificarErro("Você precisa estar autenticado como Operador para cadastrar patrocinadores.");
      return;
    }

    if (!nomeFantasia.trim() || !cnpj.trim() || !contatoEmail.trim()) {
      onNotificarErro("Preencha Nome Fantasia, CNPJ e E-mail do responsável.");
      return;
    }

    setSalvando(true);
    try {
      const res = await cadastrarPatrocinadorSuperadmin({
        nomeFantasia: nomeFantasia.trim(),
        razaoSocial: razaoSocial.trim() || nomeFantasia.trim(),
        cnpj: cnpj.trim(),
        contatoNome: contatoNome.trim() || "Representante de Trade",
        contatoEmail: contatoEmail.trim(),
        contatoTelefone: contatoTelefone.trim() || "(00) 00000-0000",
        contatoCargo: contatoCargo.trim() || "Gestor de Contas B2B",
        totalCotasContratadas: parseInt(totalCotas, 10) || 50,
        validadeMeses: parseInt(validadeMeses, 10) || 6,
      });

      setPatrocinadorRecemCriado({
        nome: nomeFantasia,
        chaveAcessoB2B: res.chaveAcessoB2B,
        codigoVoucherInicial: res.codigoVoucherInicial,
      });

      // Limpa formulário
      setNomeFantasia("");
      setRazaoSocial("");
      setCnpj("");
      setContatoNome("");
      setContatoEmail("");
      setContatoTelefone("");
      setContatoCargo("");
      setTotalCotas("50");
      setValidadeMeses("6");
      setModalNovoAberto(false);

      onNotificarSucesso(`Patrocinador ${nomeFantasia} cadastrado com sucesso!`);
    } catch (err: any) {
      onNotificarErro(err?.message || "Falha ao cadastrar patrocinador.");
    } finally {
      setSalvando(false);
    }
  };

  const handleAlternarStatus = async (patrocinador: PatrocinadorB2B) => {
    if (!ehSuperAdmin) {
      onNotificarErro("Apenas Operadores autenticados podem alterar o status do patrocinador.");
      return;
    }

    try {
      const novoStatus = !patrocinador.ativo;
      await alternarStatusPatrocinador(patrocinador.id, novoStatus);
      onNotificarSucesso(
        `Patrocinador ${patrocinador.nomeFantasia} ${novoStatus ? "reativado" : "suspenso"}!`
      );
    } catch (err: any) {
      onNotificarErro(err?.message || "Falha ao alterar status.");
    }
  };

  const handleReemitirChave = async (patrocinador: PatrocinadorB2B) => {
    if (!ehSuperAdmin) {
      onNotificarErro("Apenas Operadores autenticados podem reemitir chaves B2B.");
      return;
    }

    setReemitindoId(patrocinador.id);
    try {
      const novaChave = await reemitirChavePatrocinador(patrocinador.id);
      setChaveReemitidaModal({
        nome: patrocinador.nomeFantasia,
        chaveAcessoB2B: novaChave,
      });
      onNotificarSucesso(
        `Nova chave B2B emitida para ${patrocinador.nomeFantasia}! Credenciais anteriores foram revogadas.`
      );
    } catch (err: any) {
      onNotificarErro(err?.message || "Falha ao reemitir chave B2B.");
    } finally {
      setReemitindoId(null);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* CABEÇALHO DA ABA B2B */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2 text-foreground">
            <Building2 className="w-5 h-5 text-[#1456a0] shrink-0" />
            <span>Patrocinadores Corporativos &amp; B2B ({patrocinadores.length})</span>
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Gerencie marcas da indústria, chaves de contrato B2B, cotas em lote de restaurantes e isolamento de sell-out.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full lg:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              placeholder="Buscar por marca, CNPJ ou chave..."
              className="bg-card border-border text-foreground pl-9 rounded-xl h-10 sm:h-9 text-sm shadow-xs focus-visible:ring-1 focus-visible:ring-[#2874c7]"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleAbrirModalVincular}
            className="h-10 sm:h-9 px-3 rounded-xl text-xs font-bold border-blue-200 text-[#1456a0] bg-blue-50/60 hover:bg-blue-100 flex items-center justify-center gap-1.5 shadow-xs"
          >
            <Store className="w-4 h-4 text-[#1456a0] shrink-0" />
            <span>Vincular Restaurante a Lote</span>
          </Button>

          <Button
            type="button"
            onClick={() => setModalNovoAberto(true)}
            className="h-10 sm:h-9 px-4 rounded-xl text-xs font-bold bg-[#1456a0] hover:bg-[#0f4582] text-white flex items-center justify-center gap-1.5 shadow-md shadow-blue-900/20"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Cadastrar Patrocinador</span>
          </Button>
        </div>
      </div>

      {/* CARDS DE RESUMO DE PRIVACIDADE E SEGURANÇA */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs space-y-1.5">
          <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            Isolamento entre Marcas
          </span>
          <p className="text-sm text-foreground font-semibold">
            Privacidade Estrita Entre Marcas
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Cada patrocinador só visualiza seus próprios lotes e as vendas dos seus próprios itens cadastrados.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs space-y-1.5">
          <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            Uso Único e Seguro
          </span>
          <p className="text-sm text-foreground font-semibold">
            Controle Seguro de Cotas
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Vouchers e licenças ficam vinculados definitivamente ao restaurante ativado, impedindo duplicidade ou reutilização.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border shadow-xs space-y-1.5">
          <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-[#1456a0] shrink-0" />
            Proteção do Dono do Bar
          </span>
          <p className="text-sm text-foreground font-semibold">
            Sigilo de Receita Global
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            A indústria nunca tem acesso ao faturamento global do restaurante, apenas às unidades vendidas da sua marca.
          </p>
        </div>
      </div>

      {/* LISTA / GRID DE PATROCINADORES */}
      {patrocinadoresFiltrados.length === 0 ? (
        <div className="p-10 sm:p-16 text-center bg-card border border-border rounded-3xl space-y-3 shadow-xs">
          <Building2 className="w-12 h-12 text-muted-foreground/60 mx-auto" />
          <h3 className="text-base sm:text-sm font-bold text-foreground">Nenhum patrocinador encontrado</h3>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mx-auto leading-relaxed">
            {filtro ? "Tente buscar por outro termo ou limpe a busca." : "Cadastre sua primeira marca parceira para emitir lotes corporativos."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {patrocinadoresFiltrados.map((pat) => {
            // A chave é credencial secreta: nunca colocá-la na URL, histórico ou referrer.
            const linkPortal = "/parceiros";
            const chaveAtual = (pat.chaveAcessoB2B || "").trim();
            const chaveValida = isChaveB2BValidaFormato(chaveAtual);

            return (
              <div
                key={pat.id}
                className={`p-4 sm:p-5 rounded-3xl bg-card border transition-all shadow-xs flex flex-col justify-between gap-4 ${
                  pat.ativo ? "border-border hover:border-blue-300" : "border-red-200 bg-red-50/30 opacity-80"
                }`}
              >
                {/* TOPO DO CARD */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#1456a0] font-black text-base sm:text-lg shrink-0">
                      {pat.nomeFantasia.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black text-foreground break-words">
                          {pat.nomeFantasia}
                        </h3>
                      </div>
                      <p className="text-xs text-muted-foreground break-words">
                        {pat.razaoSocial} • <span className="font-mono break-all">{pat.cnpj}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <Badge
                      className={
                        pat.ativo
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px] font-bold uppercase shrink-0"
                          : "bg-red-50 text-red-800 border-red-200 text-[11px] font-bold uppercase shrink-0"
                      }
                    >
                      {pat.ativo ? "Ativo" : "Suspenso"}
                    </Badge>
                    {!chaveValida && (
                      <Badge className="bg-amber-50 text-amber-800 border-amber-300 text-xs font-bold uppercase shrink-0">
                        Chave Legada
                      </Badge>
                    )}
                  </div>
                </div>

                {/* CORPO DO CARD COM DETALHES DE TOKEN E CONTATO */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-muted/40 border border-border/80 text-xs">
                  <div className="space-y-1.5 min-w-0">
                    <span className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground block">
                      Chave B2B (Token de Contrato)
                    </span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`font-mono font-bold px-2.5 py-1 rounded-lg border text-xs break-all ${
                          chaveValida
                            ? "text-foreground bg-background border-border"
                            : "text-amber-800 bg-amber-50 border-amber-300"
                        }`}
                      >
                        {chaveAtual || "Não emitida"}
                      </span>
                      {chaveAtual && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleCopiar(chaveAtual, pat.id)}
                          className="h-8 px-2 text-xs rounded-lg text-muted-foreground hover:text-foreground shrink-0"
                          title="Copiar Chave do Patrocinador"
                        >
                          {copiadoId === pat.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </Button>
                      )}
                    </div>
                    {!chaveValida && (
                      <p className="text-[11px] text-amber-800 leading-snug">
                        Chave antiga/curta bloqueada no login B2B. Clique em{" "}
                        <strong>Reemitir Chave</strong> para atualizar.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <span className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground block">
                      Responsável de Trade Marketing
                    </span>
                    <div className="space-y-0.5 text-xs text-muted-foreground min-w-0">
                      <p className="font-semibold text-foreground flex items-center gap-1.5 break-words">
                        <User className="w-3.5 h-3.5 text-[#1456a0] shrink-0" />
                        <span>{pat.contatoResponsavel?.nome || "Não informado"}</span>
                      </p>
                      <p className="flex items-center gap-1.5 break-all">
                        <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span>{pat.contatoResponsavel?.email || "contato@marca.com.br"}</span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* RODAPÉ DO CARD COM AÇÕES */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                  <Link
                    href={linkPortal}
                    target="_blank"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "min-h-10 sm:min-h-8 px-3 rounded-xl text-xs font-bold bg-background hover:bg-muted text-foreground inline-flex items-center gap-1.5 shadow-xs"
                    )}
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#1456a0]" />
                    <span>Abrir Portal B2B</span>
                  </Link>

                  <div className="flex flex-wrap items-center gap-2">
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          variant={chaveValida ? "outline" : "default"}
                          size="sm"
                          disabled={reemitindoId === pat.id}
                          className={`min-h-11 sm:min-h-9 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                            chaveValida
                              ? "border-border bg-background hover:bg-muted text-foreground"
                              : "bg-amber-400 hover:bg-amber-500 text-neutral-950 shadow-xs"
                          }`}
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 shrink-0 ${
                              reemitindoId === pat.id ? "animate-spin" : ""
                            }`}
                          />
                          <span>
                            {reemitindoId === pat.id
                              ? "Reemitindo..."
                              : chaveValida
                              ? "Rotacionar Chave"
                              : "Reemitir Chave"}
                          </span>
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="max-w-md bg-card border-border text-foreground rounded-3xl p-6 shadow-2xl">
                        <AlertDialogHeader className="space-y-2">
                          <AlertDialogTitle className="text-base font-black flex items-center gap-2">
                            <RefreshCw className="w-5 h-5 text-amber-600" />
                            Reemitir Chave B2B de {pat.nomeFantasia}?
                          </AlertDialogTitle>
                          <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
                            Uma nova chave segura no formato <strong>SPN-</strong> + 26 caracteres será gravada para este patrocinador. A credencial anterior (<strong>{chaveAtual || "antiga"}</strong>) será invalidada imediatamente e eventuais sessões abertas serão desconectadas.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter className="pt-2">
                          <AlertDialogCancel className="rounded-xl text-xs">Cancelar</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleReemitirChave(pat)}
                            className="rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-500"
                          >
                            Gerar Nova Chave B2B
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>

                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={`h-8 px-3 rounded-xl text-xs font-bold ${
                            pat.ativo
                              ? "text-red-600 hover:text-red-700 hover:bg-red-50"
                              : "text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50"
                          }`}
                        >
                          {pat.ativo ? "Suspender Contrato" : "Reativar Contrato"}
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="max-w-md bg-card border-border text-foreground rounded-3xl p-6 shadow-2xl">
                        <AlertDialogHeader className="space-y-2">
                          <AlertDialogTitle className="text-base font-black flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-amber-600" />
                            {pat.ativo ? "Suspender Acesso do Patrocinador?" : "Reativar Patrocinador?"}
                          </AlertDialogTitle>
                          <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
                            {pat.ativo
                              ? `Ao suspender o contrato de ${pat.nomeFantasia}, a chave B2B ${pat.chaveAcessoB2B} será bloqueada e o acesso ao portal de patrocinadores será revogado temporariamente.`
                              : `A chave B2B de ${pat.nomeFantasia} voltará a ser válida e a equipe poderá acessar o portal normalmente.`}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter className="pt-2">
                          <AlertDialogCancel className="rounded-xl text-xs">Cancelar</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleAlternarStatus(pat)}
                            className={`rounded-xl text-xs font-bold text-white ${
                              pat.ativo ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"
                            }`}
                          >
                            Confirmar
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL: CADASTRAR NOVO PATROCINADOR B2B */}
      <Dialog open={modalNovoAberto} onOpenChange={setModalNovoAberto}>
        <DialogContent className="w-[95vw] max-w-lg max-h-[90vh] overflow-y-auto bg-card border-border text-foreground rounded-3xl p-4 sm:p-6 shadow-2xl">
          <DialogHeader className="space-y-2 mb-4">
            <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2 text-foreground">
              <Building2 className="w-5 h-5 text-[#1456a0] shrink-0" />
              <span>Cadastrar Novo Patrocinador B2B</span>
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Insira os dados da indústria/marca contratante. O sistema gerará a chave B2B e o primeiro lote de licenças automaticamente.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCriarPatrocinador} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Nome Fantasia (Marca) *
                </label>
                <Input
                  id="patrocinador-nome-fantasia"
                  value={nomeFantasia}
                  onChange={(e) => setNomeFantasia(e.target.value)}
                  placeholder="Ex: Cervejaria BierHaus"
                  required
                  className="bg-background border-border text-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="patrocinador-cnpj" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  CNPJ *
                </label>
                <Input
                  id="patrocinador-cnpj"
                  inputMode="numeric"
                  value={cnpj}
                  onChange={(e) => setCnpj(e.target.value)}
                  placeholder="00.000.000/0001-00"
                  required
                  className="bg-background border-border text-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="patrocinador-razao-social" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Razão Social
              </label>
              <Input
                id="patrocinador-razao-social"
                value={razaoSocial}
                onChange={(e) => setRazaoSocial(e.target.value)}
                placeholder="Ex: BierHaus Indústria e Comércio de Bebidas S.A."
                className="bg-background border-border text-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="patrocinador-contato-nome" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Nome do Responsável de Trade
                </label>
                <Input
                  id="patrocinador-contato-nome"
                  value={contatoNome}
                  onChange={(e) => setContatoNome(e.target.value)}
                  placeholder="Ex: Roberto Silveira"
                  className="bg-background border-border text-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="patrocinador-contato-cargo" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Cargo
                </label>
                <Input
                  id="patrocinador-contato-cargo"
                  value={contatoCargo}
                  onChange={(e) => setContatoCargo(e.target.value)}
                  placeholder="Ex: Gerente Nacional de Canais"
                  className="bg-background border-border text-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="patrocinador-contato-email" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  E-mail do Responsável *
                </label>
                <Input
                  id="patrocinador-contato-email"
                  type="email"
                  inputMode="email"
                  value={contatoEmail}
                  onChange={(e) => setContatoEmail(e.target.value)}
                  placeholder="roberto@bierhaus.com.br"
                  required
                  className="bg-background border-border text-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="patrocinador-contato-tel" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Telefone Comercial
                </label>
                <Input
                  id="patrocinador-contato-tel"
                  type="tel"
                  inputMode="tel"
                  value={contatoTelefone}
                  onChange={(e) => setContatoTelefone(e.target.value)}
                  placeholder="(11) 98765-4321"
                  className="bg-background border-border text-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label htmlFor="patrocinador-cotas" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Cotas de Licenças Contratadas
                </label>
                <Input
                  id="patrocinador-cotas"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="1000"
                  value={totalCotas}
                  onChange={(e) => setTotalCotas(e.target.value)}
                  className="bg-background border-border text-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm font-bold tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="patrocinador-validade" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Validade do Contrato (meses)
                </label>
                <Input
                  id="patrocinador-validade"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="36"
                  value={validadeMeses}
                  onChange={(e) => setValidadeMeses(e.target.value)}
                  className="bg-background border-border text-foreground rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border mt-3">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModalNovoAberto(false)}
                className="min-h-11 sm:min-h-10 text-xs text-muted-foreground hover:text-foreground rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={salvando}
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-xs min-h-11 sm:min-h-10 px-5 shadow-sm"
              >
                {salvando ? "Emitindo Contrato..." : "Cadastrar & Gerar Chave B2B"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: SUCESSO PÓS-CRIAÇÃO DO PATROCINADOR */}
      {patrocinadorRecemCriado && (
        <Dialog
          open={!!patrocinadorRecemCriado}
          onOpenChange={() => setPatrocinadorRecemCriado(null)}
        >
          <DialogContent className="w-[95vw] max-w-md max-h-[90vh] overflow-y-auto bg-card border-border text-foreground rounded-3xl p-4 sm:p-6 shadow-2xl space-y-4">
            <DialogHeader className="space-y-2 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <DialogTitle className="text-lg font-black text-foreground">
                Patrocinador Emitido com Sucesso!
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Envie as credenciais abaixo para a equipe comercial ou responsável da marca{" "}
                <strong className="text-foreground">{patrocinadorRecemCriado.nome}</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 bg-muted/40 p-4 rounded-2xl border border-border text-xs">
              <div>
                <span className="text-xs uppercase font-bold text-muted-foreground block">
                  Chave de Acesso B2B (Token de Contrato)
                </span>
                <div className="flex items-center justify-between gap-2 mt-1 bg-background p-2 rounded-xl border border-border">
                  <span className="font-mono font-bold text-foreground text-xs sm:text-sm break-all min-w-0">
                    {patrocinadorRecemCriado.chaveAcessoB2B}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      handleCopiar(patrocinadorRecemCriado.chaveAcessoB2B, "chave-sucesso")
                    }
                    className="h-7 px-2 text-xs"
                  >
                    {copiadoId === "chave-sucesso" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </Button>
                </div>
              </div>

              <div>
                <span className="text-xs uppercase font-bold text-muted-foreground block">
                  Voucher da Campanha Inicial
                </span>
                <div className="flex items-center justify-between mt-1 bg-background p-2 rounded-xl border border-border">
                  <span className="font-mono font-bold text-foreground text-sm">
                    {patrocinadorRecemCriado.codigoVoucherInicial}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      handleCopiar(patrocinadorRecemCriado.codigoVoucherInicial, "voucher-sucesso")
                    }
                    className="h-7 px-2 text-xs"
                  >
                    {copiadoId === "voucher-sucesso" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </Button>
                </div>
              </div>

              <div>
                <span className="text-xs uppercase font-bold text-muted-foreground block">
                  Link de Acesso Direto ao Portal
                </span>
                <p className="font-mono text-xs text-muted-foreground truncate mt-1">
                  mayamenu.com.br/parceiros
                </p>
              </div>
            </div>

            <Button
              type="button"
              onClick={() => setPatrocinadorRecemCriado(null)}
              className="w-full h-10 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs uppercase tracking-wider"
            >
              Concluir e Voltar ao Painel
            </Button>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL: NOVA CHAVE B2B REEMITIDA */}
      {chaveReemitidaModal && (
        <Dialog
          open={!!chaveReemitidaModal}
          onOpenChange={() => setChaveReemitidaModal(null)}
        >
          <DialogContent className="w-[95vw] max-w-md max-h-[90vh] overflow-y-auto bg-card border-border text-foreground rounded-3xl p-4 sm:p-6 shadow-2xl space-y-4">
            <DialogHeader className="space-y-2 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                <RefreshCw className="w-6 h-6" />
              </div>
              <DialogTitle className="text-lg font-black text-foreground">
                Nova Chave B2B Emitida
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                Copie e envie a nova credencial abaixo para{" "}
                <strong className="text-foreground">{chaveReemitidaModal.nome}</strong>. A chave anterior foi revogada.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2 bg-muted/40 p-4 rounded-2xl border border-border text-xs">
              <span className="text-xs uppercase font-bold text-muted-foreground block">
                Nova Chave de Acesso B2B (Token de Contrato)
              </span>
              <div className="flex items-center justify-between gap-2 bg-background p-2.5 rounded-xl border border-border">
                <span className="font-mono font-bold text-foreground text-xs sm:text-sm break-all min-w-0">
                  {chaveReemitidaModal.chaveAcessoB2B}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    handleCopiar(chaveReemitidaModal.chaveAcessoB2B, "chave-reemitida")
                  }
                  className="h-8 px-2 text-xs shrink-0"
                >
                  {copiadoId === "chave-reemitida" ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </Button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <Link
                href="/parceiros"
                target="_blank"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "flex-1 min-h-10 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                )}
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#1456a0]" />
                Abrir Portal B2B
              </Link>
              <Button
                type="button"
                onClick={() => setChaveReemitidaModal(null)}
                className="flex-1 h-10 rounded-xl bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs uppercase tracking-wider"
              >
                Concluir
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL: VINCULAR RESTAURANTE EXISTENTE A UM LOTE (SUPERADMIN) */}
      <Dialog open={modalVincularAberto} onOpenChange={setModalVincularAberto}>
        <DialogContent className="w-[95vw] max-w-md max-h-[90vh] overflow-y-auto bg-card border-border text-foreground rounded-3xl p-4 sm:p-6 shadow-2xl">
          <DialogHeader className="space-y-2 mb-2">
            <DialogTitle className="text-lg font-black flex items-center gap-2 text-foreground">
              <Store className="w-5 h-5 text-[#1456a0]" />
              <span>Vincular Restaurante ao Patrocínio</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Atrele um estabelecimento cadastrado no MAYaMenu ao lote de cotas de um patrocinador. Ele receberá o Plano PRO (+6 meses) e os itens do catálogo master.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmarVinculoManual} className="space-y-4 pt-2">
            {/* 1. Seleciona o Patrocinador */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Marca Patrocinadora *
              </label>
              <select
                value={patrocinadorSelecionadoId}
                onChange={(e) => handleTrocarPatrocinador(e.target.value)}
                className="w-full h-10 px-3 bg-background border border-border rounded-xl text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-[#2874c7] font-bold"
                required
              >
                {patrocinadores.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nomeFantasia} ({p.cnpj})
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Seleciona o Lote / Campanha */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Lote de Licenças / Campanha *
              </label>
              {lotesPatrocinador.length === 0 ? (
                <p className="text-xs text-amber-600 p-2.5 bg-amber-50 border border-amber-200 rounded-xl">
                  Nenhum lote emitido para esta marca. Acesse o portal B2B para emitir um lote.
                </p>
              ) : (
                <select
                  value={loteSelecionadoId}
                  onChange={(e) => setLoteSelecionadoId(e.target.value)}
                  className="w-full h-10 px-3 bg-background border border-border rounded-xl text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-[#2874c7] font-mono"
                  required
                >
                  {lotesPatrocinador.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nome} [Voucher: {l.codigoCampanha}] ({l.licencasAtivadas || 0}/{l.totalLicencas} cotas)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* 3. Seleciona o Restaurante */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Restaurante Cadastrado *
              </label>
              {restaurantesDisponiveis.length === 0 ? (
                <p className="text-xs text-muted-foreground">Carregando lista de estabelecimentos...</p>
              ) : (
                <select
                  value={restauranteSelecionadoId}
                  onChange={(e) => setRestauranteSelecionadoId(e.target.value)}
                  className="w-full h-10 px-3 bg-background border border-border rounded-xl text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-[#2874c7] font-bold"
                  required
                >
                  {restaurantesDisponiveis.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nome} (/r/{r.slug}) - [{r.plano?.toUpperCase() || "FREE"}]
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setModalVincularAberto(false)}
                className="text-xs text-muted-foreground hover:text-foreground rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={vinculandoManual || lotesPatrocinador.length === 0}
                className="bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold rounded-xl text-xs h-10 px-5 shadow-md shadow-blue-900/20"
              >
                {vinculandoManual ? "Vinculando..." : "Confirmar Vínculo (+6m PRO)"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

