import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['PlantPal-QA/api/**/*.test.ts'],
    globals: true,
    environment: 'node',
  },
});
