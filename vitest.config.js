import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Henüz test dosyası yok; ilk testler eklenince bu satır silinecek.
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: 'site',
          include: ['tests/site/**/*.test.js'],
          environment: 'jsdom',
        },
      },
    ],
  },
});
