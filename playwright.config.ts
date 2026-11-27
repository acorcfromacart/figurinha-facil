import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  timeout: 120_000,
  expect: { timeout: 90_000 },
  workers: 2,
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: {
    command: 'npm exec vite preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit-mobile', use: { ...devices['iPhone 15 Pro Max'], defaultBrowserType: 'webkit' } },
  ],
});
