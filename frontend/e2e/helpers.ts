import { APIRequestContext, expect, Page } from '@playwright/test';

export const ADMIN = { username: 'admin', password: 'e2e-ui-password-1' };

/** Inicia sesión por la pantalla de login (flujo real de usuario). */
export async function loginThroughUi(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Usuario').fill(ADMIN.username);
  await page.getByLabel('Contraseña').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/scraps$/);
}

/** Crea un scrap con datos mediante la API, para que las pruebas de UI tengan algo que mostrar. */
export async function seedScrap(request: APIRequestContext, name: string): Promise<number> {
  const login = await request.post('/api/auth/login', { data: ADMIN });
  expect(login.status()).toBe(200);
  const body = {
    name,
    start_url: 'http://127.0.0.1:9/', // se sustituye por una página local en la prueba
    cron_expression: null,
    enabled: false,
    retention_days: 90,
    request_delay_ms: 0,
    price_decimal_separator: ',',
    currency: 'EUR',
    steps: [],
    fields: [
      { name: 'sku', selector: '.sku', attribute: 'textContent', value_type: 'text', is_item_key: true },
      { name: 'precio', selector: '.price', value_type: 'price', is_price_of_interest: true },
    ],
  };
  const created = await request.post('/api/scraps', { data: body });
  expect(created.status()).toBe(201);
  return (await created.json()).scrap.id;
}
