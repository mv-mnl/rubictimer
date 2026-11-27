import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    // Permite probar el timer táctil desde el móvil en la misma red
    host: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
