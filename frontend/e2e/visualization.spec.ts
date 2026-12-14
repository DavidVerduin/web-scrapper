import { expect, test } from '@playwright/test';
import { loginThroughUi, seedScrap } from './helpers';

// H5.3: en móvil, la lista muestra mínimo y último sin entrar al detalle; en escritorio, la tabla.
test.describe('visualización en móvil', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('la lista muestra la vista simplificada con mínimo y último', async ({ page, request }) => {
    await seedScrap(request, 'Vista móvil');
    await loginThroughUi(page);
    const card = page.locator('li.card').filter({ hasText: 'Vista móvil' });
    await expect(card.locator('app-price-summary')).toBeVisible();
    await expect(card.getByText('Mínimo')).toBeVisible();
    await expect(card.getByText('Último')).toBeVisible();
  });
});

test.describe('visualización en escritorio', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('el detalle muestra la tabla en bruto', async ({ page, request }) => {
    const id = await seedScrap(request, 'Vista escritorio');
    await loginThroughUi(page);
    await page.goto(`/scraps/${id}`);
    await expect(page.getByRole('heading', { name: 'Datos en bruto' })).toBeVisible();
    await expect(page.locator('section.card').filter({ hasText: 'Datos en bruto' }).locator('table')).toBeVisible();
  });
});
