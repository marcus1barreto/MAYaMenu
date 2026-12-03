# Relatório Atual: Contratação de Planos e Acesso aos Serviços — MAYaMenu

> **Data:** 03/12/2026  
> **Base de análise:** Código-fonte atual do repositório (`main`, incluindo landing pública, fluxo `/cartao-de-acesso`, `/precos`, `/admin`, `/ativar/[codigo]`, `/garcom`, `/cozinha`, `/r/[slug]` e Cloud Functions de cobrança).

---

## 1. Visão Geral da Jornada Atual

Hoje existem **3 portas de entrada** para um estabelecimento começar a usar o MAYaMenu, que convergem para a criação da conta no Firebase Auth + instância do restaurante no Firestore, seguida pela contratação pré-paga dentro do próprio painel (`/admin`):

```mermaid
flowchart TD
  A["Home (/) ou Planos (/precos)"] --> B["Cartão de Acesso (/cartao-de-acesso)"]
  A --> C["Acesso ao Painel (/admin)"]
  B --> D["Contato comercial via e-mail (mailto:)"]
  D --> E["SuperAdmin gera licença / link de ativação (/ativar/[codigo])"]
  E --> F["Ativação com queima atômica da licença + criação da conta"]
  C --> G["Aba Começar Avaliação em /admin (TRIAL_30D ou Voucher B2B)"]
  G --> H["Cartão de Concessão Digital (Modal) + Entrada no Painel"]
  F --> I["Painel Administrativo (/admin)"]
  H --> I
  I --> J["Contratação / Upgrade no Modal de Planos (Mercado Pago pré-pago)"]
  I --> K["Acesso Operacional: Salão, Garçom, Cozinha, Cardápio /r/[slug]"]
```

---

## 2. Como o Cliente Inicia o Acesso (3 Caminhos Atuais)

### Caminho A — Solicitação via Cartão de Acesso (`/cartao-de-acesso`)
- **Origem:** Botão **"Experimentar MAYaMenu"** na home (`src/app/page.tsx`) ou **"Solicitar cartão de acesso"** em `src/app/precos/page.tsx`.
- **Como funciona hoje:** A página `src/app/cartao-de-acesso/page.tsx` explica as 4 etapas (*Solicitação → Análise → Emissão do Cartão → Ativação*) e direciona o interesse para um contato via e-mail (`mailto:comercial@mayamenu.com.br`).
- **Observação importante:** Ainda não existe formulário self-service de solicitação gravando em coleção dedicada no backend; a solicitação hoje é atendida manualmente pela equipe comercial/SuperAdmin, que emite uma licença e envia o link `/ativar/[codigo]`.

### Caminho B — Ativação por Link / Código de Licença (`/ativar/[codigo]`)
- **Origem:** Link oficial emitido pelo SuperAdmin (`/superadmin`).
- **Como funciona hoje** (`src/app/ativar/[codigo]/page.tsx`):
  1. Valida a licença (`validarLicencaParaAtivacao`).
  2. O responsável informa **nome do estabelecimento**, **slug da URL pública** (`/r/<slug>`), **modo operacional** (`hibrido`, `com_garcom` ou `balcao`), **e-mail** e **senha** (mín. 6 caracteres).
  3. Ao confirmar, cria o usuário, realiza a queima atômica da licença no backend e redireciona direto para `/admin`.

### Caminho C — Cadastro Direto em Avaliação Gratuita ou Voucher B2B (`/admin`)
- **Origem:** Botão **"Acessar MAYaMenu"** na home, em `/precos` ou via link de patrocínio `/admin?voucher=CODIGO`.
- **Como funciona hoje** (`src/components/admin/admin-login-form.tsx`):
  1. Na aba de cadastro do formulário de login administrativo, o cliente informa nome do estabelecimento, WhatsApp, e-mail, senha, aceite dos Termos/Privacidade e (opcionalmente) um **voucher de patrocínio B2B**.
  2. Sem voucher, o sistema usa o código interno `TRIAL_30D`, iniciando uma **Avaliação Pro gratuita de 30 dias** (sem cartão de crédito e sem cobrança automática).
  3. Com voucher B2B válido (`validarVoucherPatrocinio`), a conta nasce como **Plano Pro Patrocinado**.
  4. Logo após o cadastro, é exibido o **Cartão de Concessão Digital** (`src/components/admin/cartao-concessao-modal.tsx`) com QR Code do cardápio (`/r/<slug>?mesa=1`), chave/status, opção de envio por WhatsApp, ajuste rápido de modo do salão e botão para entrar no painel.

---

## 3. Como o Cliente Contrata ou Renova os Planos

A contratação paga acontece **exclusivamente dentro do painel administrativo (`/admin`)**, através do modal de planos (`modalProAberto` em `src/components/admin/admin-dashboard.tsx`), sem renovação automática:

| Modalidade | Valor | Vigência / Cobrança | O que libera |
| :--- | :--- | :--- | :--- |
| **Avaliação Gratuita (`trial`)** | **R$ 0,00** | 30 dias corridos (expira sem cobrança automática) | Todos os recursos do **Pro** (salão, mesas, garçom, KDS, Pix, impressão). |
| **Essencial (`essencial_mensal_2026`)** | **R$ 39,90 / mês** | Mensal pré-pago, sem renovação automática | Somente **cardápio digital PWA** (`/r/[slug]`), categorias/itens ilimitados, WhatsApp e painel gerencial (`/admin/gerencial`). **Sem** mesas, pedidos, garçom ou KDS (`maxMesas = 0`). |
| **Pro (`pro_mensal_2026`)** | **R$ 119,90 / mês** | Mensal pré-pago, sem renovação automática | Tudo do Essencial + até **20 mesas**, Salão ao Vivo (`/admin/operacao`), Terminal do Garçom (`/garcom`), KDS Cozinha (`/cozinha`), Pix dinâmico, impressão térmica USB, relatórios e elegibilidade a patrocínio B2B. |
| **Pro Patrocinado (B2B)** | Custeado pelo patrocinador | Conforme vigência do lote/patrocínio | Libera nível **Pro** enquanto `patrocinio.ativo === true` e não expirado. |
| **Acesso Expirado (`trial_expired`)** | — | Após fim dos 30 dias ou vencimento de assinatura pré-paga | Bloqueia módulos operacionais (`/admin/operacao`, `/admin/setup`, `/garcom`, `/cozinha`) e mantém acesso restrito ao `/admin/gerencial` com banner para contratar Essencial ou Pro. |

### Fluxo Técnico do Pagamento (Mercado Pago)
1. O proprietário abre o modal **"Ver planos" / "Escolher plano"** no topo do `/admin` e seleciona **Essencial (R$ 39,90)** ou **Pro (R$ 119,90)**.
2. O frontend chama a Cloud Function `criarPreferenciaProBackend` via `src/lib/mercadopago-service.ts` (nenhum Access Token ou escrita financeira roda no navegador).
3. O backend cria uma tentativa (`attemptId`) e devolve a URL de checkout (`initPoint`) do Mercado Pago.
4. No retorno do pagamento, o painel chama `confirmarPagamentoProBackend({ attemptId, paymentId })`, que valida o pagamento de forma idempotente no backend e grava/atualiza `assinatura` com `status: "ativa"` e `dataExpiracao` futura.
5. A precedência de verificação de plano em `src/lib/licenca-limites.ts` segue rigorosamente:
   1. Override explícito do SuperAdmin (`planoAdminOverride`)
   2. Assinatura Pro/Enterprise vigente (`assinaturaComercialVigente`)
   3. Patrocínio B2B vigente (`patrocinio`)
   4. Assinatura Essencial vigente
   5. Janela de avaliação de 30 dias (`trialFimEm`)
   6. Fallback legado (somente quando não houve assinatura pré-paga vencida)

---

## 4. Como o Cliente e a Equipe Acessam os Serviços

| Serviço / Rota | Quem acessa | Forma de autenticação | Regra de plano |
| :--- | :--- | :--- | :--- |
| **Cardápio Público (`/r/[slug]`)** | Cliente final na mesa ou link | Público (sem login; sessão anônima/mesa quando escaneia QR da mesa) | Disponível em **todos** os planos (no Essencial atua como vitrine/WhatsApp; no Pro/Trial permite pedidos na mesa). |
| **Painel Admin — Operação (`/admin/operacao`)** | Proprietário ou Gerente (QR Admin) | E-mail/senha (Firebase Auth) ou QR de Setor (`admin`) | Exige **Trial, Pro ou Legacy**. Em `essencial` / `trial_expired`, redireciona para `/admin/gerencial`. |
| **Painel Admin — Gerencial (`/admin/gerencial`)** | Proprietário ou Gerente (QR Admin) | E-mail/senha ou QR de Setor (`admin`) | Liberado em **todos** os estados (inclui gestão de cardápio e contratação de planos). |
| **Painel Admin — Setup (`/admin/setup`)** | Somente Proprietário | E-mail/senha (bloqueado para QR Admin) | Exige **Trial, Pro ou Legacy** para operação; Pix, equipe, QRs de setor e assinatura. |
| **Terminal do Garçom (`/garcom`)** | Garçons / Proprietário | QR de Setor (`garcom`) + **PIN / Crachá** (`PinLockGuard`) ou login do proprietário | Exige **Trial, Pro ou Legacy** (bloqueado em `essencial` / `trial_expired`). |
| **KDS Cozinha (`/cozinha`)** | Cozinha / Proprietário | QR de Setor (`cozinha`) + **PIN / Crachá** ou entrada direta do proprietário | Exige **Trial, Pro ou Legacy** (bloqueado em `essencial` / `trial_expired`). |
| **Espaço do Chef / Receitas (`/cozinha/receitas`)** | Chef / Cozinha / Proprietário | QR de Setor (`cozinha`) + PIN ou proprietário | Acompanha o acesso operacional da cozinha. |
| **Portal de Parceiros B2B (`/parceiros`)** | Patrocinadores | Chave de acesso de patrocinador | Independente do plano do restaurante. |
| **SuperAdmin (`/superadmin` e `/hq`)** | Equipe MAYaRAnas | E-mail/senha + claim `superadmin === true` + session cookie | Gestão global de licenças, concessões, restaurantes e diagnóstico. |

---

## 5. Pontos de Atenção Identificados no Fluxo Atual

1. **Coexistência de dois modelos de entrada:** Hoje o botão público *"Experimentar MAYaMenu"* leva para `/cartao-de-acesso` (que orienta contato por `mailto:` para emissão controlada de cartão), **mas** quem clica em *"Acessar MAYaMenu"* (`/admin`) ainda encontra a aba de autocadastro imediato (`TRIAL_30D`). Se o objetivo estratégico for centralizar toda nova entrada em *Solicitação → Concessão → Cartão com QR Code → Ativação*, essa dualidade será o próximo ponto natural de unificação.
2. **Contratação apenas pós-login:** Os botões de planos em `/precos` (*"Escolher Essencial no painel"* e *"Escolher Pro no painel"*) sempre levam para `/admin`, pois o checkout Mercado Pago exige um `restauranteId` autenticado.
3. **Modelo estritamente pré-pago:** Não há recorrência automática; ao vencer o período, o estabelecimento precisa acionar novo checkout no modal de planos em `/admin` para renovar a `dataExpiracao`.
