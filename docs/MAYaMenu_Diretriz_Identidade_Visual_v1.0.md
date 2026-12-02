# Diretriz de Identidade Visual MAYaMenu
**Versão:** 1.0 — 02/12/2026  
**Status:** Direção visual aprovada; implantação gradual.

## Princípio
A identidade MAYaMenu deve ser única e reconhecível em toda a experiência: site institucional, autenticação, painel administrativo, cozinha, atendimento, cardápio público, cartões digitais, manuais e materiais de suporte.

A marca deve comunicar tecnologia, acolhimento, confiança e simplicidade. O sistema deve parecer profissional sem ser frio.

## Assinatura visual
- Símbolo: campânula/cloche verde.
- Nome: MAYaMenu, preservando exatamente a grafia da marca.
- Assinatura institucional: **Menu Digital Inteligente**.
- Cor primária inicial: **#087A35**.
- Cor de interação/hover: **#06652D**.
- Fundos: branco e neutros muito claros.
- Texto: grafite de alto contraste.
- Azul: reservado a contextos de acesso e autenticação, quando semanticamente útil; não compete com o verde da marca.

## Regras de aplicação
1. Usar o símbolo oficial em SVG, sem recriar a marca com ícones genéricos em cada tela.
2. Usar tokens globais de cor e tipografia; evitar cores de marca hardcoded em componentes.
3. Verde identifica a marca e ações primárias positivas. Vermelho fica reservado a erros, bloqueios e ações destrutivas.
4. Manter contraste WCAG AA para textos e controles.
5. Preservar hierarquia, espaçamento, foco visível, navegação por teclado e responsividade.
6. Imagens são apoio editorial; títulos, botões, formulários, preços, estados e QR Codes devem continuar sendo elementos reais da interface.
7. QR Codes e códigos de ativação nunca podem ser ilustrados com imagens fictícias em fluxos reais.
8. Não alterar regras de negócio, permissões, dados ou segurança durante uma etapa puramente visual.

## Cartão digital
O cartão de concessão é uma peça oficial de relacionamento e identidade. Um dia será enviado aos assinantes e deverá evoluir para a identidade permanente do estabelecimento. Dados variáveis, identificador, plano, validade e QR Code devem ser renderizados pelo sistema a partir de dados reais; imagens promocionais não são fonte de dados.

## Escopo inicial no Git
- Tema global claro: primária verde MAYaMenu e neutros levemente esverdeados.
- Página inicial: acentos verdes, textos conceituais atualizados e separação entre conhecer o produto e acessar o painel.
- Símbolo vetorial oficial em `public/mayamenu-marca.svg`.

## Implantação por fases
1. Consolidar tokens, marca e página inicial.
2. Padronizar login, recuperação de acesso e suporte.
3. Padronizar painel do proprietário e módulos administrativos.
4. Padronizar cozinha, garçom e demais fluxos operacionais.
5. Padronizar cardápio público, cartões, manuais, e-mails e documentos.
6. Validar visualmente em desktop, tablet e celular; executar testes, build e revisão de acessibilidade.

## Fora do escopo desta etapa
- Alterar fluxo de concessão, ativação ou autenticação.
- Alterar permissões, regras Firestore, Functions, dados ou integrações.
- Publicar em produção.
