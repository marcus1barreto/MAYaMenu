import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import { Geist_Mono, Inter } from "next/font/google";
import { SerwistProvider } from "@serwist/turbopack/react";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { UiFeedbackHost } from "@/components/ui/ui-feedback-host";
import { BannerLancamentoContato } from "@/components/suporte/banner-lancamento-contato";
import { AreaVisualMayamenu } from "@/components/ui/area-visual-mayamenu";
import "./globals.css";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const APP_NAME = "MAYaMenu";

export const metadata: Metadata = {
  applicationName: APP_NAME,
  title: {
    default: APP_NAME,
    template: `%s | ${APP_NAME}`,
  },
  description: "Cardápio digital e pedidos na mesa, sem instalação. MAYaRAnas Sistemas.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: APP_NAME,
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="pt-BR"
      className={`${inter.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Suspense fallback={null}>
          <AreaVisualMayamenu />
        </Suspense>
        <Suspense fallback={null}>
          <BannerLancamentoContato />
        </Suspense>
        <OfflineBanner />
        <SerwistProvider swUrl="/serwist/sw.js">{children}</SerwistProvider>
        <UiFeedbackHost />
      </body>
    </html>
  );
}
