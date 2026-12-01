/**
 * API de usuarios y sincronización de datos. Sin dependencias: `node:http`,
 * `node:sqlite` (Node ≥ 22.13) y `scrypt` para las contraseñas.
 *
 * Cada usuario guarda un único documento JSON (el mismo `AppData` que la app
 * guarda en localStorage) con un número de revisión. Un PUT con una revisión
 * desactualizada responde 409 con los datos del servidor para que el cliente
 * los combine y vuelva a intentarlo.
 *
 * Endpoints (JSON):
 *   POST /api/register  { username, password } → { token, user }
 *   POST /api/login     { username, password } → { token, user }
 *   POST /api/logout                           → 204
 *   GET  /api/me                               → { user }
 *   GET  /api/data                             → { data, revision }
 *   PUT  /api/data      { data, baseRevision } → { revision } | 409 { data, revision }
 *   /api/community/…    algoritmos compartidos y puntuaciones (ver community.ts)
 *
 * Si se le pasa `staticDir` (el `dist/` del build) también sirve la app.
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createCommunity } from './community.ts';
import { HttpError, readJson, send } from './http.ts';

export interface AppOptions {
  /** Ruta del archivo SQLite, o `:memory:` (tests). */
  dbPath: string;
  /** Carpeta con el build de la app para servirla (opcional). */
  staticDir?: string;
}

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;
const MIN_PASSWORD = 6;
const MAX_PASSWORD = 200;
/** Intentos de login fallidos permitidos por usuario+IP en la ventana. */
const MAX_FAILED_LOGINS = 10;
const FAILED_WINDOW_MS = 15 * 60 * 1000;

// ---------- Contraseñas y tokens ----------

function hashPassword(password: string, salt: Buffer): Buffer {
  return scryptSync(password, salt, 64);
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// ---------- Base de datos ----------

function openDb(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id         INTEGER PRIMARY KEY,
      username   TEXT NOT NULL UNIQUE COLLATE NOCASE,
      pass_hash  BLOB NOT NULL,
      salt       BLOB NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tokens (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_data (
      user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data       TEXT NOT NULL,
      revision   INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  return db;
}

interface UserRow {
  id: number;
  username: string;
}

// ---------- HTTP ----------

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

function serveStatic(root: string, urlPath: string, res: ServerResponse): void {
  const base = resolve(root);
  let file = normalize(join(base, decodeURIComponent(urlPath)));
  // Evitar salir de la carpeta (../)
  if (file !== base && !file.startsWith(base + sep)) {
    send(res, 403, { error: 'Prohibido' });
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(base, 'index.html');
  if (!existsSync(file)) {
    send(res, 404, { error: 'No encontrado' });
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
}

export function createApp({ dbPath, staticDir }: AppOptions): Server {
  const db = openDb(dbPath);
  const failedLogins = new Map<string, { count: number; since: number }>();

  const q = {
    userByName: db.prepare('SELECT id, username, pass_hash, salt FROM users WHERE username = ?'),
    insertUser: db.prepare(
      'INSERT INTO users (username, pass_hash, salt, created_at) VALUES (?, ?, ?, ?)',
    ),
    insertToken: db.prepare(
      'INSERT INTO tokens (token_hash, user_id, created_at) VALUES (?, ?, ?)',
    ),
    userByToken: db.prepare(
      'SELECT u.id, u.username FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?',
    ),
    deleteToken: db.prepare('DELETE FROM tokens WHERE token_hash = ?'),
    getData: db.prepare('SELECT data, revision FROM user_data WHERE user_id = ?'),
    upsertData: db.prepare(`
      INSERT INTO user_data (user_id, data, revision, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        data = excluded.data, revision = excluded.revision, updated_at = excluded.updated_at
    `),
  };

  function issueToken(userId: number): string {
    const token = randomBytes(32).toString('base64url');
    q.insertToken.run(sha256(token), userId, Date.now());
    return token;
  }

  function bearer(req: IncomingMessage): string | null {
    const header = req.headers.authorization ?? '';
    return header.startsWith('Bearer ') ? header.slice(7) : null;
  }

  function optionalUser(req: IncomingMessage): UserRow | null {
    const token = bearer(req);
    return token ? ((q.userByToken.get(sha256(token)) as UserRow | undefined) ?? null) : null;
  }

  function requireUser(req: IncomingMessage): UserRow {
    const row = optionalUser(req);
    if (!row) throw new HttpError(401, 'Sesión no válida; vuelve a iniciar sesión');
    return row;
  }

  const community = createCommunity({ db, optionalUser, requireUser });

  function credentials(body: Record<string, unknown>): { username: string; password: string } {
    const { username, password } = body;
    if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
      throw new HttpError(
        400,
        'El usuario debe tener de 3 a 32 caracteres: letras, números, punto, guion o guion bajo',
      );
    }
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
      throw new HttpError(400, `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`);
    }
    if (password.length > MAX_PASSWORD) throw new HttpError(400, 'Contraseña demasiado larga');
    return { username, password };
  }

  function register(body: Record<string, unknown>) {
    const { username, password } = credentials(body);
    if (q.userByName.get(username)) throw new HttpError(409, 'Ese nombre de usuario ya existe');
    const salt = randomBytes(16);
    const result = q.insertUser.run(username, hashPassword(password, salt), salt, Date.now());
    const id = Number(result.lastInsertRowid);
    return { token: issueToken(id), user: { username } };
  }

  function login(body: Record<string, unknown>, ip: string) {
    const { username, password } = credentials(body);
    const key = `${username.toLowerCase()}|${ip}`;
    const failed = failedLogins.get(key);
    const now = Date.now();
    if (failed && now - failed.since < FAILED_WINDOW_MS && failed.count >= MAX_FAILED_LOGINS) {
      throw new HttpError(429, 'Demasiados intentos; espera unos minutos');
    }
    const row = q.userByName.get(username) as
      { id: number; username: string; pass_hash: Uint8Array; salt: Uint8Array } | undefined;
    // Calcular el hash aunque el usuario no exista, para no revelar qué usuarios existen
    const hash = hashPassword(password, row ? Buffer.from(row.salt) : randomBytes(16));
    if (!row || !timingSafeEqual(hash, Buffer.from(row.pass_hash))) {
      const fresh = !failed || now - failed.since >= FAILED_WINDOW_MS;
      failedLogins.set(key, {
        count: fresh ? 1 : failed.count + 1,
        since: fresh ? now : failed.since,
      });
      throw new HttpError(401, 'Usuario o contraseña incorrectos');
    }
    failedLogins.delete(key);
    return { token: issueToken(row.id), user: { username: row.username } };
  }

  function getData(user: UserRow) {
    const row = q.getData.get(user.id) as { data: string; revision: number } | undefined;
    return row
      ? { data: JSON.parse(row.data) as unknown, revision: row.revision }
      : { data: null, revision: 0 };
  }

  function putData(user: UserRow, body: Record<string, unknown>) {
    const { data, baseRevision } = body;
    if (
      typeof data !== 'object' ||
      data === null ||
      (data as { version?: unknown }).version !== 1
    ) {
      throw new HttpError(400, 'Datos con formato no reconocido');
    }
    if (typeof baseRevision !== 'number') throw new HttpError(400, 'Falta baseRevision');
    db.exec('BEGIN IMMEDIATE');
    try {
      const current = getData(user);
      if (current.revision !== baseRevision) {
        db.exec('ROLLBACK');
        return { status: 409, body: current };
      }
      const revision = current.revision + 1;
      q.upsertData.run(user.id, JSON.stringify(data), revision, Date.now());
      db.exec('COMMIT');
      return { status: 200, body: { revision } };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  async function handleApi(req: IncomingMessage, res: ServerResponse, path: string) {
    if (await community(req, res, path)) return;
    const route = `${req.method} ${path}`;
    const ip = req.socket.remoteAddress ?? '';
    switch (route) {
      case 'POST /api/register':
        return send(res, 201, register(await readJson(req)));
      case 'POST /api/login':
        return send(res, 200, login(await readJson(req), ip));
      case 'POST /api/logout': {
        const token = bearer(req);
        if (token) q.deleteToken.run(sha256(token));
        return send(res, 204);
      }
      case 'GET /api/me':
        return send(res, 200, { user: { username: requireUser(req).username } });
      case 'GET /api/data':
        return send(res, 200, getData(requireUser(req)));
      case 'PUT /api/data': {
        const user = requireUser(req);
        const { status, body } = putData(user, await readJson(req));
        return send(res, status, body);
      }
      default:
        throw new HttpError(404, 'Ruta no encontrada');
    }
  }

  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    try {
      if (path.startsWith('/api/')) await handleApi(req, res, path);
      else if (staticDir && req.method === 'GET') serveStatic(staticDir, path, res);
      else send(res, 404, { error: 'No encontrado' });
    } catch (err) {
      if (err instanceof HttpError) send(res, err.status, { error: err.message });
      else {
        console.error(err);
        send(res, 500, { error: 'Error interno del servidor' });
      }
    }
  });
  server.on('close', () => db.close());
  return server;
}
