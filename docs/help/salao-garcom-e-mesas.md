---
id: salao-garcom-e-mesas
titulo: Salão ao Vivo, App do Garçom e Fechamento de Mesa
rotas: /admin/operacao, /garcom, /admin/setup
modulos: pedidosMesaKds
palavrasChave: garcom, salao, mesa, comanda, conta, pedir conta, fechar mesa, turno, pin, qr acesso, chamado, caixa
---
# Operação de Salão, App do Garçom e Mesas

## Modos de operação
- **Com Garçom (`com_garcom`):** ideal para atendimento assistido com controle de turnos e chamados.
- **Híbrido (`hibrido` — padrão):** clientes fazem pedidos pelo QR da mesa e o garçom acompanha, entrega e fecha contas.
- **Balcão (`balcao`):** foco em retirada rápida e conferência de pedidos no caixa.

## Acesso da equipe de salão (`/garcom`)
1. Em `/admin/setup` -> **Equipe & Chef**, cadastre cada garçom com nome e **PIN pessoal (4 a 6 dígitos)**.
2. Gere o **QR Garçom** e compartilhe com a equipe. No celular, o colaborador seleciona o próprio nome e digita o PIN para iniciar o turno.
3. Para revogar um acesso antigo imediatamente, clique em **Regenerar QR** no setor correspondente.

## Chamados e Fechamento de Conta
- Quando o cliente toca em **Chamar Garçom** ou **Pedir Conta** na mesa, o alerta aparece no Salão ao Vivo (`/admin/operacao`) e no App do Garçom (`/garcom`).
- Ao conferir os itens e confirmar o pagamento (Pix, cartão ou dinheiro), use **Fechar Mesa** para liberar a mesa para o próximo grupo e registrar o histórico de faturamento.
- Se uma mesa ficar com status travado ou precisar de limpeza manual, abra o detalhe da mesa no `/admin/operacao` para encerrar a sessão ativa.
