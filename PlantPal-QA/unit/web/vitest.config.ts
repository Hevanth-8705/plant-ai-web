import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['PlantPal-QA/unit/web/plantpal_unit_375.test.ts'],
    globals: true,
    environment: 'node',
  },
});
