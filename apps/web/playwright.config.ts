import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PORT || 3100);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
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
    },
  ],
  webServer: {
    command: `pnpm start --port ${port}`,
    url: baseURL,
    env: { DEV_PREVIEW: '1' },
    reuseExistingServer: false,
  },
});
