import { defineConfig, devices } from '@playwright/test';

// Test-only JWT signing keys for local/CI E2E runs (never use in production).
const E2E_TEST_ACCESS_SECRET = 'e2e-test-only-access-secret-key-32-chars-min';
const E2E_TEST_REFRESH_SECRET = 'e2e-test-only-refresh-secret-key-32-chars-min';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  reporter: process.env.CI ? 'list' : 'html',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'npm run start',
      cwd: '../tripsplit-api',
      url: 'http://localhost:4000/api/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      env: {
        NODE_ENV: 'test',
        PORT: '4000',
        CLIENT_URL: 'http://localhost:5173',
        MONGODB_URI: process.env.E2E_MONGODB_URI ?? '',
        JWT_ACCESS_SECRET: E2E_TEST_ACCESS_SECRET,
        JWT_REFRESH_SECRET: E2E_TEST_REFRESH_SECRET,
      },
    },
    {
      command: 'npm run dev -- --port 5173 --strictPort',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      env: {
        VITE_API_URL: 'http://localhost:4000/api',
      },
    },
  ],
});
