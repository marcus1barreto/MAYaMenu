# MAYaMenu — Reformulação integral da experiência visual
**Versão:** 1.0  
**Data:** 02/12/2026

## Direção de marca
O MAYaMenu passa a ter uma identidade visual única, com duas atmosferas funcionais:
- **Externa — verde:** apresentação pública, descoberta, planos, ajuda e solicitação do cartão.
- **Interna — azul:** administração, gestão, financeiro, equipe, cozinha e operação.
A marca MAYaMenu permanece verde em ambas. O azul identifica o ambiente de trabalho, não uma segunda marca.

## Princípios
1. Fotografia e demonstrações de produto devem explicar o valor do sistema, não apenas decorar.
2. Hierarquia simples: uma mensagem principal, uma ação primária e uma alternativa secundária por seção.
3. Layouts responsivos e acessíveis, com foco visível, contraste e alvos de toque adequados.
4. Não representar QR Codes, concessões, cartões ou estados como funcionais quando forem apenas demonstrações.
5. Preservar semântica dos estados: sucesso, alerta, erro e ações destrutivas mantêm cores próprias.
6. Não alterar autenticação, autorização, concessões, dados ou regras de negócio como parte de uma mudança visual.

## Implementação desta etapa
- Landing pública refeita com hero fotográfico, composição editorial, demonstração do cardápio e cartões distintos de adesão (verde) e acesso (azul).
- Rota `/cartao-de-acesso` alinhada à identidade pública, mantendo a separação entre solicitação, concessão e ativação.
- Tokens CSS para o ambiente interno azul.
- Componente global de contexto visual que identifica rotas operacionais e marca o body como `interno`; as rotas públicas permanecem `publico`.
- O tema interno usa variáveis semânticas para que componentes baseados em tokens acompanhem o azul sem repintar indiscriminadamente alertas e estados.

## Próximas áreas de homologação visual
A aplicação dos tokens semânticos é uma primeira camada. A revisão visual de ponta a ponta deve percorrer:
- autenticação e recuperação de acesso;
- painel principal e navegação lateral;
- cadastros, formulários, tabelas e relatórios;
- financeiro e planos;
- equipe e permissões;
- cozinha/KDS e telas de atendimento;
- cardápio público e experiência do cliente;
- estados vazios, carregamento, erro, sucesso e responsividade.

## Critério de aceite
A identidade será considerada consolidada somente após homologação em desktop e celular de cada área, sem regressão funcional e sem confundir QR de concessão com QR de entrada operacional.
