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

test('quitar un campo con avisos pide confirmación y se puede deshacer', async ({ page, request }) => {
  const id = await seedScrap(request, 'Para quitar un campo E2E');
  expect((await request.post('/api/alerts', { data: { scrap_id: id, direction: 'below', threshold: 10 } })).status()).toBe(201);
  const fields = async () => (await (await request.get(`/api/scraps/${id}`)).json()).scrap.fields.map((f: { name: string }) => f.name);
  const save = page.getByRole('button', { name: 'Guardar', exact: true });
  await loginThroughUi(page);
  await page.goto(`/scraps/${id}/edit`);

  await page.getByRole('group', { name: 'Campo 2' }).getByRole('button', { name: 'Quitar' }).click();
  await save.click();
  await expect(page.getByRole('alertdialog')).toContainText('1 aviso');
  expect(await fields()).toEqual(['sku', 'precio']);
  await page.getByTestId('cancel').click();
  await expect(page.getByRole('group', { name: 'Campo 2' }).getByLabel('Nombre')).toHaveValue('precio');

  await page.getByRole('group', { name: 'Campo 2' }).getByRole('button', { name: 'Quitar' }).click();
  await save.click();
  await page.getByTestId('confirm').click();
  await expect(page).toHaveURL(new RegExp(`/scraps/${id}$`));
  expect(await fields()).toEqual(['sku']);
});
