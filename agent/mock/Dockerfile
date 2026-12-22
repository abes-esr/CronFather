FROM rockylinux:9-minimal

RUN microdnf -y install cronie \
 && microdnf clean all \
 && mkdir -p /scripts \
 && rm -rf /etc/cron.d/* /etc/cron.hourly /etc/cron.daily /etc/cron.weekly /etc/cron.monthly \
 && mkdir -p /etc/cron.d

COPY job.sh /scripts/job.sh
COPY tasks /etc/cron.d/tasks
COPY docker-entrypoint.sh /docker-entrypoint.sh

RUN chmod 0755 /scripts/job.sh /docker-entrypoint.sh \
 && chmod 0644 /etc/cron.d/tasks

LABEL cronfather.watch=true

ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["crond", "-n"]
