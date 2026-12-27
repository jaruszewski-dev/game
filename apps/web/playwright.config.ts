import { testDatabaseUrl } from '@osada/db/testing';
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PORT || 3100);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } },
      // Serwer projektu startuje po globalSetup, więc ma już blokadę e2e i bazę. Serwer na
      // poziomie całego configu wystartowałby przed nimi.
      webServer: {
        command: `pnpm start --port ${port}`,
        url: baseURL,
        env: {
          DEV_PREVIEW: '1',
          DATABASE_URL: testDatabaseUrl('e2e'),
          BETTER_AUTH_URL: baseURL,
          // Testy zakładają wiele kont z jednego adresu IP.
          AUTH_RATE_LIMIT_MAX: '1000',
        },
        reuseExistingServer: false,
      },
    },
  ],
});
