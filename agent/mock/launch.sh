#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
image="${CRONFATHER_MOCK_IMAGE:-cronfather-mock}"
name="${CRONFATHER_MOCK_NAME:-cronfather-mock}"
detach=1
rebuild=0

usage() {
    cat <<EOF
Build and run the CronFather mock crontab container.

The local agent watches containers labelled cronfather.watch=true and
registers the crontab jobs against the master.

job.sh writes per-run .sup files into /public/CRON/SUP (mounted from the
host) so the agent can ingest executions.

Usage: ./launch.sh [options]

  --name <name>   Container name (default: cronfather-mock)
  --fg            Run in the foreground
  --rebuild       Rebuild the image without cache
  -h, --help      Show this help

Stop: docker rm -f ${name}
EOF
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --name)
            name="${2:?missing --name value}"
            shift 2
            ;;
        --fg)
            detach=0
            shift
            ;;
        --rebuild)
            rebuild=1
            shift
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            echo "unknown argument: $1" >&2
            usage >&2
            exit 1
            ;;
    esac
done

cd "$root"

build_args=(-t "$image")
if [[ "$rebuild" -eq 1 ]]; then
    build_args+=(--no-cache)
fi
docker build "${build_args[@]}" .

if docker inspect "$name" >/dev/null 2>&1; then
    docker rm -f "$name" >/dev/null
fi

mkdir -p /public/CRON/SUP

run_args=(
    --rm
    --name "$name"
    --hostname "$name"
    -e "CRONFATHER_JOB_TAG=${name}"
    -e CRONFATHER_SUPERVISION_DIR=/public/CRON/SUP
    -v /public/CRON/SUP:/public/CRON/SUP
)
if [[ "$detach" -eq 1 ]]; then
    run_args+=(-d)
fi

docker run "${run_args[@]}" "$image"

if [[ "$detach" -eq 1 ]]; then
    echo "mock running as ${name}"
    echo "stop: docker rm -f ${name}"
fi
