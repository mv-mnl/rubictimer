import './styles/main.css';
import { formatSolve } from './format';
import { getMethod, METHODS, type PracticeMethod } from './practice/methods';
import { EVENTS, generateScramble, getEvent } from './scramble';
import {
  createDefaultData,
  createSession,
  exportData,
  importData,
  loadData,
  newId,
  saveData,
  type AppData,
  type Session,
} from './storage/sessions';
import { analyzePhases } from './stats/phases';
import { SyncClient, type SyncStatus } from './sync/client';
import { CommunityClient } from './sync/community';
import { countSolves, mergeAppData } from './sync/merge';
import { Timer, type TimerResult, type TimerState } from './timer/timer';
import type { Penalty, Solve } from './types';
import {
  phaseParts,
  renderPhaseLine,
  renderScramble,
  renderTimer,
  timerView,
  type PhasePart,
} from './ui/display';
import { AlgorithmsView } from './ui/algorithmsView';
import { renderCubePreview } from './ui/cubePreview';
import { renderHistory } from './ui/history';
import { renderPractice } from './ui/practicePanel';
import { renderStats } from './ui/statsPanel';
import { renderTrend } from './ui/trendChart';

// ---------- Elementos ----------

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Falta el elemento #${id}`);
  return el as T;
}

const els = {
  eventSelect: byId<HTMLSelectElement>('event-select'),
  sessionSelect: byId<HTMLSelectElement>('session-select'),
  newSession: byId<HTMLButtonElement>('new-session'),
  deleteSession: byId<HTMLButtonElement>('delete-session'),
  inspectionToggle: byId<HTMLInputElement>('inspection-toggle'),
  practiceSelect: byId<HTMLSelectElement>('practice-select'),
  phasePause: byId<HTMLSelectElement>('phase-pause'),
  phasePauseLabel: byId('phase-pause-label'),
  practice: byId('practice'),
  phaseLine: byId('phase-line'),
  exportBtn: byId<HTMLButtonElement>('export-btn'),
  importBtn: byId<HTMLButtonElement>('import-btn'),
  importFile: byId<HTMLInputElement>('import-file'),
  scramble: byId('scramble'),
  cubePreview: byId('cube-preview'),
  timerArea: byId('timer-area'),
  time: byId('time'),
  hint: byId('hint'),
  lastActions: byId('last-actions'),
  stats: byId('stats'),
  trend: byId('trend'),
  history: byId('history'),
  layout: document.querySelector<HTMLElement>('main.layout')!,
  viewTimer: byId<HTMLButtonElement>('view-timer'),
  viewAlgs: byId<HTMLButtonElement>('view-algs'),
  algorithms: byId('algorithms'),
  syncStatus: byId('sync-status'),
  accountBtn: byId<HTMLButtonElement>('account-btn'),
  accountDialog: byId<HTMLDialogElement>('account-dialog'),
  accountForm: byId<HTMLFormElement>('account-form'),
  accountGuest: byId('account-guest'),
  accountUser: byId('account-user'),
  accountName: byId('account-name'),
  accountSync: byId('account-sync'),
  authUsername: byId<HTMLInputElement>('auth-username'),
  authPassword: byId<HTMLInputElement>('auth-password'),
  authError: byId('auth-error'),
  authSubmit: byId<HTMLButtonElement>('auth-submit'),
  syncNow: byId<HTMLButtonElement>('sync-now'),
  logoutBtn: byId<HTMLButtonElement>('logout-btn'),
};

// ---------- Estado ----------

const storage = window.localStorage;
let data: AppData = loadData(storage);
const timer = new Timer(data.settings);
let scramble = '';

/** Método de la práctica por fases activo, o `undefined` en modo normal. */
function currentMethod(): PracticeMethod | undefined {
  return getMethod(data.settings.practiceMethod ?? undefined);
}

function applyTimerSettings(): void {
  timer.inspection = data.settings.inspection;
  timer.holdMs = data.settings.holdMs;
  timer.phases = currentMethod()?.phases.length ?? 1;
  timer.phasePauseMs = data.settings.phasePauseMs;
  timer.cancel();
}
applyTimerSettings();

function currentSession(): Session {
  const session = data.sessions.find((s) => s.id === data.currentSessionId) ?? data.sessions[0];
  if (!session) throw new Error('No hay sesiones');
  return session;
}

/** Se incrementa con cada cambio en los datos (invalida cachés derivadas). */
let revision = 0;

/** Guarda en localStorage sin marcar cambios para subir. */
function saveLocal(): void {
  revision++;
  try {
    saveData(storage, data);
  } catch (err) {
    console.error('No se pudo guardar en localStorage', err);
  }
}

/** Guarda un cambio del usuario: localmente y, con cuenta, en el servidor. */
function persist(): void {
  saveLocal();
  sync.markDirty();
}

// ---------- Sincronización con la cuenta ----------

/** Estados en los que no se deben reemplazar los datos (hay un solve en curso). */
const BUSY_STATES = new Set(['inspecting', 'holding', 'ready', 'running']);

/** Hay un solve en curso (en el timer o en la práctica de algoritmos). */
function isBusy(): boolean {
  return BUSY_STATES.has(timer.state) || BUSY_STATES.has(algorithmsView?.timerState ?? 'idle');
}
let pendingRemote: AppData | null = null;

/** Instala datos llegados de otro navegador. */
function installData(next: AppData): void {
  const sessionBefore = data.currentSessionId;
  const eventBefore = currentSession().event;
  data = next;
  applyTimerSettings();
  saveLocal();
  renderSelectors();
  renderSolves();
  algorithmsView?.refresh();
  if (data.currentSessionId !== sessionBefore || currentSession().event !== eventBefore) {
    newScramble();
  }
}

function receiveRemote(next: AppData): void {
  if (isBusy()) {
    // Esperar a que termine el solve; luego combinar para no perderlo
    pendingRemote = next;
    return;
  }
  installData(next);
}

function flushPendingRemote(): void {
  if (!pendingRemote || isBusy()) return;
  const remote = pendingRemote;
  pendingRemote = null;
  installData(mergeAppData(remote, data));
  sync.markDirty();
}

const SYNC_LABELS: Record<SyncStatus, string> = {
  local: '',
  synced: '☁ Sincronizado',
  pending: '☁ Guardando…',
  offline: '⚠ Sin conexión',
};

function renderAccount(status: SyncStatus = sync.currentStatus): void {
  const account = sync.account;
  els.syncStatus.dataset.status = status;
  els.syncStatus.textContent = SYNC_LABELS[status];
  els.syncStatus.title =
    status === 'offline'
      ? 'No se pudo conectar con el servidor. Los datos están guardados en este navegador y se subirán al reconectar.'
      : '';
  els.accountBtn.textContent = account ? `👤 ${account.username}` : 'Iniciar sesión';
  els.accountGuest.hidden = !!account;
  els.accountUser.hidden = !account;
  if (account) {
    els.accountName.textContent = account.username;
    els.accountSync.textContent =
      status === 'offline'
        ? 'Sin conexión con el servidor: los cambios se subirán al reconectar.'
        : status === 'pending'
          ? 'Subiendo cambios…'
          : 'Tus datos están sincronizados con el servidor.';
  }
}

const sync = new SyncClient({
  storage,
  getData: () => data,
  setData: receiveRemote,
  // El constructor ya avisa del estado inicial, antes de que exista `sync`
  onStatus: (status) => queueMicrotask(() => renderAccount(status)),
  onLoggedOut: (reason) => {
    renderAccount();
    alert(reason);
  },
});

// ---------- Render ----------

function newScramble(): void {
  const { event } = currentSession();
  scramble = generateScramble(event);
  renderScramble(els.scramble, scramble);
  renderCubePreview(els.cubePreview, getEvent(event)?.cubeSize, scramble);
}

function renderSelectors(): void {
  const session = currentSession();
  els.eventSelect.value = session.event;
  const options = data.sessions
    .filter((s) => s.event === session.event)
    .map((s) => new Option(`${s.name} (${s.solves.length})`, s.id));
  els.sessionSelect.replaceChildren(...options);
  els.sessionSelect.value = session.id;
  els.inspectionToggle.checked = data.settings.inspection;
  els.practiceSelect.value = data.settings.practiceMethod ?? '';
  els.phasePauseLabel.hidden = !currentMethod();
  const pause = String(data.settings.phasePauseMs);
  if (![...els.phasePause.options].some((o) => o.value === pause)) {
    els.phasePause.append(new Option(`${data.settings.phasePauseMs / 1000} s`, pause));
  }
  els.phasePause.value = pause;
}

function renderLastActions(): void {
  const last = currentSession().solves.at(-1);
  els.lastActions.hidden = !last;
  for (const btn of els.lastActions.querySelectorAll<HTMLButtonElement>('[data-penalty]')) {
    btn.classList.toggle('active', last?.penalty === btn.dataset.penalty);
  }
}

function renderSolves(): void {
  const { solves } = currentSession();
  renderPractice(els.practice, solves, currentMethod());
  renderStats(els.stats, solves);
  renderTrend(els.trend, solves);
  renderHistory(els.history, solves, { onPenalty: setPenalty, onDelete: deleteSolve });
  renderLastActions();
}

function renderAll(): void {
  renderSelectors();
  renderSolves();
  newScramble();
  algorithmsView?.refresh();
}

// ---------- Acciones sobre solves ----------

function setPenalty(id: string, penalty: Penalty): void {
  const solve = currentSession().solves.find((s) => s.id === id);
  if (!solve) return;
  solve.penalty = penalty;
  persist();
  renderSolves();
}

function deleteSolve(id: string): void {
  if (!confirm('¿Borrar este solve?')) return;
  const session = currentSession();
  session.solves = session.solves.filter((s) => s.id !== id);
  persist();
  renderSelectors();
  renderSolves();
}

function handleResult(result: TimerResult): void {
  flushPendingRemote();
  const session = currentSession();
  const solve: Solve = {
    id: newId(),
    timeMs: result.timeMs,
    penalty: result.penalty,
    scramble,
    event: session.event,
    date: Date.now(),
  };
  const method = currentMethod();
  if (result.splits && method) {
    solve.splits = result.splits;
    solve.method = method.id;
  }
  session.solves.push(solve);
  persist();
  renderSelectors();
  renderSolves();
  newScramble();
}

// ---------- Entrada: teclado y táctil ----------

function isFormControl(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  );
}

function press(): void {
  const result = timer.press(performance.now());
  if (result) handleResult(result);
}

/** Un timer que se controla con el teclado: el principal o el de práctica de algoritmos. */
interface KeyTimer {
  readonly state: TimerState;
  press(now: number): void;
  release(now: number): void;
  cancel(): void;
}

const mainKeyTimer: KeyTimer = {
  get state() {
    return timer.state;
  },
  press: () => press(),
  release: (now) => timer.release(now),
  cancel: () => timer.cancel(),
};

/** A qué timer van las teclas: depende de la vista; ninguno con un diálogo abierto. */
function keyTimer(): KeyTimer | null {
  if (els.accountDialog.open) return null;
  if (currentView === 'timer') return mainKeyTimer;
  const view = algorithmsView;
  if (view?.isPracticing) {
    return {
      get state() {
        return view.timerState;
      },
      press: (now) => view.press(now),
      release: (now) => view.release(now),
      cancel: () => view.cancel(),
    };
  }
  return null;
}

document.addEventListener('keydown', (e) => {
  const target = keyTimer();
  if (!target) return;
  // Con el timer en marcha, cualquier tecla lo detiene (o cierra la fase actual)
  if (target.state === 'running') {
    e.preventDefault();
    if (e.repeat) return; // mantener una tecla no debe cerrar varias fases
    target.press(performance.now());
    return;
  }
  if (isFormControl(e.target)) return;
  if (e.code === 'Escape') {
    target.cancel();
    return;
  }
  if (e.code !== 'Space') return;
  e.preventDefault();
  if (e.repeat) return;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  target.press(performance.now());
});

document.addEventListener('keyup', (e) => {
  if (e.code !== 'Space') return;
  const target = keyTimer();
  if (!target) return;
  e.preventDefault();
  target.release(performance.now());
});

els.timerArea.addEventListener(
  'touchstart',
  (e) => {
    e.preventDefault();
    press();
  },
  { passive: false },
);

els.timerArea.addEventListener(
  'touchend',
  (e) => {
    e.preventDefault();
    timer.release(performance.now());
  },
  { passive: false },
);

// El navegador puede cancelar el toque (gesto del sistema, llamada…): no dejar el hold colgado
els.timerArea.addEventListener('touchcancel', () => timer.cancel());

// Si la ventana pierde el foco a mitad de un hold, no dejarlo colgado
window.addEventListener('blur', () => {
  timer.cancel();
  algorithmsView?.cancel();
});

// ---------- Controles ----------

for (const event of EVENTS) els.eventSelect.append(new Option(event.name, event.id));
for (const method of METHODS) {
  els.practiceSelect.append(new Option(`Fases: ${method.name}`, method.id));
}

els.practiceSelect.addEventListener('change', () => {
  data.settings.practiceMethod = els.practiceSelect.value || null;
  applyTimerSettings();
  persist();
  renderSelectors();
  renderSolves();
  els.practiceSelect.blur();
});

els.phasePause.addEventListener('change', () => {
  data.settings.phasePauseMs = Number(els.phasePause.value);
  applyTimerSettings();
  persist();
  els.phasePause.blur();
});

els.eventSelect.addEventListener('change', () => {
  const eventId = els.eventSelect.value;
  let session = data.sessions.find((s) => s.event === eventId);
  if (!session) {
    session = createSession(`${getEvent(eventId)?.name ?? eventId} 1`, eventId);
    data.sessions.push(session);
  }
  data.currentSessionId = session.id;
  persist();
  renderAll();
  els.eventSelect.blur();
});

els.sessionSelect.addEventListener('change', () => {
  data.currentSessionId = els.sessionSelect.value;
  persist();
  renderAll();
  els.sessionSelect.blur();
});

els.newSession.addEventListener('click', () => {
  const event = currentSession().event;
  const count = data.sessions.filter((s) => s.event === event).length;
  const name = prompt(
    'Nombre de la nueva sesión',
    `${getEvent(event)?.name ?? event} ${count + 1}`,
  );
  els.newSession.blur();
  if (!name) return;
  const session = createSession(name.trim() || 'Sesión', event);
  data.sessions.push(session);
  data.currentSessionId = session.id;
  persist();
  renderAll();
});

els.deleteSession.addEventListener('click', () => {
  els.deleteSession.blur();
  const session = currentSession();
  if (!confirm(`¿Borrar la sesión "${session.name}" y sus ${session.solves.length} solves?`)) {
    return;
  }
  data.sessions = data.sessions.filter((s) => s.id !== session.id);
  const next =
    data.sessions.find((s) => s.event === session.event) ??
    createSession(`${getEvent(session.event)?.name ?? session.event} 1`, session.event);
  if (!data.sessions.includes(next)) data.sessions.push(next);
  data.currentSessionId = next.id;
  persist();
  renderAll();
});

els.inspectionToggle.addEventListener('change', () => {
  data.settings.inspection = els.inspectionToggle.checked;
  timer.inspection = data.settings.inspection;
  timer.cancel();
  persist();
  els.inspectionToggle.blur();
});

els.lastActions.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  const last = currentSession().solves.at(-1);
  if (!btn || !last) return;
  btn.blur();
  if (btn.dataset.action === 'delete') deleteSolve(last.id);
  else if (btn.dataset.penalty) setPenalty(last.id, btn.dataset.penalty as Penalty);
});

els.exportBtn.addEventListener('click', () => {
  els.exportBtn.blur();
  const blob = new Blob([exportData(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `rubictimer-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

els.importBtn.addEventListener('click', () => {
  els.importBtn.blur();
  els.importFile.click();
});

els.importFile.addEventListener('change', async () => {
  const file = els.importFile.files?.[0];
  els.importFile.value = '';
  if (!file) return;
  try {
    const imported = importData(await file.text());
    const total = imported.sessions.reduce((n, s) => n + s.solves.length, 0);
    if (
      !confirm(
        `Se importarán ${imported.sessions.length} sesiones (${total} solves) y se reemplazarán los datos actuales. ¿Continuar?`,
      )
    ) {
      return;
    }
    data = imported;
    applyTimerSettings();
    persist();
    renderAll();
  } catch (err) {
    alert(`No se pudo importar: ${err instanceof Error ? err.message : String(err)}`);
  }
});

// ---------- Vistas: timer / algoritmos ----------

const community = new CommunityClient({ token: () => sync.account?.token ?? null });

type View = 'timer' | 'algorithms';
let currentView: View = 'timer';
let algorithmsView: AlgorithmsView | null = null;

function showView(view: View): void {
  currentView = view;
  timer.cancel();
  els.viewTimer.classList.toggle('active', view === 'timer');
  els.viewAlgs.classList.toggle('active', view === 'algorithms');
  document.body.classList.toggle('view-algs', view === 'algorithms');
  els.layout.hidden = view !== 'timer';
  els.algorithms.hidden = view !== 'algorithms';
  algorithmsView?.cancel();
  if (view === 'algorithms' && !algorithmsView) {
    algorithmsView = new AlgorithmsView(els.algorithms, {
      prefs: () => data.algs,
      save: () => persist(),
      holdMs: () => data.settings.holdMs,
      community,
      username: () => sync.account?.username ?? null,
      requestLogin: () => els.accountBtn.click(),
    });
    algorithmsView.render();
  }
  if (location.hash !== (view === 'algorithms' ? '#algoritmos' : '')) {
    history.replaceState(null, '', view === 'algorithms' ? '#algoritmos' : location.pathname);
  }
}

els.viewTimer.addEventListener('click', () => {
  els.viewTimer.blur();
  showView('timer');
});
els.viewAlgs.addEventListener('click', () => {
  els.viewAlgs.blur();
  showView('algorithms');
});

// ---------- Cuenta ----------

let authMode: 'login' | 'register' = 'login';

function setAuthMode(mode: 'login' | 'register'): void {
  authMode = mode;
  for (const btn of els.accountForm.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  }
  els.authSubmit.textContent = mode === 'login' ? 'Entrar' : 'Crear cuenta';
  els.authPassword.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  els.authError.textContent = '';
}

els.accountBtn.addEventListener('click', () => {
  els.accountBtn.blur();
  timer.cancel();
  renderAccount();
  els.authError.textContent = '';
  els.accountDialog.showModal();
  if (!sync.account) els.authUsername.focus();
});

els.accountForm.addEventListener('click', (e) => {
  const target = (e.target as HTMLElement).closest('button');
  if (!target) return;
  if (target.dataset.mode) setAuthMode(target.dataset.mode as 'login' | 'register');
  if (target.hasAttribute('data-close')) els.accountDialog.close();
});

els.accountForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sync.account) return;
  const username = els.authUsername.value.trim();
  const password = els.authPassword.value;
  if (!username || password.length < 6) {
    els.authError.textContent = 'Escribe tu usuario y una contraseña de al menos 6 caracteres.';
    return;
  }
  els.authSubmit.disabled = true;
  els.authError.textContent = '';
  try {
    const remote = await sync.authenticate(authMode, username, password);
    const localCount = countSolves(data);
    let upload: boolean;
    if (!remote.data) {
      // Cuenta nueva (o vacía): se sube lo que hay en este navegador
      upload = true;
    } else if (
      localCount > 0 &&
      confirm(
        `Este navegador tiene ${localCount} solves guardados sin cuenta.\n\n` +
          `Aceptar: agregarlos a tu cuenta.\nCancelar: descartarlos y usar solo los de la cuenta.`,
      )
    ) {
      data = mergeAppData(remote.data, data);
      upload = true;
    } else {
      data = remote.data;
      upload = false;
    }
    applyTimerSettings();
    saveLocal();
    sync.adopt(remote.revision, upload);
    renderAll();
    els.authPassword.value = '';
    els.accountDialog.close();
  } catch (err) {
    els.authError.textContent =
      err instanceof TypeError
        ? 'No se pudo conectar con el servidor. ¿Está corriendo `npm run server`?'
        : err instanceof Error
          ? err.message
          : String(err);
  } finally {
    els.authSubmit.disabled = false;
  }
});

els.syncNow.addEventListener('click', () => {
  void sync.refresh();
});

els.logoutBtn.addEventListener('click', async () => {
  const pending = sync.currentStatus === 'pending' || sync.currentStatus === 'offline';
  const message = pending
    ? 'Hay cambios que aún no se subieron al servidor y se perderán. ¿Cerrar sesión de todos modos?'
    : 'Tus datos quedan guardados en tu cuenta. Este navegador volverá a empezar vacío. ¿Cerrar sesión?';
  if (!confirm(message)) return;
  await sync.logout();
  data = createDefaultData();
  applyTimerSettings();
  saveLocal();
  renderAll();
  els.accountDialog.close();
});

// Traer cambios de otros navegadores al volver a la pestaña, al reconectar y cada 30 s
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void sync.refresh();
});
window.addEventListener('online', () => void sync.refresh());
setInterval(() => {
  if (document.visibilityState === 'visible' && !isBusy()) {
    void sync.refresh();
  }
}, 30_000);

// ---------- Bucle de render ----------

const FOCUS_STATES = new Set(['inspecting', 'ready', 'running']);

/** Media por fase de los solves anteriores al último (para comparar el último con ella). */
let meansCache: { key: string; means: (number | null)[] } | null = null;
function previousPhaseMeans(method: PracticeMethod): (number | null)[] {
  const { id, solves } = currentSession();
  const key = `${revision}:${id}:${method.id}`;
  if (meansCache?.key !== key) {
    const means = analyzePhases(solves.slice(0, -1), method).phases.map((p) => p.mean);
    meansCache = { key, means };
  }
  return meansCache.means;
}

/** Qué mostrar bajo el tiempo en la práctica por fases. */
function currentPhaseParts(last: Solve | undefined): PhasePart[] | null {
  const method = currentMethod();
  if (!method) return null;
  if (timer.state === 'running') return phaseParts(method.phases, timer.splits, true);
  // Tras un solve: desglose del último; en reposo: la secuencia de fases como guía
  if (timer.state === 'stopped' && last?.method === method.id && last.splits) {
    return phaseParts(method.phases, last.splits, false, previousPhaseMeans(method));
  }
  return phaseParts(method.phases, [], false);
}

function frame(): void {
  const now = performance.now();
  timer.update(now);
  flushPendingRemote();
  const last = currentSession().solves.at(-1);
  const restText = timer.state === 'stopped' && last ? formatSolve(last) : '0.00';
  renderTimer(els.time, els.hint, timerView(timer, now, restText));
  renderPhaseLine(els.phaseLine, currentPhaseParts(last));
  document.body.classList.toggle('timing', FOCUS_STATES.has(timer.state));
  algorithmsView?.frame(now);
  requestAnimationFrame(frame);
}

renderAll();
renderAccount();
showView(location.hash === '#algoritmos' ? 'algorithms' : 'timer');
void sync.refresh();
requestAnimationFrame(frame);
