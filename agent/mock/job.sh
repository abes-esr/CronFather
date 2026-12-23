#!/bin/sh
set -eu

iso_now() {
    date -u +%Y-%m-%dT%H:%M:%S.%3NZ 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%SZ
}

if [ -f /scripts/supervision.env ]; then
    . /scripts/supervision.env
fi

sup_dir="${CRONFATHER_SUPERVISION_DIR:-/public/CRON/SUP}"
slug="${CRONFATHER_JOB_TAG:-}"
if [ -z "$slug" ]; then
    slug=$(hostname 2>/dev/null || echo cronfather-mock)
fi

mkdir -p "$sup_dir"

start=$(iso_now)
pid=$$
sup_file="${sup_dir}/${slug}_${start}.sup"

echo "${start};START;${pid}" >> "$sup_file"

n=1
while [ "$n" -le 3 ]; do
    sleep 2
    echo "$(iso_now);HRTBT" >> "$sup_file"
    n=$((n + 1))
done

echo "cronfather-mock $(date -u +%Y-%m-%dT%H:%M:%SZ)"

stop=$(iso_now)
echo "${stop};STOP;OK" >> "$sup_file"
echo "${stop};END;0" >> "$sup_file"
