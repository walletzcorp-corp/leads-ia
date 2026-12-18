import { defineConfig, devices } from '@playwright/test';

/**
 * Os testes E2E rodam contra uma instância já iniciada (API 4010 + Web 3015) e criam
 * empresas/usuários exclusivos por execução (e-mails com sufixo único), sem tocar nos dados existentes.
 * Navegador: Microsoft Edge instalado no sistema (sem download de binários).
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts/,
  timeout: 90_000,
  expect: { timeout: 12_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'docs/qa/reports/playwright-results.json' }], ['html', { outputFolder: 'docs/qa/reports/playwright-html', open: 'never' }]],
  outputDir: 'docs/qa/e2e/artifacts',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3015',
    channel: 'msedge',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Edge'], channel: 'msedge', viewport: { width: 1440, height: 900 } } }],
});
