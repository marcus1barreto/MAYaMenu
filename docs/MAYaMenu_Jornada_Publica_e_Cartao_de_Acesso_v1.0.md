# Jornada de entrada e cartão de acesso MAYaMenu

## Objetivo visual e de experiência
A entrada pública do MAYaMenu deve separar com clareza quem está conhecendo o produto de quem já possui acesso operacional.

## Página inicial
- Apresentação curta e visual do produto.
- Caminho de adesão: **Experimentar MAYaMenu**.
- Caminho de acesso: **Acessar MAYaMenu**.
- Benefícios em uma faixa discreta.
- Não misturar o convite para experimentar com o login.

## Rota explicativa
Rota proposta: `/cartao-de-acesso`.

Explica o fluxo em quatro etapas:
1. Solicitação.
2. Análise e concessão.
3. Emissão e entrega do cartão.
4. Ativação pelo responsável.

A rota não deve afirmar que um e-mail ou formulário já cria uma conta ou restaurante. Solicitação, concessão e ativação são estados diferentes.

## Cartão digital
O cartão é a identidade permanente do estabelecimento no MAYaMenu. A modalidade e a validade refletem a concessão vigente. O código de ativação é temporário e não substitui o identificador permanente.

O QR Code real deve apontar para a rota oficial de ativação e usar token seguro vinculado à concessão. Nunca inserir dados pessoais no QR. A prévia visual do site é explicitamente ilustrativa e não é um QR funcional.

## Limite desta entrega
A rota explica o processo e oferece contato comercial. Ela não implementa ainda um formulário de solicitação conectado ao backend, nem emissão automática, envio do cartão ou QR individual. Esses recursos dependem da implementação do fluxo de concessões e ativação.

## Sistema de cores: ambientes externos e internos

A identidade é única, mas os ambientes têm atmosferas distintas:
- **Verde MAYaMenu:** toda a experiência pública e externa — site institucional, apresentação, planos, solicitação, concessão e cartão digital.
- **Azul operacional:** ambientes autenticados e internos — administração, gestão do estabelecimento, financeiro, equipe, cozinha/KDS e ferramentas operacionais.

O botão de acesso na página pública permanece dentro da linguagem verde externa. A transição para o azul acontece ao entrar no ambiente interno autenticado. O logotipo MAYaMenu mantém sua cor institucional verde em ambos os ambientes. O azul não cria uma segunda marca; identifica o espaço de trabalho.

## Aplicação inicial do azul operacional

A primeira camada de tema azul foi aplicada por escopo ao ambiente do painel administrativo, através de `mayamenu-interno` e dos tokens de tema (primário, foco, sidebar, acento, secundário, bordas e campos). A marca gráfica continua verde.

Esta é a fundação do tema interno. Telas com cores utilitárias explícitas ou temas próprios (por exemplo, estados de sucesso, alertas, cozinha e terminal do garçom) exigem revisão visual específica antes de serem convertidas. Não se deve substituir essas cores em massa, pois elas também comunicam estados funcionais.
