/**
 * Arranca la API. Uso: `npm run server` (o `node server/index.ts`).
 *
 * Variables de entorno:
 *   PORT      puerto (por defecto 3001)
 *   DB_PATH   archivo SQLite (por defecto data/rubictimer.db)
 *   SERVE_DIST=1  sirve también el build de `dist/` (producción)
 */
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT ?? 3001);
const dbPath = process.env.DB_PATH ?? `${root}data/rubictimer.db`;
const staticDir = process.env.SERVE_DIST ? `${root}dist` : undefined;

createApp({ dbPath, staticDir }).listen(port, () => {
  console.log(`API de Rubik Timer en http://localhost:${port} (datos: ${dbPath})`);
  if (staticDir) console.log(`Sirviendo la app desde ${staticDir}`);
});
