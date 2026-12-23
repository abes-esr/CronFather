FROM rust:1.97-alpine AS build
RUN apk add --no-cache musl-dev
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY client ./client
COPY agent ./agent
RUN cargo build --release -p cronfather-agent \
 && mv target/release/cronfather-agent /cronfather-agent

FROM scratch
COPY --from=build /lib/ld-musl-*.so.1 /lib/
COPY --from=build /cronfather-agent /cronfather-agent
ENV DOCKER_HOST=unix:///var/run/docker.sock \
    CRONFATHER_CRONTAB_SYNC_INTERVAL_SECS=3600 \
    CRONFATHER_SUPERVISION_INTERVAL_SECS=30 \
    RUST_LOG=info
ENTRYPOINT ["/cronfather-agent"]
