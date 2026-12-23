#!/bin/sh
set -e
printenv > /etc/environment || true
{
    printf 'CRONFATHER_JOB_TAG=%s\n' "${CRONFATHER_JOB_TAG:-$(hostname)}"
    printf 'CRONFATHER_SUPERVISION_DIR=%s\n' "${CRONFATHER_SUPERVISION_DIR:-/public/CRON/SUP}"
} > /scripts/supervision.env
crontab /etc/cron.d/tasks
exec "$@"

