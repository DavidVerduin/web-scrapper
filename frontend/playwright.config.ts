import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas de interfaz en navegador. Levanta el backend real (con el build de
 * Angular) sobre una base temporal y un administrador de prueba.
 */
const PORT = 4700;
const PASSWORD = 'e2e-ui-password-1';

export const E2E_PASSWORD = PASSWORD;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx ng build --configuration production && node ../backend/src/server.js',
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      PORT: String(PORT),
      DATA_DIR: process.env.E2E_DATA_DIR || '/tmp/wsm-e2e-ui',
      STATIC_DIR: '../frontend/dist/wsm-frontend/browser',
      ADMIN_PASSWORD: PASSWORD,
      SCRAPER_ALLOW_PRIVATE_TARGETS: '1',
      LOG_LEVEL: 'warn',
    },
  },
});
