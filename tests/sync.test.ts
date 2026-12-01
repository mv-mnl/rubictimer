import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { createDefaultData, createSession, type AppData } from '../src/storage/sessions';
import { SyncClient, type SyncStatus } from '../src/sync/client';
import { countSolves, mergeAppData } from '../src/sync/merge';
import type { Solve } from '../src/types';

let baseUrl = '';
const server = createApp({ dbPath: ':memory:' });

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

function api(method: string, path: string, body?: unknown, token?: string) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

let solveCounter = 0;
function solve(timeMs: number): Solve {
  solveCounter++;
  return {
    id: `solve-${solveCounter}`,
    timeMs,
    penalty: 'none',
    scramble: 'R U',
    event: '333',
    date: 1_000 + solveCounter,
  };
}

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

/** Un "navegador": sus datos, su localStorage y su cliente de sincronización. */
function browser() {
  const state = { data: createDefaultData(), statuses: [] as SyncStatus[] };
  const client = new SyncClient({
    storage: memoryStorage(),
    getData: () => state.data,
    setData: (d) => (state.data = d),
    onStatus: (s) => state.statuses.push(s),
    baseUrl,
  });
  return { state, client };
}

describe('API', () => {
  it('registra, rechaza duplicados y valida credenciales', async () => {
    const ok = await api('POST', '/api/register', { username: 'ana', password: 'secreta1' });
    expect(ok.status).toBe(201);
    expect(((await ok.json()) as { token: string }).token).toBeTruthy();

    const dup = await api('POST', '/api/register', { username: 'ANA', password: 'otra123' });
    expect(dup.status).toBe(409);

    const short = await api('POST', '/api/register', { username: 'bo', password: 'x' });
    expect(short.status).toBe(400);
  });

  it('inicia sesión solo con la contraseña correcta', async () => {
    expect((await api('POST', '/api/login', { username: 'ana', password: 'mala123' })).status).toBe(
      401,
    );
    const res = await api('POST', '/api/login', { username: 'ana', password: 'secreta1' });
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };
    const me = await api('GET', '/api/me', undefined, token);
    expect(await me.json()).toEqual({ user: { username: 'ana' } });
  });

  it('protege los datos y detecta revisiones desactualizadas', async () => {
    expect((await api('GET', '/api/data')).status).toBe(401);
    const { token } = (await (
      await api('POST', '/api/register', { username: 'beto', password: 'secreta1' })
    ).json()) as { token: string };

    expect(await (await api('GET', '/api/data', undefined, token)).json()).toEqual({
      data: null,
      revision: 0,
    });
    const data = createDefaultData();
    const first = await api('PUT', '/api/data', { data, baseRevision: 0 }, token);
    expect(await first.json()).toEqual({ revision: 1 });

    const stale = await api('PUT', '/api/data', { data, baseRevision: 0 }, token);
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { revision: number }).revision).toBe(1);

    const bad = await api('PUT', '/api/data', { data: { version: 9 }, baseRevision: 1 }, token);
    expect(bad.status).toBe(400);
  });

  it('cierra sesión invalidando el token', async () => {
    const { token } = (await (
      await api('POST', '/api/login', { username: 'beto', password: 'secreta1' })
    ).json()) as { token: string };
    expect((await api('POST', '/api/logout', undefined, token)).status).toBe(204);
    expect((await api('GET', '/api/me', undefined, token)).status).toBe(401);
  });
});

describe('SyncClient', () => {
  it('lo que se guarda en un navegador aparece en otro', async () => {
    const a = browser();
    const reg = await a.client.authenticate('register', 'carla', 'secreta1');
    expect(reg.data).toBeNull();
    a.state.data.sessions[0]!.solves.push(solve(12_340));
    a.client.adopt(reg.revision, true);
    await a.client.refresh();
    expect(a.client.currentStatus).toBe('synced');

    const b = browser();
    const login = await b.client.authenticate('login', 'carla', 'secreta1');
    expect(login.data && countSolves(login.data)).toBe(1);
    b.state.data = login.data!;
    b.client.adopt(login.revision, false);

    // B añade un solve; A lo ve al volver a la pestaña
    b.state.data.sessions[0]!.solves.push(solve(9_870));
    b.client.markDirty();
    await b.client.refresh();
    await a.client.refresh();
    expect(a.state.data.sessions[0]!.solves.map((s) => s.timeMs)).toEqual([12_340, 9_870]);
  });

  it('combina los cambios si dos navegadores guardan a la vez', async () => {
    const a = browser();
    const reg = await a.client.authenticate('register', 'dani', 'secreta1');
    a.client.adopt(reg.revision, true);
    await a.client.refresh();

    const b = browser();
    const login = await b.client.authenticate('login', 'dani', 'secreta1');
    b.state.data = login.data!;
    b.client.adopt(login.revision, false);

    a.state.data.sessions[0]!.solves.push(solve(11_000));
    b.state.data.sessions[0]!.solves.push(solve(13_000));
    a.client.markDirty();
    b.client.markDirty();
    await a.client.refresh();
    await b.client.refresh(); // 409 → combina y reintenta
    await a.client.refresh();

    for (const { state } of [a, b]) {
      expect(state.data.sessions[0]!.solves.map((s) => s.timeMs).sort()).toEqual([11_000, 13_000]);
    }
  });

  it('si el token deja de valer, vuelve al modo local sin perder datos', async () => {
    const a = browser();
    const reg = await a.client.authenticate('register', 'eva', 'secreta1');
    a.client.adopt(reg.revision, true);
    await a.client.refresh();
    const token = a.client.account!.token;
    await api('POST', '/api/logout', undefined, token);

    let reason = '';
    const b = new SyncClient({
      storage: memoryStorage(),
      getData: () => a.state.data,
      setData: () => {},
      onLoggedOut: (r) => (reason = r),
      baseUrl,
    });
    const reg2 = await b.authenticate('login', 'eva', 'secreta1');
    b.adopt(reg2.revision, false);
    await api('POST', '/api/logout', undefined, b.account!.token);
    b.markDirty();
    await b.refresh();
    expect(b.account).toBeNull();
    expect(b.currentStatus).toBe('local');
    expect(reason).toMatch(/caducó/);
  });
});

describe('mergeAppData', () => {
  function withSolves(ids: string[], sessionId = 's1'): AppData {
    const data = createDefaultData();
    data.sessions[0]!.id = sessionId;
    data.currentSessionId = sessionId;
    data.sessions[0]!.solves = ids.map((id, i) => ({ ...solve(10_000 + i), id, date: i }));
    return data;
  }

  it('une solves por id y prefiere la versión local', () => {
    const remote = withSolves(['a', 'b']);
    const local = withSolves(['b', 'c']);
    local.sessions[0]!.solves[0]!.penalty = 'DNF';
    const merged = mergeAppData(remote, local);
    const solves = merged.sessions[0]!.solves;
    expect(solves.map((s) => s.id).sort()).toEqual(['a', 'b', 'c']);
    expect(solves.find((s) => s.id === 'b')!.penalty).toBe('DNF');
  });

  it('conserva sesiones que solo existen en un lado', () => {
    const remote = withSolves(['a'], 's1');
    const local = withSolves([], 's2');
    local.sessions.push(createSession('Extra'));
    const merged = mergeAppData(remote, local);
    expect(merged.sessions).toHaveLength(3);
    expect(merged.currentSessionId).toBe('s2');
  });
});
