# syntax=docker/dockerfile:1

# ---------- Build: dependencias, lint, tests y build del frontend ----------
# Si el lint o algún test fallan, la imagen no se construye y no se despliega.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run lint && npm test && npm run build

# ---------- Runtime: solo Node (el servidor no tiene dependencias) ----------
FROM node:22-slim
ENV NODE_ENV=production \
    PORT=3001 \
    SERVE_DIST=1 \
    DB_PATH=/app/data/rubictimer.db
WORKDIR /app
# package.json: "type": "module" para ejecutar los .ts como ESM
COPY --from=build /app/package.json ./
COPY --from=build /app/server ./server
# El servidor importa src/cube y src/algorithms para validar algoritmos
COPY --from=build /app/src ./src
COPY --from=build /app/dist ./dist
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/community/summary').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.ts"]
