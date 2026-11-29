# CIRCULAR INTERNA — Política de Resolução de Imagens e Estratégia de Cache (`MAYaMenu`)

- **Escopo:** Projeto MAYaMenu (`mayaranas-8ad9f` / Firestore `mayamenu-bd` / Firebase Storage / Firebase App Hosting)
- **Data:** 2026-11-29
- **Status:** Diretriz obrigatória para arquitetura, UI e importação de mídia

## Regra Central
1. **Cardápios e Operação (mesa, garçom, KDS/cozinha, administração):** Não trabalharemos com imagens em alta resolução. Usar imagens leves e redimensionadas (ex.: até `800×800 px` em WebP/JPEG comprimido).
2. **Site (`mayamenu.com.br`):** Podem ter melhor qualidade visual.

## Armazenamento e Cache
- **Storage:** Firebase Storage (`mayaranas-8ad9f`) para arquivos; Firestore (`mayamenu-bd`) para metadados e URLs versionadas.
- **Operação (admin, KDS, garçom):** Aproveitar cache HTTP/PWA local e URLs versionadas imutáveis; evitar binários pesados no Firestore.
- **Cliente na mesa:** Confiar no cache HTTP do navegador + CDN com `loading="lazy"` e imagens leves.
