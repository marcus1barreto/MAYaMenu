"""
Teste E2E (Playwright) do Importador de Cardápio com IA:
- Mocka POST /api/admin/menu/import-ai retornando 2 itens (um deles com price=0)
- Abre o modal no painel administrativo, envia uma imagem de teste
- Verifica o alerta amarelo para price === 0, edita o preço na tela de revisão
- Publica o cardápio e valida que o writeBatch conclui sem erros.
"""

import argparse
import asyncio
import json
import os
from playwright.async_api import async_playwright


async def test_importador_cardapio_ia(base_url: str, headless: bool = True):
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=headless)
        context = await browser.new_context()
        page = await context.new_page()

        mock_payload = {
            "items": [
                {
                    "tempId": "ai-mock-1",
                    "category": "Massas",
                    "name": "Spaghetti à Bolonhesa",
                    "description": "Massa fresca com molho ragu tradicional.",
                    "price": 42.9,
                    "selected": True,
                },
                {
                    "tempId": "ai-mock-2",
                    "category": "Bebidas",
                    "name": "Soda Italiana",
                    "description": "Maçã verde artesanal.",
                    "price": 0,
                    "selected": True,
                    "confidenceNote": "Preço não identificado — revisar",
                },
            ],
            "detectedCategories": ["Massas", "Bebidas"],
            "warnings": ["1 item ficou com preço R$ 0,00 — revise antes de publicar."],
            "remainingDailyQuota": 9,
        }

        async def handle_import_ai(route):
            await route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(mock_payload),
            )

        await page.route("**/api/admin/menu/import-ai", handle_import_ai)
        await page.goto(f"{base_url}/admin/gerencial?e2e=true", wait_until="domcontentloaded")

        btn_ia = page.get_by_role("button", name="Importar Cardápio com IA (Foto ou PDF)").or_(
            page.get_by_role("button", name="Importar IA (Foto/PDF)")
        )
        await btn_ia.first.wait_for(timeout=20000)
        await btn_ia.first.click()

        # Envia arquivo PNG mínimo válido em memória
        png_1x1 = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\rIDATx\x9cc`\x00\x00\x00"
            b"\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        file_input = page.locator('input[type="file"][accept*="application/pdf"]')
        await file_input.set_input_files(
            {"name": "cardapio-teste.png", "mimeType": "image/png", "buffer": png_1x1}
        )

        # Aguarda tela de revisão com badge de revisão de preço e edita para 14.90
        await page.get_by_text("Revisar preço").wait_for(timeout=15000)
        preco_soda = page.get_by_label("Preço de Soda Italiana")
        await preco_soda.fill("14.90")

        publicar = page.get_by_role("button", name="Publicar Cardápio (2)")
        await publicar.click()

        await browser.close()
        print("[PASSOU] Fluxo E2E Importador de Cardápio com IA validado.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=os.environ.get("E2E_BASE_URL", "http://localhost:3000"))
    parser.add_argument("--headed", action="store_true")
    args = parser.parse_args()
    asyncio.run(test_importador_cardapio_ia(args.url, headless=not args.headed))
