FROM oven/bun:1.5-alpine AS frontend
WORKDIR /app
COPY frontend/package.json frontend/bun.lock ./
RUN bun install --frozen-lockfile
COPY frontend/ ./
ARG VITE_API_URL=/
ENV VITE_API_URL=$VITE_API_URL
RUN bun run build

FROM oven/bun:1.5-alpine AS backend
WORKDIR /src
COPY backend/package.json backend/bun.lock ./backend/
WORKDIR /src/backend
RUN bun install --frozen-lockfile
WORKDIR /src
COPY backend ./backend
COPY migrations ./migrations
WORKDIR /src/backend
RUN bun build --compile --aot --trim \
    --root /src \
    --outfile /cronfather-backend \
    --asset /src/migrations \
    --no-compile-autoload-dotenv \
    main.ts

FROM alpine:3.22
RUN apk add --no-cache libstdc++ ca-certificates
COPY --from=backend /cronfather-backend /cronfather-backend
COPY --from=frontend /app/dist /app/public
ENV NODE_ENV=production \
    APP_PORT=5169 \
    PUBLIC_DIR=/app/public
EXPOSE 5169
CMD ["/cronfather-backend"]
