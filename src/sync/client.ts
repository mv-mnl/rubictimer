/**
 * Cliente de sincronización con la API (`server/app.ts`). Sin dependencias del
 * DOM: recibe `fetch` y el almacenamiento por parámetro.
 *
 * Funcionamiento:
 * - Los datos siempre se guardan primero en localStorage (la app funciona sin red).
 * - Cada cambio marca los datos como "pendientes" y, tras una pequeña espera,
 *   se suben con la revisión en la que se basan.
 * - Si otro navegador subió antes (409), se combinan ambas versiones y se reintenta.
 * - Al volver a la pestaña se descargan los cambios de otros navegadores.
 */
import { parseAppData, type AppData, type KeyValueStorage } from '../storage/sessions';
import { mergeAppData } from './merge';

export interface Account {
  token: string;
  username: string;
}

export type SyncStatus = 'local' | 'synced' | 'pending' | 'offline';

interface SyncMeta {
  account: Account | null;
  /** Revisión del servidor en la que se basan los datos locales. */
  revision: number;
  /** Hay cambios locales sin subir. */
  dirty: boolean;
}

export const SYNC_KEY = 'rubictimer:sync';
const PUSH_DELAY_MS = 800;
const RETRY_DELAY_MS = 15_000;

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface SyncClientOptions {
  storage: KeyValueStorage;
  getData: () => AppData;
  /** Reemplaza los datos de la app (llegaron cambios de otro navegador). */
  setData: (data: AppData) => void;
  onStatus?: (status: SyncStatus) => void;
  /** La sesión caducó o se borró en el servidor. */
  onLoggedOut?: (reason: string) => void;
  fetch?: typeof fetch;
  baseUrl?: string;
}

export class SyncClient {
  private meta: SyncMeta;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy: Promise<void> = Promise.resolve();
  private status: SyncStatus = 'local';
  private readonly opts: SyncClientOptions;
  private readonly fetchFn: typeof fetch;

  constructor(opts: SyncClientOptions) {
    this.opts = opts;
    this.fetchFn = opts.fetch ?? ((...args) => fetch(...args));
    this.meta = this.loadMeta();
    this.setStatus(this.meta.account ? (this.meta.dirty ? 'pending' : 'synced') : 'local');
  }

  get account(): Account | null {
    return this.meta.account;
  }

  get currentStatus(): SyncStatus {
    return this.status;
  }

  // ---------- Cuenta ----------

  /** Inicia sesión o crea la cuenta. Devuelve los datos guardados en el servidor (o `null`). */
  async authenticate(
    mode: 'login' | 'register',
    username: string,
    password: string,
  ): Promise<{ data: AppData | null; revision: number }> {
    const res = await this.request<{ token: string; user: { username: string } }>(
      'POST',
      `/api/${mode}`,
      { username, password },
      null,
    );
    const account = { token: res.token, username: res.user.username };
    const remote = await this.request<{ data: unknown; revision: number }>(
      'GET',
      '/api/data',
      undefined,
      account,
    );
    let data: AppData | null = null;
    if (remote.data !== null) {
      try {
        data = parseAppData(remote.data);
      } catch {
        data = null; // datos del servidor ilegibles: se sobrescriben con los locales
      }
    }
    // Aún no se guarda la cuenta: la app decide qué datos usar y llama a `adopt`
    this.pendingAccount = account;
    return { data, revision: remote.revision };
  }

  private pendingAccount: Account | null = null;

  /**
   * Completa el inicio de sesión: la app ya colocó los datos elegidos con
   * `setData`/`getData`. `upload` indica si hay que subirlos.
   */
  adopt(revision: number, upload: boolean): void {
    if (!this.pendingAccount) throw new Error('No hay inicio de sesión en curso');
    this.meta = { account: this.pendingAccount, revision, dirty: upload };
    this.pendingAccount = null;
    this.saveMeta();
    if (upload) this.schedulePush(0);
    else this.setStatus('synced');
  }

  async logout(): Promise<void> {
    const account = this.meta.account;
    this.clearAccount();
    if (account) {
      try {
        await this.request('POST', '/api/logout', undefined, account);
      } catch {
        // Sin red: el token queda en el servidor pero ya no lo tenemos
      }
    }
  }

  // ---------- Sincronización ----------

  /** Llamar después de cada cambio local (ya guardado en localStorage). */
  markDirty(): void {
    if (!this.meta.account) return;
    if (!this.meta.dirty) {
      this.meta.dirty = true;
      this.saveMeta();
    }
    this.setStatus('pending');
    this.schedulePush(PUSH_DELAY_MS);
  }

  /** Descarga cambios de otros navegadores (o sube los pendientes). */
  refresh(): Promise<void> {
    if (!this.meta.account) return Promise.resolve();
    return this.enqueue(() => (this.meta.dirty ? this.push() : this.pull()));
  }

  private schedulePush(delay: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.enqueue(() => this.push());
    }, delay);
  }

  /** Serializa las operaciones de red para no pisar revisiones. */
  private enqueue(task: () => Promise<void>): Promise<void> {
    this.busy = this.busy.then(task).catch((err) => this.handleError(err));
    return this.busy;
  }

  private async pull(): Promise<void> {
    const account = this.meta.account;
    if (!account) return;
    const remote = await this.request<{ data: unknown; revision: number }>(
      'GET',
      '/api/data',
      undefined,
      account,
    );
    if (this.meta.dirty) return this.push(); // hubo cambios mientras tanto
    if (remote.revision !== this.meta.revision && remote.data !== null) {
      this.opts.setData(parseAppData(remote.data));
      this.meta.revision = remote.revision;
      this.saveMeta();
    }
    this.setStatus('synced');
  }

  private async push(): Promise<void> {
    const account = this.meta.account;
    if (!account || !this.meta.dirty) return;
    // Lo que se sube ya no está pendiente; si cambia durante el envío, se vuelve a marcar
    this.meta.dirty = false;
    const data = this.opts.getData();
    try {
      const res = await this.request<{ revision: number }>(
        'PUT',
        '/api/data',
        { data, baseRevision: this.meta.revision },
        account,
      );
      this.meta.revision = res.revision;
    } catch (err) {
      if (err instanceof ConflictError) {
        // Otro navegador subió antes: combinar y reintentar
        const merged = mergeAppData(err.data, this.opts.getData());
        this.opts.setData(merged);
        this.meta.revision = err.revision;
        this.meta.dirty = true;
        this.saveMeta();
        return this.push();
      }
      this.meta.dirty = true;
      throw err;
    } finally {
      this.saveMeta();
    }
    this.setStatus(this.meta.dirty ? 'pending' : 'synced');
  }

  private handleError(err: unknown): void {
    if (err instanceof ApiError && err.status === 401) {
      this.clearAccount();
      this.opts.onLoggedOut?.('Tu sesión caducó. Vuelve a iniciar sesión para sincronizar.');
      return;
    }
    console.warn('Error de sincronización', err);
    this.setStatus('offline');
    if (this.meta.account) this.schedulePush(RETRY_DELAY_MS);
  }

  // ---------- HTTP ----------

  private async request<T>(
    method: string,
    path: string,
    body: unknown,
    account: Account | null,
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (account) headers.Authorization = `Bearer ${account.token}`;
    const res = await this.fetchFn(`${this.opts.baseUrl ?? ''}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (res.status === 409 && path === '/api/data') {
      const { data, revision } = json as { data: unknown; revision: number };
      throw new ConflictError(parseAppData(data), revision);
    }
    if (!res.ok) {
      const message =
        (json as { error?: string } | null)?.error ?? `Error del servidor (${res.status})`;
      throw new ApiError(res.status, message);
    }
    return json as T;
  }

  // ---------- Estado persistente ----------

  private clearAccount(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.meta = { account: null, revision: 0, dirty: false };
    this.saveMeta();
    this.setStatus('local');
  }

  private setStatus(status: SyncStatus): void {
    this.status = status;
    this.opts.onStatus?.(status);
  }

  private loadMeta(): SyncMeta {
    try {
      const raw = JSON.parse(this.opts.storage.getItem(SYNC_KEY) ?? 'null') as SyncMeta | null;
      if (
        raw &&
        typeof raw.revision === 'number' &&
        (raw.account === null ||
          (typeof raw.account?.token === 'string' && typeof raw.account.username === 'string'))
      ) {
        return { account: raw.account, revision: raw.revision, dirty: raw.dirty === true };
      }
    } catch {
      // ignorar y empezar sin cuenta
    }
    return { account: null, revision: 0, dirty: false };
  }

  private saveMeta(): void {
    this.opts.storage.setItem(SYNC_KEY, JSON.stringify(this.meta));
  }
}

class ConflictError extends Error {
  data: AppData;
  revision: number;
  constructor(data: AppData, revision: number) {
    super('Conflicto de revisión');
    this.data = data;
    this.revision = revision;
  }
}
