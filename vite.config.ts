import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    // Permite probar el timer táctil desde el móvil en la misma red
    host: true,
    // La API de usuarios (npm run server) corre aparte; Vite le reenvía /api
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
