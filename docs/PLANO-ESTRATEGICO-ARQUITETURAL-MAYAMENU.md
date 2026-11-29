# Plano Estratégico, Arquitetural e Funcional — MAYaMenu

**Subtítulo:** Consolidação Pós-Marco de Integração Híbrida (Firebase + Azure), Matriz de Decisão e Roadmap Modular

* **Ecossistema:** MAYaMenu (`mayaranas-8ad9f` / Firestore `mayamenu-bd` / Firebase App Hosting + Storage)
* **Camada de Inteligência:** Microsoft Azure (`rg-mayamenu-prod` em `East US` — `di-mayamenu-prod` + `aoai-mayamenu-prod` / `gpt-4.1-mini`)
* **Data do Marco:** 29 de novembro de 2026
* **Status:** Em Produção (Importador de Cardápios com IA validado em `/admin/gerencial`)

## 1. De Onde Viemos, Onde Estamos e Para Onde Vamos

### 1.1. De onde viemos (A Fase Monolítica de Core Transacional)

Nascemos com o propósito claro de resolver a operação de salão e atendimento para bares e restaurantes no modelo comercial enxuto de **R\$ 8,00/mesa/mês**, priorizando:

* Velocidade de abertura na mesa via QR Code e resiliência offline (*IndexedDB* / *Maya Sync-QR*).
* Fluxo transacional direto entre mesa, garçom, KDS (cozinha) e painel administrativo no Firebase Blaze (`mayaranas-8ad9f` / banco `mayamenu-bd`).
* **O gargalo identificado na prática:** A fricção de *onboarding* comercial e suporte manual. Cadastrar manualmente dezenas ou centenas de pratos, categorias, descrições e preços travava a ativação rápida de novos estabelecimentos, enquanto o contato direto aberto (*"Fale com o especialista"*) gerava interrupções para dúvidas operacionais simples.

### 1.2. Onde estamos (O Marco de 28–29/11/2026: Arquitetura Híbrida Validada)

Damos um salto estrutural ao integrar o **Microsoft Azure** (via créditos do *Azure for Startups*) como cérebro especializado de documentos e linguagem, mantendo o **Firebase Blaze** como espinha dorsal transacional e de mídia:

* **Pipeline ativo em produção (`/admin/gerencial`):** Foto ou PDF de cardápio $\rightarrow$ leitura estruturada de layout no **Azure Document Intelligence** (`di-mayamenu-prod`) $\rightarrow$ normalização semântica em JSON com **Microsoft Foundry / Azure OpenAI** (`aoai-mayamenu-prod`, deployment `gpt-4.1-mini`) $\rightarrow$ revisão humana obrigatória com controle de cota diária $\rightarrow$ gravação em lote no Firestore (`mayamenu-bd`).
* **Segurança e governança:** Endpoints blindados, zero chaves de serviço no repositório e secrets gerenciados no Google Cloud Secret Manager vinculados ao Firebase App Hosting.

### 1.3. Para onde queremos e podemos ir (A Plataforma Modular de Inteligência Gastronômica)

Com a fundação híbrida provada em produção, o **MAYaMenu** deixa de ser apenas um "cardápio digital com KDS" e passa a ter base técnica para evoluir em **camadas modulares ativáveis por perfil**, sem perder a simplicidade de entrada para o pequeno restaurante:

1. **Curto Prazo (Tração Comercial B2B & Autoatendimento):** Reduzir a zero o atrito de cadastro de cardápio e imagens leves, além de filtrar o suporte com **Help Contextual por IA**, deixando *"Fale com o especialista"* apenas no final do funil via ticket por e-mail.
2. **Médio Prazo (Profundidade Operacional — P&D na Cozinha):** Transformar receitas em fichas técnicas vivas (**Laboratório do Chef**), habilitando opcionalmente estimativa nutricional, alergênicos e baixa de estoque.
3. **Longo Prazo (Expansão de Mercado & Inteligência Regional):** Derivar perfis verticais (**Fit/Funcional**, **Vegano**, **MAYaMenu Home**) e alimentar uma base estatística anônima (**GeralData**) capaz de gerar inteligência de consumo regional para restaurantes e parceiros fornecedores.

## 2. Parecer Multidisciplinar (Síntese dos Especialistas)

Para evitar que boas ideias virem dívida técnica ou ralo financeiro, consolidamos o filtro de cinco frentes de engenharia e negócio:

| Perspectiva | Diagnóstico e Regra de Ouro |
| :--- | :--- |
| **Arquitetura de Nuvem & FinOps** | **Nunca migrar o core transacional do Firebase para o Azure.** O Firestore + App Hosting garantem baixa latência e offline no salão. O Azure deve atuar exclusivamente em eventos discretos de IA/OCR (cobertos pelos créditos de startup), com cache e cotas rígidas. |
| **Engenharia de Mídia & Performance** | **Circular de Imagens:** Cardápios e operação **nunca** usam alta resolução (máximo `800×800 px` em WebP/JPEG comprimido, \~100–140 KB no Firebase Storage com `Cache-Control` imutável). Alta resolução fica restrita ao site institucional. Equipamentos fixos da operação (KDS, garçom, admin) usam pré-cache local (*Service Worker / Cache Storage*). |
| **Produto, Suporte & UX Gastronômica** | **Modularidade absoluta (*Feature Flags*) + Funil de Help:** Um restaurante pequeno precisa operar em 15 minutos sem cadastrar 1 grama de insumo. Ficha técnica, nutrição e estoque são desligados por padrão. No suporte, elimina-se o contato direto frio: a IA resolve dúvidas operacionais e só libera *"Fale com o especialista"* como etapa final gerando ticket estruturado por e-mail. |
| **Engenharia de Dados & IA** | **IA estrutura; código calcula.** O `gpt-4.1-mini` extrai ingredientes e normaliza taxonomia (`categoriaCanonica`, `insumoCanonico`), mas cálculos nutricionais (TACO/TBCA) e baixas de estoque devem ser **100% determinísticos** no backend para eliminar alucinação matemática. |
| **Privacidade, LGPD & Negócios** | **Zero-Attribution Data Pool (GeralData):** Dados de inteligência regional já nascem sem `tenantId`, CNPJ ou endereço exato na ingestão, protegidos por trava de $k$-anonimato ($K \ge 5$ fontes distintas) na leitura. |

## 3. Matriz de Decisão: O Que Fazer Hoje, O Que Programar e O Que Jogar no Lixo Digital

### 3.1. FAZER HOJE (Sprint Imediata — Estabilização, Imagens Leves e Funil de Help)

Foco exclusivo em polir o que já está no ar, eliminar atritos manuais do *onboarding* e substituir o contato aberto atual por autoatendimento guiado:

1. **Ajustes pós-validação do Importador IA (`src/lib/menu-ai-importer.ts`):**
   * Direcionar adicionais/complementos sem preço separado apenas para `observacao` / `alerta` em `pt-BR`, sanitizando moedas inválidas e termos fora do contexto do cardápio.
   * Evidenciar visualmente itens importados com `price === 0` no gerencial (`/admin/gerencial`) para impedir publicação acidental sem preço, separando claramente *preço pendente* de *status de disponibilidade*.

2. **Pipeline de Imagens Leves Sem Link Quebrado:**
   * Implementar compressão automática no navegador antes do upload para o Firebase Storage (`<= 800 px`, WebP/JPEG \~120 KB, URLs versionadas imutáveis).
   * Criar a **Biblioteca Base da MAYaMenu** (acervo próprio compartilhado por referência para itens clássicos/bebidas), mantendo o upload manual da foto real do prato como prioridade.

3. **Cache *Client-Side* nos Equipamentos da Operação:**
   * Ativar pré-cache leve em *Service Worker / Cache Storage* nos painéis operacionais (`/admin`, `/kds`, `/garcom`) para as fotos otimizadas do cardápio ativo, com limpeza automática de versões antigas — zerando tráfego repetido (*egress*) no Firebase Storage.

4. **Help Contextual com IA + Substituição do Contato Direto por Ticket via E-mail:**
   * **Eliminar o formato atual de contato aberto** como entrada direta.
   * Criar a base oficial de conhecimento versionada no repositório (`docs/help/*.md`) e expor o assistente contextual (`/api/help/ask` usando `gpt-4.1-mini` no `aoai-mayamenu-prod`), ancorado na tela atual do usuário e nos módulos ativos (`TenantModulos`), sem necessidade de banco vetorial pago.
   * **Final do funil ("Fale com o Especialista"):** Quando a dúvida não for resolvida pelo autoatendimento ou exigir intervenção humana/comercial, o fluxo coleta contexto estruturado (estabelecimento, tela/rota, resumo do problema) e **gera automaticamente um ticket enviado por e-mail**, mantendo histórico registrado no `mayamenu-bd`.

5. **Semente Silenciosa de Dados (Zero Custo Extra):**
   * Garantir que o cadastro do tenant registre `uf` e `municipio` padronizados e que o `gpt-4.1-mini` já preencha um campo interno `categoriaCanonica` nos itens importados. Isso prepara o terreno da futura inteligência regional sem criar nenhuma tela extra agora.

### 3.2. PROGRAMAR PARA AS PRÓXIMAS TAREFAS (Roadmap Modular em Fases)

Cada bloco abaixo deve ser construído como módulo isolado em `src/modules/...`, controlado por *feature flags* em `tenants/{tenantId}.modulos`:

#### Fase 2 — O "Laboratório do Chef" (P&D de Cozinha e Receitas)

* **Ingestão de Receitas:** Reaproveitar o pipeline `di-mayamenu-prod` + `gpt-4.1-mini` para ler fotos/PDFs de receitas e cadernos técnicos, salvando-os como rascunhos (`status: "rascunho" | "em_teste" | "pronta"`), isolados do cardápio público.
* **Versionamento e Histórico de P&D:** Registrar cada alteração relevante de receita ou prato (data, autor, ajuste de gramatura, troca de insumo, teste de preço e motivo), permitindo comparar versões e restaurar padrões.
* **Promoção para o Cardápio:** Botão explícito para converter uma receita `"pronta"` em item ativo do cardápio com categoria e preço definidos.

#### Fase 3 — Inteligência Nutricional, Alergênicos e Perfis Verticais

* **Cálculo Nutricional Determinístico:** Cruzar os ingredientes normalizados da ficha técnica com uma tabela de referência nutricional (TACO/TBCA) armazenada no `mayamenu-bd`, exibindo calorias, macros e alertas de alergênicos (glúten, lactose, castanhas, frutos do mar) sob o selo de *estimativa calculada pela ficha técnica*.
* **Presets Verticais B2B:** Empacotar configurações de exibição para **MAYaMenu Fit/Funcional** (macros e peso líquido em destaque) e **MAYaMenu Vegano/Restrições** (rastreabilidade de ingredientes e traços).

#### Fase 4 — Centro de Controle de Estoque Opcional & Copiloto Operacional

* **Baixa Automática de Estoque:** Quando ativado no tenant, escutar o evento de pedido concluído no KDS e deduzir os insumos da ficha técnica, alertando estoque mínimo.
* **Entrada por Nota Fiscal:** Usar o Document Intelligence (`di-mayamenu-prod`) para ler notas/cupons de fornecedores e sugerir reposição de estoque e atualização de custo do prato (CMV).
* **Tradução Contextual Gastronômica & Resumo de Turno:** Gerar cardápio multilíngue (EN/ES) preservando nomes típicos e entregar resumo curto dos gargalos do KDS no fechamento do dia.

#### Fase 5 — Expansão B2C (`MAYaMenu Home`) e Ciência de Dados (`GeralData`)

* **MAYaMenu Home:** Disponibilizar o núcleo desacoplado de receitas, planejamento semanal e lista de compras para uso doméstico (`modo: "home"`), sem dependências de mesa, garçom ou KDS.
* **GeralData (`telemetria_regional_anonima`):** Pipeline assíncrono que grava eventos 100% despersonalizados (`uf`, `municipio`, `diaSemana`, `faixaHoraria`, `canal`, `categoriaCanonica`, `faixaPreco`, `insumosCanonicos`) sem qualquer identificador de origem.
* **Painel de Inteligência Regional (quando houver massa crítica $K \ge 5$):** Entregar benchmark de praça para restaurantes assinantes e relatórios agregados de tendência de consumo/insumos para parcerias comerciais com distribuidores e fornecedores.

### 3.3. JOGAR NO LIXO DIGITAL (Descartar Imediatamente)

Decisões que parecem tentadoras, mas geram prejuízo financeiro, lentidão operacional ou risco jurídico e **estão oficialmente vetadas**:

1. **Dependência de links externos para fotos de pratos:** Quebram sem aviso, sofrem bloqueio de *hotlink* e deixam o cardápio amador no meio do serviço. **Lixo.**
2. **Imagens em alta resolução no cardápio, KDS ou painel admin:** Inflam o tráfego de saída (*egress*) do Firebase Blaze em até 15x e deixam o carregamento lento no 4G do cliente. **Lixo.**
3. **Armazenar binários de imagens dentro de documentos do Firestore:** Estoura limite de 1 MB por documento e multiplica o custo de leitura/escrita. Imagem fica no **Firebase Storage**; Firestore guarda apenas a URL versionada. **Lixo.**
4. **IA síncrona no caminho crítico do pedido na mesa:** Chamar o Azure na hora em que o cliente abre o cardápio ou envia um pedido adiciona latência e ponto único de falha no horário de pico. **Lixo.**
5. **Pedir para o LLM "adivinhar" calorias sem ficha técnica:** Gera erros grosseiros de nutrição e risco de credibilidade. IA estrutura ingredientes; matemática nutricional calcula. **Lixo.**
6. **Pré-cache pesado do cardápio inteiro no celular do cliente final (QR Code):** Consome dados móveis do freguês sem necessidade e aumenta o egress do Storage. Pré-cache ativo é exclusivo para equipamentos fixos da operação. **Lixo.**
7. **Salvar `tenantId` ou nome do restaurante na base analítica regional (`GeralData`):** Cria passivo de LGPD e quebra a confiança comercial dos restaurantes clientes. O dado já nasce anônimo na origem. **Lixo.**
8. **Obrigar cadastro de ficha técnica e estoque no *onboarding* inicial:** Mata a agilidade da proposta de R\$ 8,00/mesa/mês. O restaurante entra simples e evolui por módulos. **Lixo.**
9. **Formulário aberto de contato direto sem filtro prévio de ajuda:** Gera ruído operacional com perguntas já respondidas na documentação. O fluxo passa pelo **Help Contextual com IA** e só abre ticket por e-mail em *"Fale com o especialista"* no final do funil. **Lixo.**

## 4. Contrato Arquitetural de Modularidade (`mayamenu-bd`)

Para garantir que nenhuma entrega futura engesse o sistema, toda nova funcionalidade opcional deve obedecer à estrutura de módulos do tenant:

```ts
export interface TenantModulos {
  // Núcleo Operacional (Core)
  cardapioDigital: boolean;
  pedidosMesaKds: boolean;

  // Camada de Inteligência (Azure)
  importadorIa: boolean;
  helpContextualIa: boolean;
  traducaoContextual: boolean;
  copilotoFechamento: boolean;

  // Camada de Engenharia Gastronômica (Modular)
  laboratorioChef: boolean;
  nutricaoAlergenicos: boolean;
  controleEstoque: boolean;

  // Governança de Dados
  compartilharTelemetriaAnonima: boolean; // Alimenta o GeralData sem atribuição
}
```

### Regra de Ouro de Desacoplamento

Nenhum serviço de **Receitas**, **Laboratório do Chef**, **Nutrição**, **Help Contextual** ou **GeralData** pode importar ou exigir entidades de `Mesa`, `Garcom` ou `Comanda`. Eles operam sobre `entidadeId` + `taxonomiaCanonica`, permitindo que o mesmo motor atenda tanto um restaurante completo quanto o **MAYaMenu Fit/Vegano** ou o **MAYaMenu Home**.

## 5. Próximo Passo Recomendado

Com este mapa estabelecido, a sequência mais racional e rentável é:

1. **Concluir a Sprint Imediata (Item 3.1):** Aplicar os ajustes pós-validação no importador IA + upload otimizado de imagens leves (`<= 800 px`) com cache operacional + **Help Contextual com IA** culminando no ticket por e-mail (*"Fale com o especialista"*).
2. **Validar comercialmente em campo** com restaurantes reais, usando a velocidade de importação do cardápio e o suporte guiado como argumentos centrais de venda.
3. **Iniciar a Fase 2 (`Laboratório do Chef`)** sobre uma base comercial já rodando e gerando receita.