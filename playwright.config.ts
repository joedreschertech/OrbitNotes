import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  globalSetup:'./tests/access-setup.ts',
  use: { storageState:'test-results/access-session.json', baseURL: 'http://127.0.0.1:5187', channel: 'chrome', headless: true, viewport: { width: 1440, height: 1000 } },
  webServer: { command: 'npm run dev -- --port 5187 --strictPort', url: 'http://127.0.0.1:5187', reuseExistingServer: false, env:{JOENOTES_ACCESS_KEY:'e2e-private-access-key-only',JOENOTES_ACCESS_SIGNING_SECRET:'e2e-cookie-signing-secret-for-tests-only-0000'} },
  reporter: 'list',
});
