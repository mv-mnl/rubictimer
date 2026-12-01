import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';

const server = createApp({ dbPath: ':memory:' });
let baseUrl = '';
let ana = '';
let beto = '';

async function api(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  ana = (await api('POST', '/api/register', { username: 'ana', password: 'secreta1' })).json.token;
  beto = (await api('POST', '/api/register', { username: 'beto', password: 'secreta1' })).json
    .token;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

// Sune desde atrás: resuelve OLL 27 y no está en la lista de base
const SUNE_BACK = "B U B' U B U2 B'";

describe('algoritmos de la comunidad', () => {
  it('publica un algoritmo válido y lo ve todo el mundo', async () => {
    const res = await api('POST', '/api/community/algs', { caseId: 'oll-27', alg: SUNE_BACK }, ana);
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({
      caseId: 'oll-27',
      alg: SUNE_BACK,
      author: 'ana',
      verified: true,
    });

    const anon = await api('GET', '/api/community/case/oll-27');
    expect(anon.json.algs).toHaveLength(1);
    expect(anon.json.algs[0].mine).toBe(false);
    const own = await api('GET', '/api/community/case/oll-27', undefined, ana);
    expect(own.json.algs[0].mine).toBe(true);

    expect((await api('GET', '/api/community/summary')).json.counts).toEqual({ 'oll-27': 1 });
  });

  it('el servidor valida con el simulador: rechaza algoritmos que no resuelven el caso', async () => {
    const wrong = await api(
      'POST',
      '/api/community/algs',
      { caseId: 'oll-27', alg: "R U R'" },
      beto,
    );
    expect(wrong.status).toBe(400);
    expect(wrong.json.error).toMatch(/rompe/);
    const other = await api(
      'POST',
      '/api/community/algs',
      { caseId: 'oll-27', alg: "R U2 R' U' R U' R'" },
      beto,
    );
    expect(other.json.error).toMatch(/otro caso/);
  });

  it('rechaza duplicados (aunque estén escritos de otra forma)', async () => {
    const dupBase = await api(
      'POST',
      '/api/community/algs',
      { caseId: 'oll-27', alg: "R U R' U R U2 R'" },
      beto,
    );
    expect(dupBase.status).toBe(409);
    // y R U R'… es el mismo que B U B'… tras la rotación
    const dupCommunity = await api(
      'POST',
      '/api/community/algs',
      { caseId: 'oll-27', alg: "y R U R' U R U2 R' y'" },
      beto,
    );
    expect(dupCommunity.status).toBe(409);
    expect(dupCommunity.json.error).toMatch(/comunidad/);
  });

  it('pide sesión para publicar y para votar', async () => {
    expect(
      (await api('POST', '/api/community/algs', { caseId: 'oll-27', alg: SUNE_BACK })).status,
    ).toBe(401);
    expect(
      (await api('PUT', '/api/community/rating', { caseId: 'oll-27', alg: SUNE_BACK, stars: 5 }))
        .status,
    ).toBe(401);
  });

  it('puntúa algoritmos de base y de la comunidad (un voto por persona)', async () => {
    const r1 = await api(
      'PUT',
      '/api/community/rating',
      { caseId: 'oll-27', alg: SUNE_BACK, stars: 5 },
      ana,
    );
    expect(r1.json).toEqual({ avg: 5, count: 1, mine: 5 });
    const r2 = await api(
      'PUT',
      '/api/community/rating',
      { caseId: 'oll-27', alg: SUNE_BACK, stars: 2 },
      beto,
    );
    expect(r2.json).toEqual({ avg: 3.5, count: 2, mine: 2 });
    // Cambiar el voto no suma otro
    const r3 = await api(
      'PUT',
      '/api/community/rating',
      { caseId: 'oll-27', alg: SUNE_BACK, stars: 4 },
      beto,
    );
    expect(r3.json).toEqual({ avg: 4.5, count: 2, mine: 4 });
    // Algoritmo de base
    const base = await api(
      'PUT',
      '/api/community/rating',
      { caseId: 'oll-27', alg: "R U R' U R U2 R'", stars: 4 },
      ana,
    );
    expect(base.json.count).toBe(1);
    // Quitar el voto
    const removed = await api(
      'PUT',
      '/api/community/rating',
      { caseId: 'oll-27', alg: "R U R' U R U2 R'", stars: 0 },
      ana,
    );
    expect(removed.json).toEqual({ avg: null, count: 0, mine: null });

    const data = await api('GET', '/api/community/case/oll-27', undefined, beto);
    const key = data.json.algs[0].key;
    expect(data.json.ratings[key]).toEqual({ avg: 4.5, count: 2, mine: 4 });
  });

  it('no deja votar algoritmos que no están publicados ni valores raros', async () => {
    expect(
      (
        await api(
          'PUT',
          '/api/community/rating',
          { caseId: 'oll-27', alg: "F U F'", stars: 3 },
          ana,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await api(
          'PUT',
          '/api/community/rating',
          { caseId: 'oll-27', alg: SUNE_BACK, stars: 9 },
          ana,
        )
      ).status,
    ).toBe(400);
    expect((await api('GET', '/api/community/case/no-existe')).status).toBe(404);
  });

  it('solo el autor puede borrar su algoritmo, y se borran sus votos', async () => {
    const { json } = await api('GET', '/api/community/case/oll-27');
    const id = json.algs[0].id;
    expect((await api('DELETE', `/api/community/algs/${id}`, undefined, beto)).status).toBe(403);
    expect((await api('DELETE', `/api/community/algs/${id}`, undefined, ana)).status).toBe(204);
    const after = await api('GET', '/api/community/case/oll-27');
    expect(after.json.algs).toHaveLength(0);
    expect(after.json.ratings).toEqual({});
  });
});
