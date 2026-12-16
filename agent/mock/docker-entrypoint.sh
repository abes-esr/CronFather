#!/bin/sh
set -e
printenv > /etc/environment || true
crontab /etc/cron.d/tasks
exec "$@"
