"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Bot,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Mail,
  MessageSquareText,
  Send,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { auth } from "@/lib/firebase";
import type { TenantModulos } from "@/types";
import {
  descreverRotaAtual,
  obterSugestoesContextuais,
  type HelpAskResponse,
  type HelpAssuntoTicket,
  type HelpHistoricoMensagem,
  type HelpTicketResponse,
} from "@/modules/help/help-suggestions";

interface MensagemChatUi extends HelpHistoricoMensagem {
  id: string;
  passosSugeridos?: string[];
  fontes?: Array<{ id: string; titulo: string }>;
  precisaEspecialista?: boolean;
}

export interface EspecialistaAssistenteModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nomeInicial?: string;
  emailInicial?: string;
  restauranteId?: string;
  restauranteNome?: string;
  origem?: string;
  rotaAtual?: string;
  modulosAtivos?: Partial<TenantModulos>;
}

export function EspecialistaAssistenteModal(
  props: EspecialistaAssistenteModalProps
) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-lg w-[95vw] max-h-[90dvh] overflow-y-auto bg-card border-border text-foreground rounded-3xl p-5 sm:p-6 shadow-2xl">
        {props.open ? (
          <EspecialistaAssistenteConteudo
            key={`${props.origem || "modal"}-${props.rotaAtual || "rota"}`}
            {...props}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

// Alias semântico para novos usos no sistema
export const CentralAjudaContextualModal = EspecialistaAssistenteModal;

async function obterTokenOpcional(): Promise<string | null> {
  try {
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.isAnonymous) return null;
    return await currentUser.getIdToken();
  } catch {
    return null;
  }
}

function EspecialistaAssistenteConteudo({
  onOpenChange,
  nomeInicial = "",
  emailInicial = "",
  restauranteId = "",
  restauranteNome = "",
  origem = "",
  rotaAtual,
  modulosAtivos,
}: EspecialistaAssistenteModalProps) {
  const rotaResolvida = useMemo(() => {
    if (rotaAtual && rotaAtual.trim()) return rotaAtual.trim();
    if (typeof window !== "undefined") return window.location.pathname || "/";
    return "/";
  }, [rotaAtual]);

  const nomeTela = useMemo(
    () => descreverRotaAtual(rotaResolvida),
    [rotaResolvida]
  );
  const sugestoes = useMemo(
    () => obterSugestoesContextuais(rotaResolvida),
    [rotaResolvida]
  );

  // Funil obrigatório: começa sempre no Help Contextual com IA (sem formulário aberto frio)
  const [etapa, setEtapa] = useState<"ajuda" | "ticket" | "sucesso">("ajuda");
  const [perguntaInput, setPerguntaInput] = useState("");
  const [consultandoIa, setConsultandoIa] = useState(false);
  const [erroAjuda, setErroAjuda] = useState<string | null>(null);
  const [mensagens, setMensagens] = useState<MensagemChatUi[]>([]);
  const [ultimaRespostaIa, setUltimaRespostaIa] =
    useState<HelpAskResponse | null>(null);

  // Estado do ticket no final do funil ("Falar com Especialista")
  const [nome, setNome] = useState(nomeInicial);
  const [email, setEmail] = useState(emailInicial);
  const [assunto, setAssunto] = useState<HelpAssuntoTicket>("duvida_operacao");
  const [mensagem, setMensagem] = useState("");
  const [website, setWebsite] = useState(""); // Honeypot invisível anti-bot
  const [enviandoTicket, setEnviandoTicket] = useState(false);
  const [erroTicket, setErroTicket] = useState<string | null>(null);
  const [protocolo, setProtocolo] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<
    HelpTicketResponse["emailStatus"] | null
  >(null);
  const fimChatRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (etapa !== "ajuda") return;
    if (mensagens.length === 0 && !consultandoIa) return;
    fimChatRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensagens.length, consultandoIa, etapa]);

  const handleConsultarAjuda = async (perguntaTexto?: string) => {
    const pergunta = (perguntaTexto ?? perguntaInput).trim();
    if (pergunta.length < 3 || consultandoIa) return;

    setErroAjuda(null);
    setPerguntaInput("");

    const msgUsuario: MensagemChatUi = {
      id: `u-${Date.now()}`,
      papel: "usuario",
      texto: pergunta,
    };

    const historicoParaApi: HelpHistoricoMensagem[] = [
      ...mensagens.map((m) => ({ papel: m.papel, texto: m.texto })),
      { papel: "usuario" as const, texto: pergunta },
    ].slice(-6);

    setMensagens((prev) => [...prev, msgUsuario]);
    setConsultandoIa(true);

    try {
      const token = await obterTokenOpcional();
      const res = await fetch("/api/help/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          pergunta,
          rotaAtual: rotaResolvida,
          entidadeId: restauranteId || undefined,
          modulosAtivos,
          historico: historicoParaApi.slice(0, -1),
        }),
      });

      const data = (await res.json()) as HelpAskResponse & { error?: string };
      if (!res.ok) {
        throw new Error(
          data?.error ||
            "Não foi possível consultar o assistente agora. Você pode abrir um chamado abaixo."
        );
      }

      setUltimaRespostaIa(data);
      setMensagens((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          papel: "assistente",
          texto: data.resposta,
          passosSugeridos: data.passosSugeridos,
          fontes: data.fontes,
          precisaEspecialista: data.precisaEspecialista,
        },
      ]);
    } catch (err) {
      const msgErro =
        err instanceof Error
          ? err.message
          : "Falha ao consultar a Central de Ajuda.";
      setErroAjuda(msgErro);
      setUltimaRespostaIa({
        resposta: msgErro,
        passosSugeridos: [],
        precisaEspecialista: true,
        categoriaSugerida: "suporte_tecnico",
        resumoParaTicket: pergunta.slice(0, 220),
        fontes: [],
      });
    } finally {
      setConsultandoIa(false);
    }
  };

  const handleAbrirTicketEspecialista = () => {
    setErroTicket(null);
    if (ultimaRespostaIa?.categoriaSugerida) {
      setAssunto(ultimaRespostaIa.categoriaSugerida);
    }
    if (!mensagem.trim()) {
      const ultimaPergunta = [...mensagens]
        .reverse()
        .find((m) => m.papel === "usuario")?.texto;
      setMensagem(ultimaRespostaIa?.resumoParaTicket || ultimaPergunta || "");
    }
    setEtapa("ticket");
  };

  const handleEnviarTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroTicket(null);

    if (nome.trim().length < 2) {
      setErroTicket("Informe seu nome para podermos retornar.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErroTicket("Informe um e-mail válido para retorno.");
      return;
    }
    if (mensagem.trim().length < 10) {
      setErroTicket(
        "Descreva brevemente sua dúvida ou solicitação (mínimo 10 caracteres)."
      );
      return;
    }

    setEnviandoTicket(true);
    try {
      const token = await obterTokenOpcional();
      const historicoCompacto: HelpHistoricoMensagem[] = mensagens
        .slice(-6)
        .map((m) => ({ papel: m.papel, texto: m.texto }));

      const res = await fetch("/api/help/ticket", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          nome: nome.trim(),
          email: email.trim(),
          assunto,
          mensagem: mensagem.trim(),
          entidadeId: restauranteId || undefined,
          entidadeNome: restauranteNome || undefined,
          rotaAtual: rotaResolvida,
          origem: origem || rotaResolvida,
          modulosAtivos,
          historicoAjuda: historicoCompacto,
          resumoIa: ultimaRespostaIa?.resumoParaTicket || undefined,
          website,
        }),
      });

      const data = (await res.json()) as HelpTicketResponse & {
        error?: string;
      };
      if (!res.ok || !data?.sucesso) {
        throw new Error(
          data?.error ||
            "Não foi possível enviar seu chamado agora. Tente pelo e-mail suporte@mayamenu.com.br."
        );
      }

      setProtocolo(data.chamadoId || "REGISTRADO");
      setEmailStatus(data.emailStatus || "pendente_configuracao");
      setMensagem("");
      setEtapa("sucesso");
    } catch (err) {
      setErroTicket(
        err instanceof Error
          ? err.message
          : "Não foi possível abrir o chamado agora. Escreva para suporte@mayamenu.com.br."
      );
    } finally {
      setEnviandoTicket(false);
    }
  };

  const podeEscalarParaEspecialista =
    mensagens.some((m) => m.papel === "assistente") || Boolean(erroAjuda);
  const destacarEspecialista = Boolean(ultimaRespostaIa?.precisaEspecialista);

  return (
    <>
      <DialogHeader className="pr-10">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm shrink-0">
            {etapa === "ajuda" ? (
              <Bot className="w-5 h-5" />
            ) : etapa === "ticket" ? (
              <MessageSquareText className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <DialogTitle className="text-base sm:text-lg font-black">
              {etapa === "ajuda"
                ? "Central de Ajuda Contextual"
                : etapa === "ticket"
                  ? "Falar com Especialista"
                  : "Chamado Registrado"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {etapa === "ajuda"
                ? "Autoatendimento imediato com IA baseado na tela atual e na documentação oficial."
                : etapa === "ticket"
                  ? "Seu chamado vai com o contexto desta tela e retorna no seu e-mail."
                  : "Recebemos sua solicitação com o contexto do atendimento."}
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>

      {etapa === "ajuda" && (
        <div className="space-y-3.5 pt-2">
          {/* Contexto ativo detectado */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Badge
              variant="secondary"
              className="font-semibold text-xs gap-1"
            >
              <HelpCircle className="w-3 h-3 text-primary" />
              Tela: {nomeTela}
            </Badge>
            {restauranteNome ? (
              <Badge variant="outline" className="font-semibold text-xs">
                {restauranteNome}
              </Badge>
            ) : null}
          </div>

          {/* Sugestões rápidas da tela atual (antes da primeira pergunta) */}
          {mensagens.length === 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span>Atalhos rápidos para esta tela</span>
              </div>
              <div className="space-y-1.5">
                {sugestoes.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={consultandoIa}
                    onClick={() => void handleConsultarAjuda(item.pergunta)}
                    className="w-full text-left px-3.5 py-2.5 rounded-2xl border border-border bg-muted/40 hover:bg-muted text-xs sm:text-sm font-semibold text-foreground transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {item.pergunta}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* Conversa contextual */
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {mensagens.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.papel === "usuario"
                      ? "ml-8 rounded-2xl rounded-tr-sm bg-primary text-primary-foreground px-3.5 py-2.5 text-xs sm:text-sm font-medium"
                      : "mr-4 rounded-2xl rounded-tl-sm border border-border bg-muted/40 px-3.5 py-3 text-xs sm:text-sm text-foreground space-y-2"
                  }
                >
                  <p className="whitespace-pre-wrap leading-relaxed">
                    {msg.texto}
                  </p>
                  {msg.passosSugeridos && msg.passosSugeridos.length > 0 ? (
                    <ol className="list-decimal list-inside space-y-1 text-xs text-muted-foreground pt-1 border-t border-border/60">
                      {msg.passosSugeridos.map((passo, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {passo}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {msg.fontes && msg.fontes.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      <BookOpen className="w-3 h-3 text-muted-foreground shrink-0" />
                      {msg.fontes.map((f) => (
                        <span
                          key={f.id}
                          className="text-xs font-semibold px-2 py-0.5 rounded-full bg-background border border-border text-muted-foreground"
                        >
                          {f.titulo}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}

              {consultandoIa ? (
                <div className="mr-4 rounded-2xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                  <span>Consultando a documentação oficial do MAYaMenu...</span>
                </div>
              ) : null}
              <div ref={fimChatRef} />
            </div>
          )}

          {erroAjuda ? (
            <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 text-xs font-medium">
              {erroAjuda}
            </div>
          ) : null}

          {/* Campo de pergunta livre para a IA */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleConsultarAjuda();
            }}
            className="flex items-center gap-2"
          >
            <Input
              aria-label="Digite sua dúvida sobre o MAYaMenu"
              value={perguntaInput}
              onChange={(e) => setPerguntaInput(e.target.value)}
              maxLength={800}
              disabled={consultandoIa}
              placeholder="Digite sua dúvida sobre o MAYaMenu..."
              className="rounded-xl min-h-11 sm:min-h-10 text-base sm:text-sm"
            />
            <Button
              type="submit"
              disabled={consultandoIa || perguntaInput.trim().length < 3}
              aria-label="Enviar pergunta para a Central de Ajuda"
              className="min-h-11 sm:min-h-10 px-4 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs shrink-0 flex items-center gap-1.5"
            >
              {consultandoIa ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Perguntar</span>
            </Button>
          </form>

          {/* Final do funil: Falar com Especialista só libera após consultar o Help Contextual */}
          {podeEscalarParaEspecialista ? (
            <div
              className={`pt-3 border-t border-border rounded-2xl p-3 space-y-2 ${
                destacarEspecialista
                  ? "bg-primary/5 border border-primary/20"
                  : "bg-muted/20"
              }`}
            >
              <p className="text-xs text-muted-foreground leading-relaxed">
                {destacarEspecialista
                  ? "Essa solicitação parece exigir atendimento humano ou comercial. Abra um chamado por e-mail com o contexto desta conversa."
                  : "Isso não resolveu totalmente? Você pode escalar para um especialista abrindo um chamado por e-mail."}
              </p>
              <Button
                type="button"
                variant={destacarEspecialista ? "default" : "outline"}
                onClick={handleAbrirTicketEspecialista}
                className={
                  destacarEspecialista
                    ? "w-full min-h-11 sm:min-h-10 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs flex items-center justify-center gap-2"
                    : "w-full min-h-11 sm:min-h-10 rounded-xl font-bold text-xs flex items-center justify-center gap-2"
                }
              >
                <Mail className="w-4 h-4" />
                <span>Falar com Especialista (Abrir Chamado por E-mail)</span>
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground text-center pt-1">
              Escolha um atalho acima ou faça sua pergunta para respostas imediatas. Caso precise de atendimento humano, a abertura de chamado por e-mail aparece logo em seguida.
            </p>
          )}
        </div>
      )}

      {etapa === "ticket" && (
        <form onSubmit={handleEnviarTicket} className="space-y-3.5 pt-2">
          <button
            type="button"
            onClick={() => setEtapa("ajuda")}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar para a Ajuda Contextual</span>
          </button>

          {/* Resumo automático do contexto anexado ao chamado */}
          <div className="p-3 rounded-2xl bg-muted/40 border border-border text-xs text-muted-foreground space-y-1">
            <div className="font-bold text-foreground">
              Contexto anexado automaticamente ao chamado:
            </div>
            <div>
              Tela: <strong className="text-foreground">{nomeTela}</strong>
            </div>
            {restauranteNome ? (
              <div>
                Estabelecimento:{" "}
                <strong className="text-foreground">{restauranteNome}</strong>
              </div>
            ) : null}
            {ultimaRespostaIa?.resumoParaTicket ? (
              <div>
                Resumo IA:{" "}
                <span className="text-foreground">
                  {ultimaRespostaIa.resumoParaTicket}
                </span>
              </div>
            ) : null}
          </div>

          {erroTicket && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 text-xs font-medium">
              {erroTicket}
            </div>
          )}

          {/* Campo Honeypot invisível para bloquear spam automatizado */}
          <div className="hidden" aria-hidden="true">
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              name="website"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground">
                Seu nome *
              </label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Ana Paula"
                required
                className="rounded-xl h-10 text-base sm:text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground">
                E-mail para retorno *
              </label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@restaurante.com.br"
                required
                className="rounded-xl h-10 text-base sm:text-sm"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-foreground">
              Assunto do chamado
            </label>
            <select
              value={assunto}
              onChange={(e) =>
                setAssunto(e.target.value as HelpAssuntoTicket)
              }
              className="w-full h-10 rounded-xl border border-input bg-background px-3 text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="duvida_operacao">
                Operação (Cardápio, KDS, Equipe, Mesas)
              </option>
              <option value="duvida_planos">
                Plano Gratuito, Plano Pro e Mesas Extras
              </option>
              <option value="comercial_pro">
                Comercial, Múltiplas Lojas ou Parceria B2B
              </option>
              <option value="suporte_tecnico">
                Suporte Técnico / Impressora / Conta
              </option>
              <option value="sugestao_lancamento">
                Sugestão ou Feedback do Produto
              </option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-foreground">
              Detalhes da solicitação *
            </label>
            <textarea
              rows={4}
              value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
              placeholder="Descreva o que aconteceu ou o que precisa. O histórico da conversa com a IA já segue junto."
              required
              className="w-full rounded-xl border border-input bg-background p-3 text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-y"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <span className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 shrink-0 text-primary" />
              Retorno enviado para seu e-mail
            </span>

            <Button
              type="submit"
              disabled={enviandoTicket}
              className="min-h-11 sm:min-h-10 px-5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs flex items-center gap-2"
            >
              {enviandoTicket ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>
                {enviandoTicket ? "Enviando chamado..." : "Abrir Chamado por E-mail"}
              </span>
            </Button>
          </div>
        </form>
      )}

      {etapa === "sucesso" && (
        <div className="py-5 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-black text-foreground">
              Chamado aberto com sucesso!
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
              {emailStatus === "enviado"
                ? `Enviamos seu chamado por e-mail para nossa equipe especialista e uma confirmação para ${email}.`
                : `Registramos seu chamado no histórico de suporte. Nossa equipe responderá para ${email} em breve.`}
            </p>
            {protocolo && (
              <Badge variant="outline" className="mt-2 font-mono text-xs">
                Protocolo: {protocolo}
              </Badge>
            )}
          </div>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="min-h-11 sm:min-h-10 px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs"
          >
            Fechar
          </Button>
        </div>
      )}
    </>
  );
}
