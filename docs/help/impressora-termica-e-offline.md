---
id: impressora-termica-e-offline
titulo: Impressora Térmica USB, Cache Local e Modo Offline
rotas: /cozinha, /admin/operacao, /garcom, /~offline
modulos: pedidosMesaKds
palavrasChave: impressora, termica, usb, 80mm, 58mm, esc/pos, epson, elgin, bematech, daruma, imprimir, comanda, offline, internet, sem sinal, cache, sync-qr, pwa
---
# Impressoras Térmicas USB, Cache Local e Resiliência Offline

## Impressão Térmica no KDS e no Caixa
- Compatível com impressoras térmicas **58mm e 80mm USB** no padrão **ESC/POS** (Epson, Elgin, Bematech, Daruma e similares).
- Use o navegador **Google Chrome** ou **Microsoft Edge** no computador/tablet conectado via USB e clique em **Parear Impressora USB** no KDS (`/cozinha`) ou no detalhe da mesa (`/admin/operacao`).
- Caso ainda não tenha impressora conectada, use o botão **Teste 80mm** para visualizar ou imprimir via PDF do navegador.
- Se o navegador não encontrar a porta USB: verifique o cabo, feche outros programas que estejam segurando a porta serial/USB e reconecte a impressora.

## Operação Offline (IndexedDB & Maya Sync-QR)
- O aplicativo do garçom e o PWA mantêm fila local offline caso o Wi-Fi oscile no salão e sincronizam automaticamente assim que o sinal retorna.
- Nos equipamentos fixos da operação (`/admin`, `/cozinha`, `/garcom`), as fotos leves do cardápio ativo ficam em cache local do navegador (`Cache Storage`), evitando lentidão e consumo repetido de rede.
- Já no celular do cliente na mesa (`/r/[slug]`), as fotos carregam sob demanda (`loading="lazy"`) para abrir rápido mesmo em 4G.
