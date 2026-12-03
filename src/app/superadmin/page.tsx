import { Suspense } from "react";
import type { Metadata } from "next";
import { SuperAdminView } from "@/components/admin/superadmin-view";
import { TemaUsuarioProvider } from "@/context/tema-context";

export const metadata: Metadata = {
  title: "Gerência Geral MAYaRAnas | SuperAdmin",
  description: "Central de Emissão de Licenças, Concessões e Estabelecimentos",
};

export default function SuperAdminPage() {
  return (
    <div className="mayamenu-interno">
      <Suspense
        fallback={
          <div className="min-h-screen bg-background flex items-center justify-center text-foreground">
            <div className="text-sm font-semibold tracking-wider uppercase text-muted-foreground animate-pulse">
              Carregando Painel SuperAdmin...
            </div>
          </div>
        }
      >
        <TemaUsuarioProvider scope="superadmin">
          <SuperAdminView />
        </TemaUsuarioProvider>
      </Suspense>
    </div>
  );
}
