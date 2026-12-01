/**
 * Algoritmos de la comunidad: los usuarios publican algoritmos para cada caso
 * y puntúan (1-5 ★) cualquier algoritmo, de base o de la comunidad.
 *
 * Cada algoritmo se valida aquí con el mismo simulador que usa la app
 * (`src/algorithms`): solo se publica si de verdad resuelve su caso, aunque el
 * cliente esté modificado.
 *
 * Endpoints (JSON):
 *   GET    /api/community/summary          → { counts: { [caseId]: n } }           (público)
 *   GET    /api/community/case/:caseId     → { algs: CommunityAlg[], ratings }      (público; con
 *                                             sesión incluye tu voto en `mine`)
 *   POST   /api/community/algs  { caseId, alg }          → CommunityAlg            (con sesión)
 *   DELETE /api/community/algs/:id                        → 204 (solo el autor)
 *   PUT    /api/community/rating { caseId, alg, stars }   → Rating  (stars 0 = quitar voto)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { ALG_CASES, type AlgCase } from '../src/algorithms/cfop.ts';
import { algKey, cleanAlg, createAlgPrefs, validateAlg } from '../src/algorithms/trainer.ts';
import { HttpError, readJson, send } from './http.ts';

export interface CommunityUser {
  id: number;
  username: string;
}

export interface CommunityDeps {
  db: DatabaseSync;
  /** Usuario de la petición, o `null` si no hay sesión válida. */
  optionalUser(req: IncomingMessage): CommunityUser | null;
  requireUser(req: IncomingMessage): CommunityUser;
}

export interface CommunityAlg {
  id: number;
  caseId: string;
  alg: string;
  /** El algoritmo reescrito con giros de caras: identifica duplicados. */
  key: string;
  author: string;
  createdAt: number;
  /** Comprobado con el simulador al publicarlo (siempre true: si no, no se publica). */
  verified: true;
  mine: boolean;
}

export interface Rating {
  avg: number | null;
  count: number;
  /** Tu voto (1-5) o null. */
  mine: number | null;
}

const MAX_POSTS_PER_DAY = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const CASES = new Map<string, AlgCase>(
  Object.values(ALG_CASES)
    .flat()
    .map((c) => [c.id, c]),
);

export function createCommunity({ db, optionalUser, requireUser }: CommunityDeps) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_algs (
      id         INTEGER PRIMARY KEY,
      case_id    TEXT NOT NULL,
      alg        TEXT NOT NULL,
      alg_key    TEXT NOT NULL,
      author_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      UNIQUE (case_id, alg_key)
    );
    CREATE TABLE IF NOT EXISTS alg_ratings (
      case_id    TEXT NOT NULL,
      alg_key    TEXT NOT NULL,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      stars      INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (case_id, alg_key, user_id)
    );
  `);

  const q = {
    counts: db.prepare('SELECT case_id, COUNT(*) AS n FROM community_algs GROUP BY case_id'),
    algsOfCase: db.prepare(`
      SELECT a.id, a.case_id, a.alg, a.alg_key, a.author_id, a.created_at, u.username
      FROM community_algs a JOIN users u ON u.id = a.author_id
      WHERE a.case_id = ? ORDER BY a.created_at
    `),
    algByKey: db.prepare('SELECT id FROM community_algs WHERE case_id = ? AND alg_key = ?'),
    algById: db.prepare('SELECT id, case_id, alg_key, author_id FROM community_algs WHERE id = ?'),
    insertAlg: db.prepare(
      'INSERT INTO community_algs (case_id, alg, alg_key, author_id, created_at) VALUES (?, ?, ?, ?, ?)',
    ),
    deleteAlg: db.prepare('DELETE FROM community_algs WHERE id = ?'),
    postsSince: db.prepare(
      'SELECT COUNT(*) AS n FROM community_algs WHERE author_id = ? AND created_at > ?',
    ),
    ratingsOfCase: db.prepare(`
      SELECT alg_key, AVG(stars) AS avg, COUNT(*) AS count FROM alg_ratings
      WHERE case_id = ? GROUP BY alg_key
    `),
    myRatingsOfCase: db.prepare(
      'SELECT alg_key, stars FROM alg_ratings WHERE case_id = ? AND user_id = ?',
    ),
    ratingOf: db.prepare(
      'SELECT AVG(stars) AS avg, COUNT(*) AS count FROM alg_ratings WHERE case_id = ? AND alg_key = ?',
    ),
    upsertRating: db.prepare(`
      INSERT INTO alg_ratings (case_id, alg_key, user_id, stars, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (case_id, alg_key, user_id) DO UPDATE SET
        stars = excluded.stars, updated_at = excluded.updated_at
    `),
    deleteRating: db.prepare(
      'DELETE FROM alg_ratings WHERE case_id = ? AND alg_key = ? AND user_id = ?',
    ),
    deleteRatingsOfAlg: db.prepare('DELETE FROM alg_ratings WHERE case_id = ? AND alg_key = ?'),
  };

  function findCase(id: unknown): AlgCase {
    const c = typeof id === 'string' ? CASES.get(id) : undefined;
    if (!c) throw new HttpError(404, 'Caso desconocido');
    return c;
  }

  const round1 = (n: number) => Math.round(n * 10) / 10;

  function ratingOf(caseId: string, key: string, user: CommunityUser | null): Rating {
    const row = q.ratingOf.get(caseId, key) as { avg: number | null; count: number };
    const mine = user
      ? ((q.myRatingsOfCase.all(caseId, user.id) as { alg_key: string; stars: number }[]).find(
          (r) => r.alg_key === key,
        )?.stars ?? null)
      : null;
    return { avg: row.avg === null ? null : round1(row.avg), count: row.count, mine };
  }

  function caseData(c: AlgCase, user: CommunityUser | null) {
    const rows = q.algsOfCase.all(c.id) as {
      id: number;
      case_id: string;
      alg: string;
      alg_key: string;
      author_id: number;
      created_at: number;
      username: string;
    }[];
    const algs: CommunityAlg[] = rows.map((r) => ({
      id: r.id,
      caseId: r.case_id,
      alg: r.alg,
      key: r.alg_key,
      author: r.username,
      createdAt: r.created_at,
      verified: true,
      mine: user?.id === r.author_id,
    }));
    const ratings: Record<string, Rating> = {};
    for (const r of q.ratingsOfCase.all(c.id) as {
      alg_key: string;
      avg: number;
      count: number;
    }[]) {
      ratings[r.alg_key] = { avg: round1(r.avg), count: r.count, mine: null };
    }
    if (user) {
      for (const r of q.myRatingsOfCase.all(c.id, user.id) as {
        alg_key: string;
        stars: number;
      }[]) {
        ratings[r.alg_key] = { ...(ratings[r.alg_key] ?? { avg: null, count: 0 }), mine: r.stars };
      }
    }
    return { algs, ratings };
  }

  function publish(user: CommunityUser, body: Record<string, unknown>): CommunityAlg {
    const c = findCase(body.caseId);
    if (typeof body.alg !== 'string') throw new HttpError(400, 'Falta el algoritmo');
    const alg = cleanAlg(body.alg);
    // La misma validación que en la app: resuelve el caso y no es uno de base
    const error = validateAlg(c, alg, createAlgPrefs());
    if (error) throw new HttpError(error.includes('ya está') ? 409 : 400, error);
    const key = algKey(alg);
    if (q.algByKey.get(c.id, key)) {
      throw new HttpError(409, 'Ese algoritmo ya lo compartió alguien de la comunidad.');
    }
    const recent = q.postsSince.get(user.id, Date.now() - DAY_MS) as { n: number };
    if (recent.n >= MAX_POSTS_PER_DAY) {
      throw new HttpError(429, `Como máximo ${MAX_POSTS_PER_DAY} algoritmos al día.`);
    }
    const createdAt = Date.now();
    const result = q.insertAlg.run(c.id, alg, key, user.id, createdAt);
    return {
      id: Number(result.lastInsertRowid),
      caseId: c.id,
      alg,
      key,
      author: user.username,
      createdAt,
      verified: true,
      mine: true,
    };
  }

  function remove(user: CommunityUser, id: number): void {
    const row = q.algById.get(id) as
      { id: number; case_id: string; alg_key: string; author_id: number } | undefined;
    if (!row) throw new HttpError(404, 'Ese algoritmo no existe');
    if (row.author_id !== user.id) throw new HttpError(403, 'Solo su autor puede borrarlo');
    q.deleteAlg.run(id);
    q.deleteRatingsOfAlg.run(row.case_id, row.alg_key);
  }

  function rate(user: CommunityUser, body: Record<string, unknown>): Rating {
    const c = findCase(body.caseId);
    if (typeof body.alg !== 'string') throw new HttpError(400, 'Falta el algoritmo');
    const stars = body.stars;
    if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 0 || stars > 5) {
      throw new HttpError(400, 'La puntuación va de 1 a 5 (0 para quitarla)');
    }
    const key = algKey(body.alg);
    // Solo se puede votar un algoritmo de base o uno publicado en la comunidad
    const builtIn = c.algs.some((a) => algKey(a) === key);
    if (!builtIn && !q.algByKey.get(c.id, key)) {
      throw new HttpError(404, 'Ese algoritmo no está publicado para este caso');
    }
    if (stars === 0) q.deleteRating.run(c.id, key, user.id);
    else q.upsertRating.run(c.id, key, user.id, stars, Date.now());
    return ratingOf(c.id, key, user);
  }

  /** Atiende la ruta si es de la comunidad; devuelve `false` si no lo es. */
  return async function handle(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
  ): Promise<boolean> {
    if (!path.startsWith('/api/community/')) return false;
    const method = req.method ?? 'GET';
    const caseMatch = /^\/api\/community\/case\/([\w-]+)$/.exec(path);
    const algMatch = /^\/api\/community\/algs\/(\d+)$/.exec(path);

    if (method === 'GET' && path === '/api/community/summary') {
      const counts: Record<string, number> = {};
      for (const r of q.counts.all() as { case_id: string; n: number }[]) counts[r.case_id] = r.n;
      send(res, 200, { counts });
    } else if (method === 'GET' && caseMatch) {
      send(res, 200, caseData(findCase(caseMatch[1]), optionalUser(req)));
    } else if (method === 'POST' && path === '/api/community/algs') {
      const user = requireUser(req);
      send(res, 201, publish(user, await readJson(req)));
    } else if (method === 'DELETE' && algMatch) {
      remove(requireUser(req), Number(algMatch[1]));
      send(res, 204);
    } else if (method === 'PUT' && path === '/api/community/rating') {
      const user = requireUser(req);
      send(res, 200, rate(user, await readJson(req)));
    } else {
      throw new HttpError(404, 'Ruta no encontrada');
    }
    return true;
  };
}
