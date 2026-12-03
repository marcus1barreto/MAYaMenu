"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Building2,
  KeyRound,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { buscarPatrocinadorPorChave } from "@/lib/b2b-service";
import type { PatrocinadorB2B } from "@/types/b2b";

interface B2BLoginProps {
  onAutenticado: (patrocinador: PatrocinadorB2B) => void;
}

export function B2BLogin({ onAutenticado }: B2BLoginProps) {
  const [chave, setChave] = useState("");
  const [processando, setProcessando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    const chaveLimpa = chave.trim().toUpperCase();

    if (!chaveLimpa) {
      setErro("Informe sua Chave de Acesso B2B corporativa.");
      return;
    }

    setProcessando(true);
    try {
      const patrocinador = await buscarPatrocinadorPorChave(chaveLimpa);

      if (!patrocinador) {
        setErro("Chave inválida, desatualizada ou sem autorização. Solicite uma credencial atualizada à administração MAYaMenu.");
        return;
      }

      // A sessão custom-token é mantida pelo Firebase Auth isolado; não persistir a chave bruta.
      onAutenticado(patrocinador);
    } catch (err: any) {
      console.error("Erro no login B2B:", err);
      setErro(err?.message || "Falha na conexão com o portal corporativo.");
    } finally {
      setProcessando(false);
    }
  };

  return (
    <div className="relative w-full max-w-lg mx-auto p-6 sm:p-10 bg-white border border-neutral-200/80 rounded-3xl shadow-xl text-neutral-900 overflow-hidden">
      {/* CABEÇALHO */}
      <div className="relative text-center space-y-2 mb-8">
        <div className="inline-flex p-3.5 bg-emerald-50 border border-emerald-100 rounded-2xl text-[#087A35] mb-2 shadow-xs">
          <Building2 className="w-7 h-7" />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#06652D] border border-emerald-200">
            MAYaMenu Enterprise
          </span>
          <span className="text-xs uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
            B2B Trade Marketing
          </span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-neutral-950">
          Portal de Patrocinadores
        </h2>
        <p className="text-xs text-neutral-500 max-w-sm mx-auto leading-relaxed">
          Gerenciamento de lotes de licenças, catálogo oficial de produtos da marca e métricas de distribuição em restaurantes parceiros.
        </p>
      </div>

      {erro && (
        <div className="relative mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600" />
          <span>{erro}</span>
        </div>
      )}

      {/* FORMULÁRIO DE LOGIN POR CHAVE DE CONTRATO */}
      <form onSubmit={handleSubmit} className="relative space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold uppercase tracking-wider text-neutral-700 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-neutral-400" />
            Chave de Acesso B2B (Token de Contrato)
          </label>
          <Input
            type="text"
            value={chave}
            onChange={(e) => setChave(e.target.value)}
            placeholder="SPN-XXXXXXXXXXXXXXXXXXXXXXXXXX"
            required
            className="bg-neutral-50 border-neutral-200 text-neutral-900 placeholder:text-neutral-400 focus:bg-white focus:border-[#087A35] focus:ring-1 focus:ring-[#087A35] rounded-xl h-12 uppercase tracking-wider font-mono text-sm"
          />
        </div>

        <Button
          type="submit"
          disabled={processando}
          className="w-full h-12 bg-[#087A35] hover:bg-[#06652D] text-white font-black rounded-xl shadow-xs shadow-emerald-900/20 transition-all flex items-center justify-center gap-2 text-sm active:scale-95"
        >
          <span>{processando ? "Validando Chave..." : "Entrar no Painel B2B"}</span>
          <ArrowRight className="w-4 h-4" />
        </Button>

        <p className="text-center text-[11px] text-neutral-500 pt-1">
          Parcerias comerciais B2B:{" "}
          <a
            href="mailto:comercial@mayamenu.com.br?subject=Parceria%20B2B%20MAYaMenu"
            className="font-semibold text-[#087A35] hover:underline"
          >
            comercial@mayamenu.com.br
          </a>
        </p>
      </form>
    </div>
  );
}

