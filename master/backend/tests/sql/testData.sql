INSERT INTO applications (id, name, color) VALUES
(1, 'Alpha', '#ff0000'),
(2, 'Beta', '#00ff00'),
(3, 'Gamma', NULL);

INSERT INTO agents (id, name, host, hash_token) VALUES
(1, 'Agent 1', 'agent-1.local', 'testhash'),
(2, 'Agent 2', 'agent-2.local', 'testhash2');

INSERT INTO jobs (id, tag_name, display_name, crontab, application_id, agent_id, supervision_file) VALUES
(1, 'gamma-job', 'Gamma job', '* * * * *', 3, 1, '/tmp/gamma.sup');

SELECT setval(pg_get_serial_sequence('applications', 'id'), (SELECT MAX(id) FROM applications));
SELECT setval(pg_get_serial_sequence('agents', 'id'), (SELECT MAX(id) FROM agents));
SELECT setval(pg_get_serial_sequence('jobs', 'id'), (SELECT MAX(id) FROM jobs));
