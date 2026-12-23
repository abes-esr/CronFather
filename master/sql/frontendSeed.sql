DELETE FROM executions
WHERE job_id IN (SELECT id FROM jobs WHERE tag_name LIKE 'demo-%');
DELETE FROM jobs WHERE tag_name LIKE 'demo-%';
DELETE FROM agents WHERE host LIKE 'demo-%';


INSERT INTO agents (name, host, last_update, last_response) VALUES
('Thèses PROD', 'demo-theses-prod.local', NOW() - INTERVAL '2 minutes', NOW() - INTERVAL '2 minutes'),
('Thèses DEV', 'demo-theses-dev.local', NOW() - INTERVAL '35 minutes', NOW() - INTERVAL '35 minutes'),
('STAR STEP PROD', 'demo-starstep-prod.local', NOW() - INTERVAL '4 days', NOW() - INTERVAL '4 days'),
('STAR STEP DEV', 'demo-starstep-dev.local', NOW() - INTERVAL '9 days', NOW() - INTERVAL '9 days'),
('Dégat PROD', 'demo-degat-prod.local', NOW() - INTERVAL '12 days', NOW() - INTERVAL '12 days');


INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id
)
SELECT
    'demo-theses-harvest',
    'Moissonnage Thèses',
    'Moissonnage quotidien des notices',
    '0 2 * * *',
    '/var/log/theses-harvest.log',
    '/var/log/theses-harvest.err',
    a.id,
    ag.id
FROM applications a
JOIN agents ag ON ag.host = 'demo-theses-prod.local'
WHERE a.name = 'Theses';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id
)
SELECT
    'demo-theses-index',
    'Indexation Thèses',
    'Indexation Solr après moissonnage',
    '30 3 * * *',
    '/var/log/theses-index.log',
    '/var/log/theses-index.err',
    a.id,
    ag.id
FROM applications a
JOIN agents ag ON ag.host = 'demo-theses-dev.local'
WHERE a.name = 'Theses';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id
)
SELECT
    'demo-star-import',
    'Import STAR STEP',
    'Import des fichiers STEP',
    '0 1 * * 1-5',
    '/var/log/star-import.log',
    '/var/log/star-import.err',
    a.id,
    ag.id
FROM applications a
JOIN agents ag ON ag.host = 'demo-starstep-prod.local'
WHERE a.name = 'STAR STEP';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id
)
SELECT
    'demo-star-export',
    'Export STAR STEP',
    NULL,
    '0 5 * * *',
    NULL,
    NULL,
    a.id,
    ag.id
FROM applications a
JOIN agents ag ON ag.host = 'demo-starstep-dev.local'
WHERE a.name = 'STAR STEP';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id
)
SELECT
    'demo-degat-sync',
    'Sync Dégat',
    'Synchronisation des référentiels',
    '*/15 * * * *',
    '/var/log/degat-sync.log',
    '/var/log/degat-sync.err',
    a.id,
    ag.id
FROM applications a
JOIN agents ag ON ag.host = 'demo-degat-prod.local'
WHERE a.name = 'Dégat dégat';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id
)
SELECT
    'demo-degat-cleanup',
    'Purge Dégat',
    'Purge des fichiers temporaires',
    '0 4 * * 0',
    '/var/log/degat-cleanup.log',
    NULL,
    a.id,
    ag.id
FROM applications a
JOIN agents ag ON ag.host = 'demo-degat-prod.local'
WHERE a.name = 'Dégat dégat';


CREATE FUNCTION pg_temp.iso_z(ts timestamptz) RETURNS text
LANGUAGE sql
AS $$
  SELECT to_char(timezone('UTC', ts), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
SELECT j.id, t.start_ts, 'success', 11001, t.alive_ts,
  pg_temp.iso_z(t.start_ts) || ';START;11001' || E'\n' ||
  pg_temp.iso_z(t.start_ts + INTERVAL '2 minutes') || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.start_ts + INTERVAL '4 minutes') || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';STOP;OK' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';END;0'
FROM jobs j
CROSS JOIN LATERAL (
  SELECT NOW() - INTERVAL '6 hours' AS start_ts,
         NOW() - INTERVAL '5 hours 50 minutes' AS alive_ts
) t
WHERE j.tag_name = 'demo-theses-harvest';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
SELECT j.id, t.start_ts, 'pending', 11002, t.alive_ts,
  pg_temp.iso_z(t.start_ts) || ';START;11002' || E'\n' ||
  pg_temp.iso_z(t.start_ts + INTERVAL '1 minute') || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';HRTBT'
FROM jobs j
CROSS JOIN LATERAL (
  SELECT NOW() - INTERVAL '25 minutes' AS start_ts,
         NOW() - INTERVAL '20 seconds' AS alive_ts
) t
WHERE j.tag_name = 'demo-theses-harvest';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
SELECT j.id, t.start_ts, 'success', 12001, t.alive_ts,
  pg_temp.iso_z(t.start_ts) || ';START;12001' || E'\n' ||
  pg_temp.iso_z(t.start_ts + INTERVAL '4 minutes') || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';STOP;OK' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';END;0'
FROM jobs j
CROSS JOIN LATERAL (
  SELECT NOW() - INTERVAL '1 day' AS start_ts,
         NOW() - INTERVAL '1 day' + INTERVAL '8 minutes' AS alive_ts
) t
WHERE j.tag_name = 'demo-theses-index';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
SELECT j.id, t.start_ts, 'error', 12002, t.alive_ts,
  pg_temp.iso_z(t.start_ts) || ';START;12002' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';END;1'
FROM jobs j
CROSS JOIN LATERAL (
  SELECT NOW() - INTERVAL '2 hours' AS start_ts,
         NOW() - INTERVAL '1 hour 50 minutes' AS alive_ts
) t
WHERE j.tag_name = 'demo-theses-index';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
SELECT j.id, t.start_ts, 'success', 21001, t.alive_ts,
  pg_temp.iso_z(t.start_ts) || ';START;21001' || E'\n' ||
  pg_temp.iso_z(t.start_ts + INTERVAL '10 minutes') || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';STOP;OK' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';END;0'
FROM jobs j
CROSS JOIN LATERAL (
  SELECT NOW() - INTERVAL '3 days' AS start_ts,
         NOW() - INTERVAL '3 days' + INTERVAL '20 minutes' AS alive_ts
) t
WHERE j.tag_name = 'demo-star-import';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '8 hours', 'blocked', NULL, NULL
FROM jobs j WHERE j.tag_name = 'demo-star-import';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '12 hours', 'cancelled', 22001, NOW() - INTERVAL '12 hours' + INTERVAL '2 minutes'
FROM jobs j WHERE j.tag_name = 'demo-star-export';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '10 minutes', 'planned', NULL, NULL
FROM jobs j WHERE j.tag_name = 'demo-star-export';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
SELECT j.id, t.start_ts, 'success', 31001, t.alive_ts,
  pg_temp.iso_z(t.start_ts) || ';START;31001' || E'\n' ||
  pg_temp.iso_z(t.start_ts + INTERVAL '2 minutes') || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';STOP;OK' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';END;0'
FROM jobs j
CROSS JOIN LATERAL (
  SELECT NOW() - INTERVAL '45 minutes' AS start_ts,
         NOW() - INTERVAL '40 minutes' AS alive_ts
) t
WHERE j.tag_name = 'demo-degat-sync';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
SELECT j.id, t.start_ts, 'pending', 31002, t.alive_ts,
  pg_temp.iso_z(t.start_ts) || ';START;31002' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';HRTBT'
FROM jobs j
CROSS JOIN LATERAL (
  SELECT NOW() - INTERVAL '14 minutes' AS start_ts,
         NOW() - INTERVAL '5 seconds' AS alive_ts
) t
WHERE j.tag_name = 'demo-degat-sync';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
SELECT j.id, t.start_ts, 'error', 32001, t.alive_ts,
  pg_temp.iso_z(t.start_ts) || ';START;32001' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';STOP;Erreur nettoyage' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';END;1'
FROM jobs j
CROSS JOIN LATERAL (
  SELECT NOW() - INTERVAL '7 days' AS start_ts,
         NOW() - INTERVAL '7 days' + INTERVAL '1 minute' AS alive_ts
) t
WHERE j.tag_name = 'demo-degat-cleanup';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
SELECT j.id, t.start_ts, 'success', 32002, t.alive_ts,
  pg_temp.iso_z(t.start_ts) || ';START;32002' || E'\n' ||
  pg_temp.iso_z(t.start_ts + INTERVAL '2 minutes') || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';HRTBT' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';STOP;OK' || E'\n' ||
  pg_temp.iso_z(t.alive_ts) || ';END;0'
FROM jobs j
CROSS JOIN LATERAL (
  SELECT NOW() - INTERVAL '2 days' AS start_ts,
         NOW() - INTERVAL '2 days' + INTERVAL '4 minutes' AS alive_ts
) t
WHERE j.tag_name = 'demo-degat-cleanup';
