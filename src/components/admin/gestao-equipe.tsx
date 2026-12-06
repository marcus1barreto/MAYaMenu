"use client";

import React, { useState, useEffect, useRef } from "react";
import { db, functions } from "@/lib/firebase";
import { collection, onSnapshot, query } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { QrAcessoSetoresCard } from "./qr-acesso-setores-card";
import { confirmarAcao, notificarToast } from "@/lib/feedback-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Users,
  UserPlus,
  Trash2,
  ChefHat,
  UtensilsCrossed,
  Loader2,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Camera,
  Printer,
  Upload,
  User,
  KeyRound,
  Eye,
  EyeOff,
  Dices,
  Edit3,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { uploadFotoEquipe } from "@/lib/storage-service";
import { moduloAtivo } from "@/lib/modules";

function gerarPinOperacionalSeguro(): string {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Gerador criptográfico indisponível para gerar PIN.");
  }
  const limite = Math.floor(0x100000000 / 9000) * 9000;
  const valor = new Uint32Array(1);
  do {
    globalThis.crypto.getRandomValues(valor);
  } while (valor[0] >= limite);
  return String(1000 + (valor[0] % 9000));
}

export interface MembroEquipe {
  id: string;
  uid: string;
  email: string;
  nome: string;
  role: "garcom" | "cozinha";
  pin?: string;
  pinHash?: string;
  fotoUrl?: string;
  crachaToken?: string;
  atualizadoEm?: any;
}

interface GestaoEquipeProps {
  restauranteId: string;
  nomeRestaurante?: string;
}

export function GestaoEquipe({ restauranteId, nomeRestaurante = "MAYaMenu" }: GestaoEquipeProps) {
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);
  const [carregando, setCarregando] = useState(true);

  // Campos do formulário
  const [nomeNovo, setNomeNovo] = useState("");
  const [pinNovo, setPinNovo] = useState("");
  const [emailNovo, setEmailNovo] = useState("");
  const [roleNovo, setRoleNovo] = useState<"garcom" | "cozinha">(() =>
    moduloAtivo("mod.garcom_salao") ? "garcom" : "cozinha"
  );
  const [arquivoFoto, setArquivoFoto] = useState<File | null>(null);
  const [previewFoto, setPreviewFoto] = useState<string | null>(null);

  const [processando, setProcessando] = useState(false);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const [mensagemErro, setMensagemErro] = useState<string | null>(null);

  // Controle de visibilidade de PINs
  const [mostrarPinsGlobais, setMostrarPinsGlobais] = useState(false);
  const [pinsVisiveisIndividuais, setPinsVisiveisIndividuais] = useState<Record<string, boolean>>({});

  // Modal do Crachá
  const [membroSelecionadoCracha, setMembroSelecionadoCracha] = useState<MembroEquipe | null>(null);

  // Modal de Alteração Rápida de PIN
  const [membroEditandoPin, setMembroEditandoPin] = useState<MembroEquipe | null>(null);
  const [novoPinValor, setNovoPinValor] = useState("");
  const [salvandoPin, setSalvandoPin] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Escuta lista de colaboradores em tempo real no Firestore
  useEffect(() => {
    if (!restauranteId) return;

    const colRef = collection(db, "restaurantes", restauranteId, "equipe");
    const q = query(colRef);

    const unsub = onSnapshot(
      q,
      (snap) => {
        const membros: MembroEquipe[] = [];
        snap.forEach((docSnap) => {
          membros.push({
            id: docSnap.id,
            ...(docSnap.data() as Omit<MembroEquipe, "id">),
          });
        });
        setEquipe(membros);
        setCarregando(false);
      },
      (err) => {
        console.warn("Aviso ao carregar equipe:", err);
        setCarregando(false);
      }
    );

    return () => unsub();
  }, [restauranteId]);

  const handleSelecionarArquivo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setArquivoFoto(file);
      setPreviewFoto(URL.createObjectURL(file));
    }
  };

  const handleGerarPinAleatorio = () => {
    try {
      setPinNovo(gerarPinOperacionalSeguro());
    } catch (err) {
      setMensagemErro(err instanceof Error ? err.message : "Não foi possível gerar um PIN seguro.");
    }
  };

  const togglePinVisivel = (id: string) => {
    setPinsVisiveisIndividuais((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleAdicionarMembro = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensagemSucesso(null);
    setMensagemErro(null);

    if (!restauranteId) {
      setMensagemErro("Restaurante não identificado nesta sessão.");
      return;
    }

    if (roleNovo === "garcom" && !moduloAtivo("mod.garcom_salao")) {
      setMensagemErro("O perfil Garçom (Salão) está disponível no Plano Pro. No Plano Gratuito, cadastre colaboradores no Módulo Chef (Cozinha).");
      return;
    }

    const nomeLimpo = nomeNovo.trim();
    if (!nomeLimpo) {
      setMensagemErro("Informe o nome ou apelido do colaborador.");
      return;
    }

    // Validação do PIN numérico (4 a 6 dígitos)
    let pinLimpo = pinNovo.trim();
    if (!pinLimpo) {
      // Se não informou PIN, gera automaticamente um PIN de 4 dígitos
      try {
        pinLimpo = gerarPinOperacionalSeguro();
      } catch (err) {
        setMensagemErro(err instanceof Error ? err.message : "Não foi possível gerar um PIN seguro.");
        return;
      }
    } else if (!/^\d{4,6}$/.test(pinLimpo)) {
      setMensagemErro("O PIN deve conter de 4 a 6 dígitos numéricos (apenas números).");
      return;
    }

    // Se não forneceu e-mail, gera um login operacional com base no apelido
    const usuarioSlug = nomeLimpo.toLowerCase().replace(/[^a-z0-9]/g, "");
    const emailLimpo =
      emailNovo.trim().toLowerCase() ||
      `${usuarioSlug || "staff"}@${restauranteId.slice(0, 10)}.mayamenu.local`;

    setProcessando(true);
    try {
      let fotoUrlUpload: string | undefined = undefined;

      // 1. Upload de foto se fornecida
      if (arquivoFoto) {
        try {
          fotoUrlUpload = await uploadFotoEquipe(restauranteId, arquivoFoto);
        } catch (uploadErr) {
          console.warn("Falha no upload da foto, cadastrando sem foto:", uploadErr);
        }
      }

      // 2. Chama a Cloud Function com criação automática de usuário no Firebase Auth
      const setStaffRoleFn = httpsCallable(functions, "setStaffRole");
      const resp: any = await setStaffRoleFn({
        restauranteId,
        nome: nomeLimpo,
        email: emailLimpo,
        pin: pinLimpo, // PIN operacional; nunca é reutilizado como senha Firebase
        role: roleNovo,
        fotoUrl: fotoUrlUpload,
      });

      if (resp.data?.sucesso) {
        setMensagemSucesso(
          `Colaborador ${nomeLimpo} (${roleNovo === "garcom" ? "Garçom" : "Cozinha"}) cadastrado com sucesso! PIN de acesso configurado.`
        );
        setNomeNovo("");
        setPinNovo("");
        setEmailNovo("");
        setArquivoFoto(null);
        setPreviewFoto(null);
      } else {
        setMensagemErro("Não foi possível concluir o cadastro.");
      }
    } catch (err: any) {
      console.error("Erro ao adicionar membro:", err);
      setMensagemErro(err?.message || "Erro ao conectar com o serviço de equipe.");
    } finally {
      setProcessando(false);
    }
  };

  const handleRemoverMembro = async (uid: string, nome: string) => {
    const confirmou = await confirmarAcao({
      titulo: `Revogar acesso de ${nome}`,
      descricao: `Deseja revogar o acesso de ${nome}? O colaborador perderá o acesso imediatamente.`,
      textoConfirmar: "Revogar acesso",
      destrutivo: true,
    });
    if (!confirmou) return;

    setMensagemSucesso(null);
    setMensagemErro(null);

    try {
      const removeStaffFn = httpsCallable(functions, "removeStaffMember");
      await removeStaffFn({
        restauranteId,
        uid,
      });
      setMensagemSucesso(`Acesso de ${nome} revogado.`);
    } catch (err: any) {
      console.error("Erro ao remover membro:", err);
      setMensagemErro(err?.message || "Falha ao revogar acesso do colaborador.");
    }
  };

  const handleAbrirAlterarPin = (membro: MembroEquipe) => {
    setMembroEditandoPin(membro);
    setNovoPinValor("");
  };

  const handleSalvarNovoPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!membroEditandoPin) return;

    const pinLimpo = novoPinValor.trim();
    if (!/^\d{4,6}$/.test(pinLimpo)) {
      notificarToast("O PIN deve conter de 4 a 6 dígitos numéricos.", "aviso");
      return;
    }

    setSalvandoPin(true);
    try {
      // Chama a Cloud Function para hash com salt seguro e sincronização
      const atualizarPinFn = httpsCallable(functions, "atualizarPinColaborador");
      await atualizarPinFn({
        restauranteId,
        membroUid: membroEditandoPin.uid || membroEditandoPin.id,
        novoPin: pinLimpo,
      });

      setMensagemSucesso(`PIN de ${membroEditandoPin.nome} atualizado com sucesso!`);
      setMembroEditandoPin(null);
      setNovoPinValor("");
    } catch (err: any) {
      console.error("Erro ao atualizar PIN:", err);
      const detalhe = err?.message || "Erro ao atualizar PIN do colaborador.";
      notificarToast(detalhe, "erro");
    } finally {
      setSalvandoPin(false);
    }
  };

  const handleImprimirCracha = () => {
    if (!membroSelecionadoCracha || typeof window === "undefined") return;
    const cardEl = document.getElementById("cracha-imprimivel");
    const svgEl = cardEl?.querySelector("svg");
    const qrMarkup = svgEl ? svgEl.outerHTML : "";
    const escaparHtml = (texto: string) =>
      texto
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    const janela = window.open("", "_blank", "width=460,height=680");
    if (!janela) {
      notificarToast("Permita pop-ups para abrir a janela de impressão do crachá.", "aviso");
      return;
    }

    const cargoLabel =
      membroSelecionadoCracha.role === "garcom" ? "Garçom (Salão)" : "Cozinha (KDS)";
    const corFaixa = membroSelecionadoCracha.role === "garcom" ? "#D97706" : "#1456a0";
    const statusPin =
      membroSelecionadoCracha.pinHash || membroSelecionadoCracha.pin
        ? "Configurado (pessoal)"
        : "Não configurado";
    const fotoSegura =
      membroSelecionadoCracha.fotoUrl &&
      (membroSelecionadoCracha.fotoUrl.startsWith("https://") ||
        membroSelecionadoCracha.fotoUrl.startsWith("/"))
        ? `<img src="${escaparHtml(membroSelecionadoCracha.fotoUrl)}" alt="" style="width:80px;height:80px;border-radius:16px;object-fit:cover;border:2px solid #d4d4d4;margin:12px auto;display:block;" />`
        : "";

    janela.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Crachá Operacional — ${escaparHtml(membroSelecionadoCracha.nome)}</title>
  <style>
    @page { size: auto; margin: 12mm; }
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; display: flex; justify-content: center; padding: 24px; background: #fff; color: #171717; margin: 0; }
    .card { width: 290px; border: 2px solid #d4d4d4; border-radius: 24px; overflow: hidden; text-align: center; padding-bottom: 20px; }
    .faixa { height: 14px; background: ${corFaixa}; }
    .body { padding: 16px 20px 0; }
    .rest { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #525252; }
    .nome { font-size: 18px; font-weight: 800; margin: 8px 0 6px; color: #0a0a0a; }
    .cargo { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; background: #f5f5f5; border: 1px solid #d4d4d4; }
    .pin { margin: 12px 0; padding: 6px 10px; border-radius: 10px; background: #f5f5f5; border: 1px solid #e5e5e5; font-size: 12px; font-family: monospace; }
    .qr { display: inline-block; padding: 10px; border: 2px solid #e5e5e5; border-radius: 16px; background: #fff; }
    .dica { font-size: 11px; color: #525252; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="faixa"></div>
    <div class="body">
      <div class="rest">${escaparHtml(nomeRestaurante)}</div>
      ${fotoSegura}
      <div class="nome">${escaparHtml(membroSelecionadoCracha.nome)}</div>
      <div class="cargo">${cargoLabel}</div>
      <div class="pin">PIN Individual: <strong>${statusPin}</strong></div>
      <div class="qr">${qrMarkup}</div>
      <div class="dica">Aponte para a câmera do tablet para login instantâneo</div>
    </div>
  </div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };</script>
</body>
</html>`);
    janela.document.close();
  };

  return (
    <div className="space-y-6">
      {/* CABEÇALHO DA SEÇÃO (AJUSTES DE EQUIPE & ACESSOS NOMINAIS) */}
      <div className="bg-card border border-border rounded-2xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 border-b border-border/70">
          <div>
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#1456a0]" />
              <h2 className="text-base font-black tracking-tight">Cadastro Nominal, PIN &amp; Crachás</h2>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Cadastre cozinheiros e garçons com nome e <strong>PIN de 4 a 6 dígitos</strong>. Para abrir os terminais durante o turno, use os atalhos de <strong>Operação</strong> no topo.
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold uppercase tracking-wider shrink-0">
            Módulo Chef Liberado
          </span>
        </div>

        {/* FEEDBACKS */}
        {mensagemSucesso && (
          <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{mensagemSucesso}</span>
          </div>
        )}

        {mensagemErro && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{mensagemErro}</span>
          </div>
        )}

        {/* FORMULÁRIO DE ADIÇÃO COM FOCO EM NOME + PIN NUMÉRICO */}
        <form onSubmit={handleAdicionarMembro} className="mt-4 space-y-4">
          <div className="flex flex-col sm:flex-row gap-5 items-start">
            {/* FOTO / AVATAR */}
            <div className="w-full sm:w-28 shrink-0 flex flex-col items-center gap-2">
              <label className="text-xs font-bold uppercase text-muted-foreground block text-center">
                Foto do Crachá
              </label>

              <div className="relative group w-24 h-24 rounded-2xl border-2 border-dashed border-border bg-muted/30 flex items-center justify-center overflow-hidden">
                {previewFoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewFoto} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-8 h-8 text-muted-foreground/40" />
                )}
              </div>

              <div className="flex items-center gap-1.5 w-full">
                {/* Botão Câmera (Tirar Foto) */}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-11 sm:min-h-9 px-2.5 text-xs font-bold rounded-xl flex-1 flex items-center justify-center gap-1"
                  title="Tirar foto com a câmera"
                >
                  <Camera className="w-4 h-4 text-primary" />
                  <span>Foto</span>
                </Button>

                {/* Botão Upload (Galeria) */}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-11 sm:min-h-9 px-2.5 text-xs font-bold rounded-xl flex-1 flex items-center justify-center gap-1"
                  title="Fazer upload de arquivo"
                >
                  <Upload className="w-4 h-4 text-muted-foreground" />
                  <span>Arquivo</span>
                </Button>

                {/* Inputs ocultos */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={handleSelecionarArquivo}
                  className="hidden"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleSelecionarArquivo}
                  className="hidden"
                />
              </div>
            </div>

            {/* CAMPOS DE TEXTO */}
            <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="equipe-nome-novo" className="text-xs font-semibold uppercase text-muted-foreground mb-1.5 block">
                  Nome / Apelido do Colaborador *
                </label>
                <Input
                  id="equipe-nome-novo"
                  type="text"
                  value={nomeNovo}
                  onChange={(e) => setNomeNovo(e.target.value)}
                  placeholder="ex: Chef Carlos, Cozinha 1, Ana"
                  className="min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl font-semibold"
                  disabled={processando}
                  required
                />
              </div>

              <div>
                <span className="text-xs font-semibold uppercase text-muted-foreground mb-1.5 block">
                  Função / Cargo *
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={processando}
                    onClick={() => setRoleNovo("cozinha")}
                    className={`min-h-14 p-3 rounded-2xl border-2 text-left transition-all flex items-center gap-2.5 ${
                      roleNovo === "cozinha"
                        ? "border-[#1456a0] bg-[#1456a0]/8 text-[#0f2942] shadow-2xs"
                        : "border-slate-200 bg-white hover:border-[#1456a0]/40 text-slate-700"
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        roleNovo === "cozinha"
                          ? "bg-[#1456a0] text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <ChefHat className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-black leading-tight">Cozinha</p>
                      <p className="text-xs text-slate-500 leading-tight mt-0.5">KDS e preparo</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={processando}
                    onClick={() => setRoleNovo("garcom")}
                    className={`min-h-14 p-3 rounded-2xl border-2 text-left transition-all flex items-center gap-2.5 ${
                      roleNovo === "garcom"
                        ? "border-[#1456a0] bg-[#1456a0]/8 text-[#0f2942] shadow-2xs"
                        : "border-slate-200 bg-white hover:border-[#1456a0]/40 text-slate-700"
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        roleNovo === "garcom"
                          ? "bg-[#1456a0] text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <UtensilsCrossed className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-black leading-tight">Garçom</p>
                      <p className="text-xs text-slate-500 leading-tight mt-0.5">Salão e mesas</p>
                    </div>
                  </button>
                </div>
                {roleNovo === "garcom" && !moduloAtivo("mod.garcom_salao") && (
                  <span className="mt-1.5 inline-block rounded-lg bg-amber-50 border border-amber-300 px-2 py-0.5 text-xs font-bold text-amber-900">
                    Disponível na versão Pro
                  </span>
                )}
              </div>

              {/* CAMPO DE PIN NUMÉRICO (4 A 6 DÍGITOS) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="equipe-pin-novo" className="text-xs font-semibold uppercase text-muted-foreground flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-primary" />
                    <span>PIN Numérico (4 a 6 dígitos) *</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleGerarPinAleatorio}
                    className="min-h-9 px-2 text-xs text-primary hover:text-primary/80 font-bold flex items-center gap-1 underline underline-offset-2 rounded-lg"
                    title="Gerar 4 números aleatórios"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    <span>Gerar PIN</span>
                  </button>
                </div>
                <Input
                  id="equipe-pin-novo"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={pinNovo}
                  onChange={(e) => setPinNovo(e.target.value.replace(/\D/g, ""))}
                  placeholder="4 a 6 dígitos"
                  className={`min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl placeholder:font-sans placeholder:tracking-normal placeholder:font-normal ${
                    pinNovo ? "font-mono font-bold tracking-widest" : ""
                  }`}
                  disabled={processando}
                />
                <span className="text-xs text-muted-foreground mt-1 block">
                  Usado para o colaborador desbloquear o KDS (ou Salão na versão Pro).
                </span>
              </div>

              <div>
                <label htmlFor="equipe-email-novo" className="text-xs font-semibold uppercase text-muted-foreground mb-1.5 block">
                  E-mail (Opcional)
                </label>
                <Input
                  id="equipe-email-novo"
                  type="email"
                  value={emailNovo}
                  onChange={(e) => setEmailNovo(e.target.value)}
                  placeholder="ex: carlos@restaurante.com"
                  className="min-h-11 sm:min-h-10 text-base sm:text-sm rounded-xl"
                  disabled={processando}
                />
                <span className="text-xs text-muted-foreground mt-1 block">
                  Opcional — se vazio, geramos um identificador interno.
                </span>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-border">
            <Button
              type="submit"
              disabled={processando}
              className="h-10 px-6 bg-[#1456a0] hover:bg-[#0f4582] text-white font-black text-xs rounded-xl flex items-center justify-center gap-2 shadow-xs transition-all active:scale-95"
            >
              {processando ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Cadastrando & Gerando Crachá...</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>Cadastrar Colaborador & Salvar PIN</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </div>

      {/* QRS DE ACESSO RÁPIDO POR SETOR */}
      <QrAcessoSetoresCard
        restauranteId={restauranteId}
        nomeRestaurante={nomeRestaurante}
      />

      {/* LISTA DE MEMBROS E EMISSÃO DE CRACHÁS */}
      {(() => {
        const equipeHumana = equipe.filter(
          (m) =>
            (m as { tipo?: string; ocultoListaPin?: boolean }).tipo !== "qr_setor" &&
            (m as { tipo?: string; ocultoListaPin?: boolean }).ocultoListaPin !== true &&
            !String(m.id || "").startsWith("qr_setor_")
        );

        return (
          <div className="bg-card border border-border rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xs font-black uppercase text-muted-foreground tracking-wider">
                Colaboradores Ativos ({equipeHumana.length})
              </h3>

              {equipeHumana.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMostrarPinsGlobais(!mostrarPinsGlobais)}
                  className="text-xs text-muted-foreground hover:text-foreground font-semibold flex items-center gap-1.5 transition-colors"
                >
                  {mostrarPinsGlobais ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ocultar Todos os PINs</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver Todos os PINs</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {carregando ? (
              <div className="py-12 flex flex-col items-center justify-center space-y-2">
                <Loader2 className="w-6 h-6 text-[#2874c7] animate-spin" />
                <p className="text-xs font-bold text-muted-foreground">Carregando colaboradores...</p>
              </div>
            ) : equipeHumana.length === 0 ? (
              <div className="py-10 text-center border-2 border-dashed border-border rounded-xl">
                <Users className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                <p className="text-xs font-bold text-muted-foreground">Nenhum colaborador cadastrado ainda.</p>
                <p className="text-[11px] text-muted-foreground/70 mt-0.5">
                  Use os QRs de setor acima para acesso rápido ou cadastre colaboradores individuais com PIN.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {equipeHumana.map((membro) => {
              const isGarcom = membro.role === "garcom";
              const pinConfigurado = Boolean(membro.pinHash || membro.pin);
              const pinVisivel = Boolean(membro.pin) && (mostrarPinsGlobais || pinsVisiveisIndividuais[membro.id]);

              return (
                <div
                  key={membro.id}
                  className="p-3.5 rounded-xl border border-border bg-muted/30 flex items-center justify-between gap-3 hover:border-border/80 transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-border bg-card flex items-center justify-center shadow-xs">
                      {membro.fotoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={membro.fotoUrl}
                          alt={membro.nome}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = "none";
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : isGarcom ? (
                        <UtensilsCrossed className="w-5 h-5 text-amber-600" />
                      ) : (
                        <ChefHat className="w-5 h-5 text-[#1456a0]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-black truncate">{membro.nome || membro.email}</p>
                        <Badge
                          className={`text-xs font-bold uppercase px-2 py-0.5 ${
                            isGarcom
                              ? "bg-amber-50 text-amber-800 border-amber-300"
                              : "bg-blue-50 text-[#1456a0] border-blue-200"
                          }`}
                        >
                          {isGarcom ? "Garçom" : "Cozinha"}
                        </Badge>
                      </div>

                      {/* EXIBIÇÃO DO ESTADO DO PIN COM BOTÃO DE ALTERAR */}
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-background border border-border text-xs font-mono font-bold text-foreground">
                          <KeyRound className="w-3 h-3 text-primary shrink-0" />
                          <span>PIN:</span>
                          <span className="tracking-wide">
                            {pinVisivel
                              ? membro.pin
                              : pinConfigurado
                              ? "Configurado"
                              : "Não configurado"}
                          </span>
                        </div>

                        {membro.pin && (
                          <button
                            type="button"
                            onClick={() => togglePinVisivel(membro.id)}
                            aria-label={pinVisivel ? `Ocultar PIN de ${membro.nome}` : `Ver PIN de ${membro.nome}`}
                            className="size-10 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg"
                            title={pinVisivel ? "Ocultar PIN" : "Ver PIN"}
                          >
                            {pinVisivel ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleAbrirAlterarPin(membro)}
                          className="min-h-10 px-2 text-primary hover:text-primary/80 text-xs font-bold underline underline-offset-2 flex items-center gap-1 rounded-lg"
                          title="Alterar PIN deste colaborador"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Trocar PIN</span>
                        </button>
                      </div>

                      <p className="text-xs text-muted-foreground truncate mt-0.5">{membro.email}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* BOTÃO VER CRACHÁ */}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setMembroSelecionadoCracha(membro)}
                      aria-label={`Ver crachá de ${membro.nome}`}
                      className="min-h-11 px-3 rounded-xl text-xs font-bold border-border bg-card hover:bg-muted text-foreground flex items-center gap-1.5"
                      title="Ver e Imprimir Crachá com QR Code"
                    >
                      <QrCode className="w-4 h-4 text-primary" />
                      <span className="hidden sm:inline">Crachá</span>
                    </Button>

                    {/* BOTÃO REMOVER */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoverMembro(membro.uid, membro.nome)}
                      aria-label={`Revogar acesso de ${membro.nome}`}
                      className="size-11 text-muted-foreground hover:text-destructive hover:bg-red-50 rounded-xl"
                      title="Revogar acesso"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* MODAL DE ALTERAÇÃO RÁPIDA DE PIN */}
      <Dialog
        open={Boolean(membroEditandoPin)}
        onOpenChange={(open) => !open && setMembroEditandoPin(null)}
      >
        <DialogContent className="max-w-xs bg-card border-border text-foreground rounded-3xl p-5 shadow-2xl">
          <DialogHeader className="text-center sm:text-center pb-2">
            <DialogTitle className="text-sm font-black text-foreground flex items-center justify-center gap-2">
              <KeyRound className="w-4 h-4 text-[#1456a0]" />
              <span>Alterar PIN de Acesso</span>
            </DialogTitle>
          </DialogHeader>

          {membroEditandoPin && (
            <form onSubmit={handleSalvarNovoPin} className="space-y-4">
              <div className="text-center">
                <p className="text-xs text-muted-foreground">
                  Defina um novo PIN numérico (4 a 6 dígitos) para:
                </p>
                <p className="text-sm font-black text-foreground mt-0.5">
                  {membroEditandoPin.nome}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-bold text-muted-foreground">Novo PIN:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNovoPinValor(gerarPinOperacionalSeguro());
                    }}
                    className="text-xs text-[#1456a0] font-bold underline"
                  >
                    Gerar 4 Dígitos
                  </button>
                </div>
                <Input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={novoPinValor}
                  onChange={(e) => setNovoPinValor(e.target.value.replace(/\D/g, ""))}
                  placeholder="Ex: 5678"
                  className="h-10 text-center font-mono font-black text-base tracking-widest rounded-xl"
                  autoFocus
                  required
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMembroEditandoPin(null)}
                  className="flex-1 h-10 text-xs font-bold rounded-xl"
                  disabled={salvandoPin}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={salvandoPin || !/^\d{4,6}$/.test(novoPinValor.trim())}
                  className="flex-1 h-10 bg-[#1456a0] hover:bg-[#0f4582] text-white text-xs font-bold rounded-xl shadow-xs"
                >
                  {salvandoPin ? (
                    <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                  ) : (
                    "Salvar PIN"
                  )}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL DE VISUALIZAÇÃO E IMPRESSÃO DO CRACHÁ */}
      <Dialog
        open={Boolean(membroSelecionadoCracha)}
        onOpenChange={(open) => !open && setMembroSelecionadoCracha(null)}
      >
        <DialogContent className="max-w-sm bg-card border-border text-foreground rounded-3xl p-6 shadow-2xl">
          <DialogHeader className="text-center sm:text-center pb-2">
            <DialogTitle className="text-base font-black text-foreground">
              Crachá Operacional MAYaMenu
            </DialogTitle>
          </DialogHeader>

          {membroSelecionadoCracha && (
            <div className="space-y-4">
              {/* CARTÃO FÍSICO DO CRACHÁ (FORMATO ESTILIZADO) */}
              <div
                id="cracha-imprimivel"
                className="bg-white text-neutral-900 border-2 border-neutral-300 rounded-3xl p-5 shadow-lg flex flex-col items-center text-center space-y-3 relative overflow-hidden"
              >
                {/* Faixa decorativa superior */}
                <div
                  className={`w-full h-3 -mt-5 mb-2 ${
                    membroSelecionadoCracha.role === "garcom" ? "bg-amber-500" : "bg-[#1456a0]"
                  }`}
                />

                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {nomeRestaurante}
                </span>

                {/* Foto do colaborador */}
                <div className="w-20 h-20 rounded-2xl border-2 border-neutral-300 overflow-hidden shadow-sm bg-neutral-100 flex items-center justify-center">
                  {membroSelecionadoCracha.fotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={membroSelecionadoCracha.fotoUrl}
                      alt={membroSelecionadoCracha.nome}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-10 h-10 text-neutral-400" />
                  )}
                </div>

                <div>
                  <h4 className="text-base font-black text-neutral-950">
                    {membroSelecionadoCracha.nome}
                  </h4>
                  <Badge
                    className={`text-xs font-black uppercase px-2.5 py-0.5 mt-1 ${
                      membroSelecionadoCracha.role === "garcom"
                        ? "bg-amber-100 text-amber-800 border-amber-300"
                        : "bg-blue-100 text-[#123b68] border-blue-300"
                    }`}
                  >
                    {membroSelecionadoCracha.role === "garcom" ? "Garçom (Salão)" : "Cozinha (KDS)"}
                  </Badge>

                  {/* Estado do PIN no Crachá (sem expor nem inventar credencial) */}
                  <div className="mt-2 text-xs font-mono font-bold text-neutral-700 bg-neutral-100 px-3 py-1 rounded-xl border border-neutral-200">
                    PIN Individual:{" "}
                    <strong className="text-neutral-950">
                      {membroSelecionadoCracha.pinHash || membroSelecionadoCracha.pin
                        ? "Configurado (pessoal)"
                        : "Não configurado"}
                    </strong>
                  </div>
                </div>

                {/* QR Code de Login Direto */}
                <div className="p-2.5 bg-white border-2 border-neutral-200 rounded-2xl shadow-xs">
                  <QRCodeSVG
                    value={JSON.stringify({
                      tipo: "cracha_mayamenu",
                      restauranteId,
                      uid: membroSelecionadoCracha.uid,
                      token: membroSelecionadoCracha.crachaToken || membroSelecionadoCracha.uid,
                      role: membroSelecionadoCracha.role,
                    })}
                    size={130}
                    level="M"
                    includeMargin={false}
                  />
                </div>

                <p className="text-xs font-bold text-neutral-500">
                  Aponte para a câmera do tablet para login instantâneo
                </p>
              </div>

              {/* AÇÕES: IMPRIMIR OU FECHAR */}
              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  onClick={handleImprimirCracha}
                  className="flex-1 h-11 bg-[#1456a0] hover:bg-[#0f4582] text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-xs"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir Crachá</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMembroSelecionadoCracha(null)}
                  className="h-11 px-4 text-xs font-bold rounded-xl border-border text-foreground"
                >
                  Fechar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
