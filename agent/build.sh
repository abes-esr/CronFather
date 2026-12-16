#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
cd "$root"

host="$(rustc -vV | awk '/^host:/{print $2}')"
target="${TARGET:-$host}"

usage() {
    cat <<EOF
Build a size-optimized cronfather-agent binary.

Usage: ./build.sh [--target <triple>] [--el7]

  --target <triple>  Cargo target (default: host, currently ${host})
  --el7              Build in CentOS 7 (glibc 2.17) via Docker, for pivoine-prod
  TARGET             Same as --target

The binary only runs on that OS and CPU. A glibc (gnu) Linux build also needs
a glibc at least as new as the machine that compiled it. For a static Linux
binary that does not depend on the build distro, use:

  rustup target add x86_64-unknown-linux-musl
  ./build.sh --target x86_64-unknown-linux-musl

EL7 (CentOS 7 / glibc 2.17), e.g. pivoine-prod:

  ./build.sh --el7
  docker build -f Dockerfile.el7 -o dist/el7 .

Output: dist/<target>/cronfather-agent  or  dist/el7/cronfather-agent
EOF
}

el7=0

while [[ $# -gt 0 ]]; do
    case "$1" in
        --target)
            target="${2:?missing --target value}"
            shift 2
            ;;
        --el7)
            el7=1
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

if [[ "$el7" -eq 1 ]]; then
    echo "building cronfather-agent for EL7 (CentOS 7, glibc 2.17)"
    docker build -f Dockerfile.el7 -o dist/el7 .
    out="dist/el7/cronfather-agent"
    size="$(du -h "$out" | awk '{print $1}')"
    echo "wrote ${out} (${size})"
    if command -v file >/dev/null; then
        file "$out"
    fi
    if command -v objdump >/dev/null; then
        echo -n "max GLIBC "
        objdump -T "$out" 2>/dev/null | grep -oE 'GLIBC_[0-9.]+' | sort -Vu | tail -1
    fi
    exit 0
fi

echo "building cronfather-agent for ${target} (host ${host})"
cargo build --release -p cronfather-agent --target "$target"

src="target/${target}/release/cronfather-agent"
out="dist/${target}/cronfather-agent"
mkdir -p "$(dirname "$out")"
cp -f "$src" "$out"

if command -v strip >/dev/null && [[ "$target" == "$host" ]]; then
    strip --strip-all "$out"
fi

size="$(du -h "$out" | awk '{print $1}')"
echo "wrote ${out} (${size})"
if command -v file >/dev/null; then
    file "$out"
fi
if command -v ldd >/dev/null && [[ "$target" == *-linux-gnu ]]; then
    ldd "$out" || true
fi
