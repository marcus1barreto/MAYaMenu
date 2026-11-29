---
id: cozinha-kds-e-receitas
titulo: Cozinha (KDS), Fila de Preparo e Receitas do Chef
rotas: /cozinha, /cozinha/receitas, /admin/setup
modulos: pedidosMesaKds, laboratorioChef
palavrasChave: cozinha, kds, preparo, fila, sequencial, agrupamento, receitas, ficha tecnica, chef, esgotado, pausar, pin cozinha, som, alerta
---
# Cozinha (KDS) e Espaço do Chef (Receitas)

## Acesso seguro da Cozinha (`/cozinha`)
1. Em `/admin/setup` -> **Equipe & Chef**, cadastre cada cozinheiro com papel **Cozinha** e PIN de 4 a 6 dígitos.
2. Gere o **QR Cozinha (KDS)**. No tablet ou celular da cozinha, o colaborador lê o QR, escolhe o nome e informa o PIN.

## Fila do KDS e Modos de Organização
- Os pedidos chegam em tempo real com alerta sonoro (pode ser silenciado no topo da tela).
- **Modo Sequencial (FIFO):** exibe os pedidos na ordem exata de entrada.
- **Modo Agrupamento:** ajuda a visualizar itens repetidos para agilizar a produção em horário de pico (configurável em `/admin/setup`).
- Ao marcar um pedido como **Pronto**, o garçom e a mesa recebem a atualização imediatamente.

## Fichas Técnicas e Receitas (`/cozinha/receitas`)
- As fichas técnicas e receitas ficam isoladas em subcoleção privada da equipe — **nunca aparecem no cardápio público do cliente**.
- No Espaço do Chef, a equipe pode consultar ingredientes, porcionamento, modo de preparo, alergênicos e **pausar itens esgotados** no cardápio em tempo real.
- O controle de preços e exclusão definitiva de itens permanece exclusivo do painel gerencial (`/admin/gerencial`).
