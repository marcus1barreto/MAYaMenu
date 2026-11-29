---
id: cardapio-e-importador-ia
titulo: Cardápio, Importador com IA e Fotos Leves
rotas: /admin/gerencial, /admin
modulos: cardapioDigital, importadorIa
palavrasChave: cardapio, importar, ia, pdf, foto, imagem, preco, preco pendente, indisponivel, categoria, biblioteca base, storage, json, pausar, esgotado
---
# Cardápio Digital, Importador com IA e Política de Imagens

## Importar Cardápio com IA (`/admin/gerencial`)
1. Clique em **Importar com IA** no painel gerencial.
2. Envie uma **foto legível (JPG, PNG, WEBP)** ou **PDF** do seu cardápio (até **8 MB**).
3. O sistema faz a leitura estruturada (OCR) e organiza categorias, nomes, descrições e preços em Reais (`R$`).
4. **Revisão humana obrigatória:** antes de publicar, você revisa os itens, pode editar nomes, descrições, categorias ou desmarcar itens que não deseja publicar.
5. **Limite diário:** até **10 importações por dia** por estabelecimento.

## Itens com "Preço pendente" vs. "Indisponível"
- Se o OCR não encontrar preço legível em um prato, ele entra com **R$ 0,00** e um selo de **Preço pendente** para evitar publicação acidental sem valor.
- **Preço pendente** é diferente de **Indisponível**: você pode corrigir o preço editando o item ou pausar rapidamente um item esgotado usando o botão de disponibilidade.
- Adicionais ou observações de rodapé sem item próprio aparecem na seção de **Avisos da importação** em português para revisão.

## Fotos dos pratos e Biblioteca Base
- **Foto real do prato (recomendado):** ao enviar uma imagem no cadastro do prato, o MAYaMenu redimensiona e comprime automaticamente no navegador para até **800×800 px** (WebP/JPEG leve) e salva no Firebase Storage com cache imutável.
- **Biblioteca Base MAYaMenu:** você também pode escolher imagens leves prontas do acervo próprio MAYaMenu para acelerar a publicação sem risco de links externos quebrados.
- **Importante:** links externos de imagens não são permitidos no cardápio para evitar imagens quebradas durante o serviço.
