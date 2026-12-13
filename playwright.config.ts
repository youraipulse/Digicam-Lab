import { defineConfig } from '@playwright/test';

// Uses the locally installed Chrome, so no browser download is needed.
export default defineConfig({
  testDir: 'tests/smoke',
  timeout: 120_000,
  workers: 1,
  use: {
    baseURL: 'http://localhost:5210',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  },
  webServer: {
    command: 'npm run build && npm run build:standalone && npx vite preview --port 5210 --strictPort',
    url: 'http://localhost:5210',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
