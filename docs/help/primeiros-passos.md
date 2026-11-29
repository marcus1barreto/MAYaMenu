---
id: primeiros-passos
titulo: Primeiros Passos e Configuração da Loja
rotas: /, /admin, /admin/setup, /manual
modulos: cardapioDigital, pedidosMesaKds
palavrasChave: inicio, comecar, cadastrar, loja, configuracoes, tema, logo, uf, municipio, slug, qr code, onboarding
---
# Primeiros Passos no MAYaMenu

O MAYaMenu foi desenhado para colocar seu restaurante no ar em poucos minutos, sem exigir cadastro prévio de ficha técnica ou estoque.

## Sequência recomendada de ativação
1. **Identidade e Configurações (`/admin/setup`):**
   - Defina o nome, cor principal, tema visual, localização (UF e município) e modo de operação (`com_garcom`, `hibrido` ou `balcao`).
   - Configure a **taxa de serviço** (ex.: 10% ou 0%) e, se desejar, ative o **Pix Direto** com sua chave BACEN (sem taxa de intermediação).
2. **Cardápio Digital (`/admin/gerencial`):**
   - Cadastre itens manualmente, importe por JSON ou use o **Importador de Cardápio com IA** a partir de foto ou PDF.
3. **Mesas e QR Codes (`/admin/setup` -> Mesas & QR):**
   - Gere e imprima os QR Codes das mesas (ou balcão). O cliente escaneia e abre o cardápio instantaneamente no navegador, sem instalar aplicativo.
4. **Equipe (`/admin/setup` -> Equipe & Chef):**
   - Cadastre garçons e cozinheiros com PIN pessoal (4 a 6 dígitos) e imprima ou compartilhe o QR de acesso do setor.

## Precisa alterar a URL pública (`slug`) ou dados da conta?
- O endereço público segue o formato `https://mayamenu.com.br/r/seu-slug`.
- Para solicitações de alteração de titularidade, recuperação de conta ou ajustes fora do painel, abra um ticket com um especialista ao final deste atendimento.
