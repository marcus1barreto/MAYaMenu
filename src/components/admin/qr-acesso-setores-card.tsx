"use client";

import { useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Printer,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  UtensilsCrossed,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { functions } from "@/lib/firebase";
import { useAuth } from "@/context/auth-context";
import { moduloAtivo } from "@/lib/modules";
import { confirmarAcao } from "@/lib/feedback-ui";
import { traduzirErroUsuario } from "@/lib/formatadores";
import {
  lerTokenQrSetorCache,
  limparTokenQrSetorCache,
  montarUrlQrAcessoSetor,
  salvarTokenQrSetorCache,
} from "@/lib/qr-acesso-setor";
import type { SetorQrAcesso } from "@/types";

interface QrAcessoSetoresCardProps {
  restauranteId: string;
  nomeRestaurante: string;
}

interface ModalQrSetorState {
  setor: SetorQrAcesso;
  token: string;
  versao: number;
}

function escapeHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const META_SETORES: Array<{
  setor: SetorQrAcesso;
  titulo: string;
  subtitulo: string;
  observacao: string;
}> = [
  {
    setor: "cozinha",
    titulo: "QR Cozinha (KDS)",
    subtitulo: "Módulo Chef • Free + PIN nominal",
    observacao:
      "Cole na cozinha para os colaboradores abrirem o KDS pelo celular ou tablet, escolherem o próprio nome e digitarem o PIN individual.",
  },
  {
    setor: "garcom",
    titulo: "QR Salão / Garçom",
    subtitulo: "Disponível na versão Pro • PIN nominal",
    observacao:
      "Direciona o garçom para a seleção nominal com PIN para lançar pedidos e acompanhar mesas diretamente pelo celular.",
  },
  {
    setor: "admin",
    titulo: "QR Administração (Opcional)",
    subtitulo: "Acesso rápido para caixa • Desativado por padrão",
    observacao:
      "Alternativa prática ao login com e-mail/senha no caixa ou balcão. Nunca exponha no salão; regenere ou desative quando quiser.",
  },
];

export function QrAcessoSetoresCard({
  restauranteId,
  nomeRestaurante,
}: QrAcessoSetoresCardProps) {
  const { restaurante } = useAuth();
  const [tokensSessao, setTokensSessao] = useState<Partial<Record<SetorQrAcesso, string>>>({});
  const [setorProcessando, setSetorProcessando] = useState<SetorQrAcesso | null>(null);
  const [modalQr, setModalQr] = useState<ModalQrSetorState | null>(null);
  const [linkCopiadoSetor, setLinkCopiadoSetor] = useState<SetorQrAcesso | null>(null);
  const [mensagemStatus, setMensagemStatus] = useState<string | null>(null);
  const [erroStatus, setErroStatus] = useState<string | null>(null);

  const acessosSetores = restaurante?.acessosSetores || {};
  const salaoProLiberado = moduloAtivo("mod.garcom_salao");
  const originAtual = typeof window !== "undefined" ? window.location.origin : "https://mayamenu.com.br";

  // Sincroniza tokens armazenados apenas na sessão atual quando a versão coincide com a do servidor.
  useEffect(() => {
    if (!restauranteId) return;
    const setores: SetorQrAcesso[] = ["cozinha", "garcom", "admin"];
    const restaurados: Partial<Record<SetorQrAcesso, string>> = {};

    for (const setor of setores) {
      const info = acessosSetores[setor];
      if (info?.ativo === true && typeof info.versao === "number") {
        const cached = lerTokenQrSetorCache(restauranteId, setor, info.versao);
        if (cached) {
          restaurados[setor] = cached;
        }
      } else {
        limparTokenQrSetorCache(restauranteId, setor);
      }
    }

    setTokensSessao(restaurados);
  }, [
    restauranteId,
    acessosSetores.cozinha?.ativo,
    acessosSetores.cozinha?.versao,
    acessosSetores.garcom?.ativo,
    acessosSetores.garcom?.versao,
    acessosSetores.admin?.ativo,
    acessosSetores.admin?.versao,
  ]);

  const handleAcaoSetor = async (
    setor: SetorQrAcesso,
    acao: "emitir" | "rotacionar" | "revogar"
  ) => {
    if (setor === "garcom" && !salaoProLiberado) {
      setErroStatus("O QR de Acesso do Salão / Garçom está disponível no Plano Pro.");
      return;
    }

    const nomeSetor =
      setor === "cozinha"
        ? "Cozinha (KDS)"
        : setor === "garcom"
          ? "Salão / Garçom"
          : "Administração";

    if (acao === "rotacionar") {
      const ok = await confirmarAcao({
        titulo: `Regenerar QR de ${nomeSetor}?`,
        descricao:
          "O QR Code atual deixará de funcionar imediatamente e será substituído por um novo cartaz. Você precisará imprimir ou reenviar o novo link.",
        textoConfirmar: "Regenerar QR",
        destrutivo: true,
      });
      if (!ok) return;
    } else if (acao === "revogar") {
      const ok = await confirmarAcao({
        titulo: `Desativar QR de ${nomeSetor}?`,
        descricao:
          "O acesso rápido por QR deste setor será bloqueado imediatamente até que você gere um novo QR Code.",
        textoConfirmar: "Desativar QR",
        destrutivo: true,
      });
      if (!ok) return;
    }

    setSetorProcessando(setor);
    setErroStatus(null);
    setMensagemStatus(null);

    try {
      const gerenciarFn = httpsCallable(functions, "gerenciarQrAcessoSetor");
      const res = await gerenciarFn({ restauranteId, setor, acao });
      const data = (res.data || {}) as {
        sucesso?: boolean;
        ativo?: boolean;
        versao?: number;
        token?: string;
      };

      if (acao === "revogar") {
        limparTokenQrSetorCache(restauranteId, setor);
        setTokensSessao((prev) => {
          const next = { ...prev };
          delete next[setor];
          return next;
        });
        if (modalQr?.setor === setor) setModalQr(null);
        setMensagemStatus(`QR do setor ${nomeSetor} desativado com sucesso.`);
      } else if (data.token) {
        const versaoNova = typeof data.versao === "number" ? data.versao : 1;
        salvarTokenQrSetorCache(restauranteId, setor, data.token, versaoNova);
        setTokensSessao((prev) => ({ ...prev, [setor]: data.token! }));
        setModalQr({ setor, token: data.token, versao: versaoNova });
        setMensagemStatus(
          acao === "rotacionar"
            ? "Novo QR gerado! O QR anterior foi invalidado imediatamente."
            : "QR de acesso do setor gerado e pronto para uso."
        );
      }
    } catch (err: unknown) {
      setErroStatus(traduzirErroUsuario(err, "Erro ao atualizar QR Code do setor."));
    } finally {
      setSetorProcessando(null);
    }
  };

  const handleCopiarLink = async (setor: SetorQrAcesso, token: string) => {
    try {
      const url = montarUrlQrAcessoSetor(originAtual, setor, restauranteId, token);
      await navigator.clipboard.writeText(url);
      setLinkCopiadoSetor(setor);
      setTimeout(() => setLinkCopiadoSetor(null), 2500);
    } catch {
      setErroStatus("Não foi possível copiar o link automaticamente.");
    }
  };

  const handleImprimirCartazQr = (setor: SetorQrAcesso, versao: number) => {
    const svgEl = document.querySelector("#qr-setor-imprimivel svg");
    if (!svgEl) return;

    const tituloSetor =
      setor === "cozinha"
        ? "ACESSO RÁPIDO — COZINHA (KDS)"
        : setor === "garcom"
          ? "ACESSO RÁPIDO — SALÃO / GARÇOM"
          : "ACESSO RÁPIDO — ADMINISTRAÇÃO (USO INTERNO)";
    const avisoRodape =
      setor === "admin"
        ? "RESTRITO AO CAIXA / GERÊNCIA — Nunca deixe este QR visível ao público."
        : "Aponte a câmera do tablet ou celular para abrir este setor, escolha seu nome e digite seu PIN individual.";

    const janela = window.open("", "_blank", "width=480,height=640");
    if (!janela) return;

    janela.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(tituloSetor)} - ${escapeHtml(nomeRestaurante)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #fff; color: #111; }
    .card { border: 2px solid #222; border-radius: 20px; padding: 28px; text-align: center; max-width: 340px; width: 100%; }
    .rest { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: #555; margin-bottom: 6px; }
    .title { font-size: 17px; font-weight: 900; margin: 0 0 18px 0; }
    .qr-box { display: inline-block; padding: 14px; border: 1px solid #ddd; border-radius: 14px; background: #fff; }
    .meta { margin-top: 14px; font-size: 11px; color: #444; font-weight: 700; }
    .warn { margin-top: 10px; font-size: 11px; color: ${setor === "admin" ? "#b91c1c" : "#555"}; line-height: 1.4; }
  </style>
</head>
<body>
  <div class="card">
    <div class="rest">${escapeHtml(nomeRestaurante)}</div>
    <h1 class="title">${escapeHtml(tituloSetor)}</h1>
    <div class="qr-box">${svgEl.outerHTML}</div>
    <div class="meta">Versão de segurança v${versao}</div>
    <p class="warn">${escapeHtml(avisoRodape)}</p>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`);
    janela.document.close();
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h3 className="text-xs font-black uppercase text-foreground tracking-wider flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#2874c7]" />
            <span>QRs de Acesso Rápido por Setor</span>
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Gere QRs pré-criados para Cozinha, Salão ou Administração rápida — sem expor sua senha principal e com regeneração instantânea.
          </p>
        </div>
        <Badge
          variant="outline"
          className="text-xs font-bold px-2.5 py-0.5 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 w-fit"
        >
          Proteção SHA-256 + Rotação
        </Badge>
      </div>

      {mensagemStatus && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{mensagemStatus}</span>
        </div>
      )}

      {erroStatus && (
        <div className="p-3 rounded-xl bg-blue-500/10 border border-[#2874c7]/20 text-[#1456a0] text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{erroStatus}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {META_SETORES.map((cfg) => {
          const info = acessosSetores[cfg.setor];
          const ativo = info?.ativo === true;
          const versao = typeof info?.versao === "number" ? info.versao : 0;
          const tokenCache = tokensSessao[cfg.setor] || null;
          const bloqueadoPro = cfg.setor === "garcom" && !salaoProLiberado;
          const ocupando = setorProcessando === cfg.setor;

          return (
            <div
              key={cfg.setor}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                bloqueadoPro
                  ? "border-border/70 bg-muted/20 opacity-85"
                  : ativo
                    ? "border-emerald-500/35 bg-emerald-500/[0.03]"
                    : "border-border bg-muted/20"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        cfg.setor === "cozinha"
                          ? "bg-amber-500/15 text-amber-600"
                          : cfg.setor === "garcom"
                            ? "bg-[#1456a0]/15 text-[#1456a0]"
                            : "bg-slate-500/15 text-slate-600"
                      }`}
                    >
                      {cfg.setor === "cozinha" ? (
                        <ChefHat className="w-4 h-4" />
                      ) : cfg.setor === "garcom" ? (
                        <UtensilsCrossed className="w-4 h-4" />
                      ) : (
                        <KeyRound className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-foreground">{cfg.titulo}</h4>
                      <span
                        className={`text-xs font-bold block ${
                          bloqueadoPro
                            ? "text-amber-600"
                            : cfg.setor === "cozinha"
                              ? "text-emerald-600"
                              : "text-muted-foreground"
                        }`}
                      >
                        {cfg.subtitulo}
                      </span>
                    </div>
                  </div>

                  {bloqueadoPro ? (
                    <Badge
                      title="Disponível na versão Pro"
                      className="bg-amber-500 text-neutral-950 font-black text-xs uppercase px-2 py-0.5 shrink-0"
                    >
                      PRO
                    </Badge>
                  ) : ativo ? (
                    <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-500/30 font-bold text-xs px-2 py-0.5 shrink-0">
                      Ativo v{versao}
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="text-xs font-bold text-muted-foreground px-2 py-0.5 shrink-0"
                    >
                      Desativado
                    </Badge>
                  )}
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed">
                  {cfg.observacao}
                </p>

                {cfg.setor === "admin" && ativo && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-start gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>Mantenha restrito ao caixa/gerência. Regenerar invalida o QR antigo.</span>
                  </div>
                )}

                {ativo && !bloqueadoPro && !tokenCache && (
                  <p className="text-xs text-muted-foreground bg-card border border-border rounded-lg p-2.5">
                    QR ativo (v{versao}). Por segurança, o código secreto não fica salvo após sair da sessão — clique em <strong>Regenerar</strong> para emitir outro cartaz.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-border/60">
                {bloqueadoPro ? (
                  <Button
                    type="button"
                    disabled
                    title="Disponível na versão Pro"
                    className="w-full min-h-11 sm:min-h-10 text-xs font-bold rounded-xl bg-muted text-muted-foreground cursor-not-allowed flex items-center justify-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Disponível na versão Pro</span>
                  </Button>
                ) : !ativo ? (
                  <Button
                    type="button"
                    disabled={ocupando}
                    onClick={() => handleAcaoSetor(cfg.setor, "emitir")}
                    className={`w-full min-h-11 sm:min-h-10 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 ${
                      cfg.setor === "admin"
                        ? "bg-neutral-900 hover:bg-neutral-800 text-white"
                        : "bg-primary hover:bg-primary/90 text-primary-foreground"
                    }`}
                  >
                    {ocupando ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <QrCode className="w-4 h-4" />
                    )}
                    <span>
                      {cfg.setor === "admin"
                        ? "Ativar e Gerar QR Admin"
                        : "Gerar QR do Setor"}
                    </span>
                  </Button>
                ) : (
                  <>
                    {tokenCache && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() =>
                            setModalQr({ setor: cfg.setor, token: tokenCache, versao })
                          }
                          className="flex-1 min-h-11 sm:min-h-10 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5 text-primary" />
                          <span>Ver / Imprimir</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleCopiarLink(cfg.setor, tokenCache)}
                          className="min-h-11 sm:min-h-10 px-3 text-xs font-bold rounded-xl flex items-center gap-1.5"
                          title="Copiar link completo do QR"
                        >
                          {linkCopiadoSetor === cfg.setor ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{linkCopiadoSetor === cfg.setor ? "Copiado" : "Link"}</span>
                        </Button>
                      </>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      disabled={ocupando}
                      onClick={() => handleAcaoSetor(cfg.setor, "rotacionar")}
                      className="flex-1 min-h-11 sm:min-h-10 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                      title="Invalida o QR atual e cria um novo imediatamente"
                    >
                      {ocupando ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>Regenerar</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={ocupando}
                      onClick={() => handleAcaoSetor(cfg.setor, "revogar")}
                      className="min-h-11 sm:min-h-10 px-3 text-xs font-bold rounded-xl border-red-300 text-destructive hover:bg-red-50 flex items-center gap-1.5"
                      title="Desativa imediatamente o acesso por QR deste setor"
                    >
                      <ShieldOff className="w-3.5 h-3.5" />
                      <span>Desativar</span>
                    </Button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* MODAL DO QR DO SETOR PARA IMPRESSÃO / COMPARTILHAMENTO */}
      <Dialog open={Boolean(modalQr)} onOpenChange={(open) => !open && setModalQr(null)}>
        <DialogContent className="max-w-sm bg-card border-border text-foreground rounded-3xl p-6 shadow-2xl">
          <DialogHeader className="text-center sm:text-center pb-1">
            <DialogTitle className="text-base font-black text-foreground flex items-center justify-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>
                {modalQr?.setor === "cozinha"
                  ? "QR de Acesso — Cozinha (KDS)"
                  : modalQr?.setor === "garcom"
                    ? "QR de Acesso — Salão / Garçom"
                    : "QR de Acesso — Administração"}
              </span>
            </DialogTitle>
          </DialogHeader>

          {modalQr && (
            <div className="space-y-4">
              <div
                id="qr-setor-imprimivel"
                className="bg-white text-neutral-900 border-2 border-neutral-300 rounded-3xl p-5 flex flex-col items-center text-center space-y-3"
              >
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {nomeRestaurante}
                </span>

                <div className="p-3 bg-white border-2 border-neutral-200 rounded-2xl">
                  <QRCodeSVG
                    value={montarUrlQrAcessoSetor(
                      originAtual,
                      modalQr.setor,
                      restauranteId,
                      modalQr.token
                    )}
                    size={180}
                    level="M"
                    includeMargin={false}
                  />
                </div>

                <Badge className="bg-neutral-100 text-neutral-800 border-neutral-300 text-xs font-black">
                  Versão v{modalQr.versao}
                </Badge>

                <p className="text-[11px] font-semibold text-neutral-600 leading-relaxed">
                  {modalQr.setor === "admin"
                    ? "Uso exclusivo do caixa ou gerência. Caso alguém não autorizado fotografe este QR, clique em Regenerar ou Desativar."
                    : "Aponte a câmera do celular ou tablet do setor para abrir a lista nominal e digitar seu PIN pessoal. Regenerar invalida este código imediatamente."}
                </p>
              </div>

              <div className="flex gap-2">
                <Button
                  type="button"
                  onClick={() => handleImprimirCartazQr(modalQr.setor, modalQr.versao)}
                  className="flex-1 h-10 bg-[#1456a0] hover:bg-[#0f4582] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir QR</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleCopiarLink(modalQr.setor, modalQr.token)}
                  className="h-10 px-3 text-xs font-bold rounded-xl flex items-center gap-1.5"
                >
                  {linkCopiadoSetor === modalQr.setor ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{linkCopiadoSetor === modalQr.setor ? "Copiado" : "Copiar Link"}</span>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
