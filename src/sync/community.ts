/**
 * Cliente de los algoritmos de la comunidad (`server/community.ts`). Sin DOM.
 * Leer no necesita sesión; publicar, votar y borrar sí.
 */
import { ApiError } from './client';

export interface CommunityAlg {
  id: number;
  caseId: string;
  alg: string;
  key: string;
  author: string;
  createdAt: number;
  verified: true;
  mine: boolean;
}

export interface Rating {
  avg: number | null;
  count: number;
  mine: number | null;
}

export interface CaseCommunity {
  algs: CommunityAlg[];
  /** Puntuaciones por clave de algoritmo (ver `algKey`). */
  ratings: Record<string, Rating>;
}

export interface CommunityClientOptions {
  /** Token de la sesión actual, o `null` sin cuenta. */
  token: () => string | null;
  fetch?: typeof fetch;
  baseUrl?: string;
}

export class CommunityClient {
  private readonly opts: CommunityClientOptions;
  private readonly fetchFn: typeof fetch;

  constructor(opts: CommunityClientOptions) {
    this.opts = opts;
    this.fetchFn = opts.fetch ?? ((...args) => fetch(...args));
  }

  get loggedIn(): boolean {
    return this.opts.token() !== null;
  }

  async summary(): Promise<Record<string, number>> {
    return (await this.request<{ counts: Record<string, number> }>('GET', '/api/community/summary'))
      .counts;
  }

  caseData(caseId: string): Promise<CaseCommunity> {
    return this.request('GET', `/api/community/case/${encodeURIComponent(caseId)}`);
  }

  publish(caseId: string, alg: string): Promise<CommunityAlg> {
    return this.request('POST', '/api/community/algs', { caseId, alg });
  }

  async remove(id: number): Promise<void> {
    await this.request('DELETE', `/api/community/algs/${id}`);
  }

  /** `stars` de 1 a 5; 0 quita el voto. */
  rate(caseId: string, alg: string, stars: number): Promise<Rating> {
    return this.request('PUT', '/api/community/rating', { caseId, alg, stars });
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = this.opts.token();
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await this.fetchFn(`${this.opts.baseUrl ?? ''}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const message =
        (json as { error?: string } | null)?.error ?? `Error del servidor (${res.status})`;
      throw new ApiError(res.status, message);
    }
    return json as T;
  }
}
