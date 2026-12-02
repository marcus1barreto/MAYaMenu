"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const INTERNAL_PREFIXES = [
  "/admin",
  "/cozinha",
  "/garcom",
  "/superadmin",
  "/financeiro",
  "/painel",
  "/gestao",
  "/estoque",
];

export function AreaVisualMayamenu() {
  const pathname = usePathname();

  useEffect(() => {
    const isInternal = INTERNAL_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );

    document.body.dataset.mayamenuArea = isInternal ? "interno" : "publico";

    return () => {
      delete document.body.dataset.mayamenuArea;
    };
  }, [pathname]);

  return null;
}
