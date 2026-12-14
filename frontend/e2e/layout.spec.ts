import { expect, test } from '@playwright/test';
import { loginThroughUi, seedScrap } from './helpers';

// H4.3: sin desbordamiento horizontal en 360 px ni en 1366 px, y tema oscuro.
const VIEWPORTS = [
  { name: '360x740 (móvil)', width: 360, height: 740 },
  { name: '1366x768 (escritorio)', width: 1366, height: 768 },
];

for (const vp of VIEWPORTS) {
  test.describe(`layout ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('login y lista sin scroll horizontal y con fondo oscuro', async ({ page, request }) => {
      await seedScrap(request, `Layout ${vp.width}`);
      await page.goto('/login');
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg).toBe('rgb(13, 13, 13)');
      await expect(page.locator('html')).toHaveAttribute('lang', 'es');

      await loginThroughUi(page);
      await expect(page.getByRole('heading', { name: 'Scraps' })).toBeVisible();

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, 'no debe haber scroll horizontal').toBeLessThanOrEqual(0);
    });

    test('la pantalla de detalle no desborda aunque la tabla sea ancha', async ({ page, request }) => {
      const id = await seedScrap(request, `Detalle ${vp.width}`);
      await loginThroughUi(page);
      await page.goto(`/scraps/${id}`);
      await expect(page.getByRole('heading', { name: `Detalle ${vp.width}` })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}
