import { expect, test } from '@playwright/test';
import { ADMIN, loginThroughUi, seedScrap } from './helpers';

// T03: confirmar y cancelar el borrado desde la interfaz (plan F7).
test('cancelar no borra y confirmar borra el scrap', async ({ page, request }) => {
  const id = await seedScrap(request, 'Para borrar E2E');
  await loginThroughUi(page);
  await page.goto(`/scraps/${id}`);

  await page.getByTestId('ask-delete').click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByTestId('cancel').click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect((await request.get(`/api/scraps/${id}`)).status(), 'cancelar no debe borrar').not.toBe(404);

  await page.getByTestId('ask-delete').click();
  await page.getByTestId('confirm').click();
  await expect(page).toHaveURL(/\/scraps$/);
  await expect(page.getByText('Para borrar E2E')).toHaveCount(0);
  expect((await request.get(`/api/scraps/${id}`)).status()).toBe(404);
  expect(ADMIN.username).toBeTruthy();
});
