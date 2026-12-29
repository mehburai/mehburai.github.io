import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL: 'http://localhost:5500', locale: 'tr-TR', serviceWorkers: 'block' },
  projects: [
    { name: 'bilgisayar', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'telefon', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'pnpm dev:site',
    url: 'http://localhost:5500',
    reuseExistingServer: !process.env.CI,
  },
});
