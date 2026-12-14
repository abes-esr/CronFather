INSERT INTO applications (id, name, color) VALUES
(1, 'Alpha', '#ff0000'),
(2, 'Beta', '#00ff00'),
(3, 'Gamma', NULL);

INSERT INTO agents (id, name, host, hash_token, scope) VALUES
(1, 'Agent 1', 'agent-1.local', 'testhash', 'DEV'),
(2, 'Agent 2', 'agent-2.local', 'testhash2', 'PROD');

INSERT INTO jobs (id, tag_name, display_name, crontab, application_id, agent_id, supervision_file) VALUES
(1, 'gamma-job', 'Gamma job', '* * * * *', 3, 1, '/tmp/gamma.sup');

INSERT INTO executions (id, job_id, start_timestamp, status, pid, last_time_alive) VALUES
(1, 1, '2026-01-01T10:00:00Z', 'pending', 1234, NULL);

SELECT setval(pg_get_serial_sequence('applications', 'id'), (SELECT MAX(id) FROM applications));
SELECT setval(pg_get_serial_sequence('agents', 'id'), (SELECT MAX(id) FROM agents));
SELECT setval(pg_get_serial_sequence('jobs', 'id'), (SELECT MAX(id) FROM jobs));
SELECT setval(pg_get_serial_sequence('executions', 'id'), (SELECT MAX(id) FROM executions));
