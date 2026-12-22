FROM oven/bun:1.5-alpine AS build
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
COPY --from=build /cronfather-backend /cronfather-backend
ENV NODE_ENV=production \
    APP_PORT=5169
EXPOSE 5169
CMD ["/cronfather-backend"]
