DELETE FROM executions
WHERE job_id IN (SELECT id FROM jobs WHERE tag_name LIKE 'demo-%');
DELETE FROM jobs WHERE tag_name LIKE 'demo-%';
DELETE FROM agents WHERE host LIKE 'demo-%';


INSERT INTO agents (name, host, hash_token, scope, last_update) VALUES
('Thèses PROD', 'demo-theses-prod.local', 'demo-hash-theses-prod', 'PROD', NOW() - INTERVAL '2 minutes'),
('Thèses DEV', 'demo-theses-dev.local', 'demo-hash-theses-dev', 'DEV', NOW() - INTERVAL '35 minutes'),
('STAR STEP PROD', 'demo-starstep-prod.local', 'demo-hash-starstep-prod', 'PROD', NOW() - INTERVAL '4 days'),
('STAR STEP DEV', 'demo-starstep-dev.local', 'demo-hash-starstep-dev', 'DEV', NOW() - INTERVAL '9 days'),
('Dégat PROD', 'demo-degat-prod.local', 'demo-hash-degat-prod', 'PROD', NOW() - INTERVAL '12 days');


INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id, supervision_file
)
SELECT
    'demo-theses-harvest',
    'Moissonnage Thèses',
    'Moissonnage quotidien des notices',
    '0 2 * * *',
    '/var/log/theses-harvest.log',
    '/var/log/theses-harvest.err',
    a.id,
    ag.id,
    '/var/run/theses-harvest.sup'
FROM applications a
JOIN agents ag ON ag.host = 'demo-theses-prod.local'
WHERE a.name = 'Theses';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id, supervision_file
)
SELECT
    'demo-theses-index',
    'Indexation Thèses',
    'Indexation Solr après moissonnage',
    '30 3 * * *',
    '/var/log/theses-index.log',
    '/var/log/theses-index.err',
    a.id,
    ag.id,
    '/var/run/theses-index.sup'
FROM applications a
JOIN agents ag ON ag.host = 'demo-theses-dev.local'
WHERE a.name = 'Theses';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id, supervision_file
)
SELECT
    'demo-star-import',
    'Import STAR STEP',
    'Import des fichiers STEP',
    '0 1 * * 1-5',
    '/var/log/star-import.log',
    '/var/log/star-import.err',
    a.id,
    ag.id,
    '/var/run/star-import.sup'
FROM applications a
JOIN agents ag ON ag.host = 'demo-starstep-prod.local'
WHERE a.name = 'STAR STEP';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id, supervision_file
)
SELECT
    'demo-star-export',
    'Export STAR STEP',
    NULL,
    '0 5 * * *',
    NULL,
    NULL,
    a.id,
    ag.id,
    '/var/run/star-export.sup'
FROM applications a
JOIN agents ag ON ag.host = 'demo-starstep-dev.local'
WHERE a.name = 'STAR STEP';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id, supervision_file
)
SELECT
    'demo-degat-sync',
    'Sync Dégat',
    'Synchronisation des référentiels',
    '*/15 * * * *',
    '/var/log/degat-sync.log',
    '/var/log/degat-sync.err',
    a.id,
    ag.id,
    '/var/run/degat-sync.sup'
FROM applications a
JOIN agents ag ON ag.host = 'demo-degat-prod.local'
WHERE a.name = 'Dégat dégat';

INSERT INTO jobs (
    tag_name, display_name, description, crontab,
    logfile, errorfile, application_id, agent_id, supervision_file
)
SELECT
    'demo-degat-cleanup',
    'Purge Dégat',
    'Purge des fichiers temporaires',
    '0 4 * * 0',
    '/var/log/degat-cleanup.log',
    NULL,
    a.id,
    ag.id,
    '/var/run/degat-cleanup.sup'
FROM applications a
JOIN agents ag ON ag.host = 'demo-degat-prod.local'
WHERE a.name = 'Dégat dégat';


INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '6 hours', 'success', 11001, NOW() - INTERVAL '5 hours 50 minutes'
FROM jobs j WHERE j.tag_name = 'demo-theses-harvest';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '25 minutes', 'pending', 11002, NOW() - INTERVAL '20 seconds'
FROM jobs j WHERE j.tag_name = 'demo-theses-harvest';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '1 day', 'success', 12001, NOW() - INTERVAL '1 day' + INTERVAL '8 minutes'
FROM jobs j WHERE j.tag_name = 'demo-theses-index';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '2 hours', 'error', 12002, NOW() - INTERVAL '1 hour 50 minutes'
FROM jobs j WHERE j.tag_name = 'demo-theses-index';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '3 days', 'success', 21001, NOW() - INTERVAL '3 days' + INTERVAL '20 minutes'
FROM jobs j WHERE j.tag_name = 'demo-star-import';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '8 hours', 'blocked', NULL, NULL
FROM jobs j WHERE j.tag_name = 'demo-star-import';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '12 hours', 'cancelled', 22001, NOW() - INTERVAL '12 hours' + INTERVAL '2 minutes'
FROM jobs j WHERE j.tag_name = 'demo-star-export';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '10 minutes', 'planned', NULL, NULL
FROM jobs j WHERE j.tag_name = 'demo-star-export';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '45 minutes', 'success', 31001, NOW() - INTERVAL '40 minutes'
FROM jobs j WHERE j.tag_name = 'demo-degat-sync';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '14 minutes', 'pending', 31002, NOW() - INTERVAL '5 seconds'
FROM jobs j WHERE j.tag_name = 'demo-degat-sync';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '7 days', 'error', 32001, NOW() - INTERVAL '7 days' + INTERVAL '1 minute'
FROM jobs j WHERE j.tag_name = 'demo-degat-cleanup';

INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive)
SELECT j.id, NOW() - INTERVAL '2 days', 'success', 32002, NOW() - INTERVAL '2 days' + INTERVAL '4 minutes'
FROM jobs j WHERE j.tag_name = 'demo-degat-cleanup';
