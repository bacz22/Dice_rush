import { defineConfig } from '@playwright/test';

const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL ??
  'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public';
const engine = process.env.DICE_RUSH_BROWSER === 'firefox' ? 'firefox'
  : process.env.DICE_RUSH_BROWSER === 'webkit' ? 'webkit' : 'chromium';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  workers: 1,
  use: {
    browserName: engine,
    channel: engine === 'chromium' ? process.env.DICE_RUSH_BROWSER_CHANNEL : undefined,
    baseURL: 'http://127.0.0.1:5174',
    viewport: { width: 1440, height: 900 },
    launchOptions: engine === 'chromium' ? {
      args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    } : undefined,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'pnpm --filter @dice-rush/server test:browser-server',
      url: 'http://127.0.0.1:3100/api/health',
      reuseExistingServer: false,
      env: { PORT: '3100', DATABASE_URL: databaseUrl, DICE_RUSH_FIXTURE_SEED: '42', DICE_RUSH_FIXTURE_ROLLS: '3' },
    },
    {
      command: 'pnpm --filter @dice-rush/web dev --port 5174',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: false,
      env: { DICE_RUSH_API_URL: 'http://127.0.0.1:3100' },
    },
  ],
});
