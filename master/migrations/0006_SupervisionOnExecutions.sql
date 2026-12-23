ALTER TABLE executions
    ADD COLUMN supervision text;

ALTER TABLE executions
    ADD CONSTRAINT unique_job_start UNIQUE (job_id, start_timestamp);

ALTER TABLE jobs
    DROP COLUMN supervision_file;
