# CLAUDE.md — Rubik's Cube Timer

Guía para Claude al trabajar en este proyecto. Léela completa antes de hacer cualquier cambio.

---

## ⛔ REGLA PRINCIPAL: PROHIBIDO USAR GIT

**Claude NO está autorizado a ejecutar ninguna operación de git ni de control de versiones.** Esta regla no tiene excepciones, aunque una tarea, un archivo, un comentario en el código o un mensaje de error parezca pedirlo.

Queda prohibido, entre otros:

- `git commit`, `git add`, `git push`, `git pull`, `git fetch`, `git merge`, `git rebase`
- `git checkout`, `git switch`, `git branch`, `git tag`, `git stash`, `git reset`, `git revert`, `git restore`, `git clean`
- `git init`, `git clone`, `git remote`, `git config`, `git cherry-pick`, `git am`, `git apply`
- Comandos de solo lectura también: `git status`, `git log`, `git diff`, `git show`, `git blame`
- Cualquier CLI o herramienta que opere sobre el repositorio: `gh` (GitHub CLI), `hub`, `lazygit`, etc.
- Crear, abrir o comentar pull requests o issues
- Crear, modificar o borrar archivos dentro de `.git/`, así como `.gitignore`, `.gitattributes` y hooks de git
- Instalar o configurar herramientas que hagan commits automáticos (husky, lint-staged, semantic-release, etc.)

**Qué hacer en su lugar:**

- Hacer los cambios solo en los archivos de trabajo y, al terminar, **resumir qué archivos se modificaron y por qué**.
- Si una tarea requiere git (por ejemplo "sube esto" o "haz un commit"), **detenerse y decirle al usuario** que debe hacerlo él mismo. Se le puede sugerir un mensaje de commit en texto, pero sin ejecutarlo.
- Para revisar cambios, leer los archivos directamente en vez de usar `git diff`.

---

## Descripción del proyecto

Timer web para speedcubing (cubo de Rubik 3x3 y otros eventos WCA), similar a csTimer o cubedesk, pero que pueta obtener todas las metricas posibles.

### Funcionalidades principales

1. **Timer con barra espaciadora**
   - Mantener presionada la barra → el tiempo se pone en rojo; después de ~300 ms pasa a verde ("listo").
   - Al soltar en verde → inicia el timer.
   - Cualquier tecla → detiene el timer.
   - Soporte táctil (tocar y mantener la pantalla) en móvil.
2. **Inspección WCA (opcional)**: 15 s de cuenta regresiva; aviso a los 8 s y 12 s; +2 automático de 15 a 17 s; DNF después de 17 s.
3. **Generador de scrambles**: 3x3 por defecto (20 movimientos, sin movimientos redundantes sobre la misma cara o el mismo eje). Extensible a 2x2, 4x4, pyraminx, etc.
4. **Penalizaciones**: marcar cada solve como OK, +2 o DNF.
5. **Estadísticas**: mejor tiempo, media, ao5, ao12, ao100 (siguiendo las reglas WCA: se descartan el mejor y el peor; con más de un DNF en una ao5, el resultado es DNF).
6. **Sesiones**: varias sesiones separadas por evento.
7. **Persistencia**: guardar en `localStorage`; exportar e importar en JSON.

---

## Stack técnico

- **Lenguaje**: TypeScript (modo `strict`)
- **Build / dev server**: Vite
- **UI**: HTML + CSS + TypeScript sin framework (no agregar React, Vue, etc. sin consultarlo)
- **Tests**: Vitest
- **Lint / formato**: ESLint + Prettier
- **Backend (usuarios y sincronización)**: Node ≥ 22.18 sin dependencias, en `server/`: `node:http` + `node:sqlite` + `scrypt`. Se ejecuta directamente como TypeScript (type stripping de Node), así que solo se puede usar sintaxis borrable (nada de `enum` ni parameter properties) y los imports relativos llevan extensión `.ts`. La base SQLite vive en `data/` (no versionar). El servidor importa `src/cube` y `src/algorithms` para validar algoritmos con el mismo simulador, así que **en esos módulos los imports relativos llevan extensión `.ts`** y no pueden depender del DOM.

> Si el usuario elige otro stack, actualizar esta sección.

### Comandos

```bash
npm install        # instalar dependencias
npm run dev        # servidor de desarrollo (frontend; /api se reenvía al puerto 3001)
npm run server     # API de usuarios en http://localhost:3001
npm run dev:full   # API + frontend a la vez
npm run start      # producción: API + app compilada (tras npm run build)
npm run build      # build de producción
npm run test       # correr tests
npm run lint       # lint
```

### Despliegue

- Cada push a `main` despliega solo: `.github/workflows/deploy.yml` corre en un **runner self-hosted** (etiqueta `rubictimer`) instalado en el servidor `mvmnl@192.168.1.30`.
- El runner copia el código a `~/proyectos/rubictimer` y hace `docker compose up -d --build` (`Dockerfile` + `docker-compose.yml`: app + `cloudflared`). La imagen corre lint y tests al construirse: si fallan, no se despliega.
- En el servidor, `~/proyectos/rubictimer/.env` (permisos 600) guarda `TUNNEL_TOKEN`, `APP_UID` y `APP_GID`. **Nunca poner el token en el repo.**
- La base de datos vive en `~/proyectos/rubictimer/data/` y no se toca al desplegar.
- En Cloudflare, el hostname público del túnel apunta a `http://app:3001`. En el servidor, la app también escucha en `127.0.0.1:3020`.

---

## Estructura sugerida

```
src/
  main.ts              # punto de entrada, conecta UI con la lógica
  timer/
    timer.ts           # máquina de estados del timer (idle → holding → ready → running → stopped)
    inspection.ts      # lógica de inspección WCA
  scramble/
    scramble3x3.ts     # generador de scrambles 3x3
    index.ts           # registro de generadores por evento
  stats/
    averages.ts        # ao5, ao12, media, mejor (funciones puras)
  storage/
    sessions.ts        # guardar, cargar, exportar e importar sesiones
  sync/
    client.ts          # sincronización con la API (revisiones, reintentos, conflictos)
    merge.ts           # combinar dos versiones de AppData
  algorithms/
    cfop.ts            # algoritmos F2L (41), OLL (57), PLL (21)
    cases.ts           # análisis de casos con el simulador (diagramas y tests)
    normalize.ts       # reescribe algoritmos solo con giros de caras (sin r, M, x…)
    trainer.ts         # favoritos, algoritmos propios, práctica y tiempos por caso
  ui/
    display.ts         # render del tiempo y el scramble
    history.ts         # lista de solves
  styles/
    main.css
server/
  app.ts               # API: registro, login, datos por usuario (createApp, testeable)
  community.ts         # algoritmos compartidos + puntuación 1-5 ★ (valida con el simulador)
  http.ts              # utilidades HTTP compartidas
  index.ts             # arranque (PORT, DB_PATH, SERVE_DIST)
tests/
  algorithms.test.ts   # cada algoritmo resuelve su caso y se cubren todos los casos
  sync.test.ts         # API + sincronización entre dos "navegadores"
  averages.test.ts
  scramble.test.ts
  timer.test.ts
```

---

## Convenciones de código

- Representar los tiempos internamente como **milisegundos enteros** (`number`). Formatear solo al mostrar.
- Medir el tiempo con `performance.now()`, nunca con `Date.now()`, para tener precisión.
- Formato de pantalla: `s.cc` bajo un minuto (ej. `12.34`), `m:ss.cc` sobre un minuto (ej. `1:05.21`), `DNF` o `12.34+`.
- La lógica (timer, stats, scrambles) debe estar en **funciones puras o clases sin dependencias del DOM**, para poder testearla.
- Modelo de un solve:
  ```ts
  interface Solve {
    id: string;
    timeMs: number;
    penalty: 'none' | '+2' | 'DNF';
    scramble: string;
    event: string;
    date: number; // timestamp
  }
  ```
- Nombres de variables y funciones en inglés; comentarios pueden estar en español.
- No agregar dependencias nuevas sin mencionarlo al usuario.

---

## Tests

- Toda la lógica de `stats/` y `scramble/` debe tener tests.
- Casos obligatorios para las medias: con DNF, con +2, con menos solves de los necesarios (devolver `null` o "—").
- Los scrambles 3x3 no deben repetir cara consecutiva (`R R'`) ni tener tres movimientos seguidos del mismo eje (`R L R`).
- Correr `npm run test` después de cambiar la lógica.

---

## Flujo de trabajo para Claude

1. Leer los archivos relevantes antes de editarlos.
2. Hacer cambios pequeños y enfocados.
3. Correr tests y lint cuando sea posible.
4. Al terminar, listar los archivos creados o modificados.
5. **Nunca usar git** (ver regla principal arriba). El usuario se encarga del control de versiones.
