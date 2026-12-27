import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'site',
          include: ['tests/site/**/*.test.js'],
          environment: 'jsdom',
        },
      },
      {
        // Worker testleri Cloudflare'in yerel çalışma ortamında döner; hesap gerekmez.
        plugins: [cloudflareTest({ wrangler: { configPath: './worker/wrangler.dev.jsonc' } })],
        test: {
          name: 'worker',
          include: ['tests/worker/**/*.test.js'],
        },
      },
    ],
  },
});
