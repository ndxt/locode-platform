import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: [
      'validation/**/*.test.ts',
      'contracts/**/*.test.ts',
      'contracts/**/*.test.tsx',
      'types/**/*.test.ts',
      'tests/**/*.test.ts',
    ],
    exclude: ['contracts/contract-browser.test.ts', 'tests/visual/**/*.test.ts'],
  },
});
