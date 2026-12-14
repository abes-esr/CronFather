-- ENUMS
CREATE TYPE job_status AS ENUM ('success', 'error', 'pending', 'blocked', 'cancelled', 'planned');


-- TABLES
CREATE TABLE IF NOT EXISTS __migrations (
    version smallint NOT NULL,
    CONSTRAINT __migrations_pkey PRIMARY KEY (version)
);

CREATE TABLE IF NOT EXISTS applications (
    id serial NOT NULL,
    name character varying COLLATE pg_catalog."default" NOT NULL,
    color character varying COLLATE pg_catalog."default",
    CONSTRAINT applications_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS agents (
    id serial NOT NULL,
    name character varying COLLATE pg_catalog."default" NOT NULL,
    host character varying COLLATE pg_catalog."default" NOT NULL,
    last_update timestamp with time zone,
    hash_token character varying COLLATE pg_catalog."default" NOT NULL,
    scope character varying COLLATE pg_catalog."default" NOT NULL,
    CONSTRAINT agents_pkey PRIMARY KEY (id),
    CONSTRAINT unique_host UNIQUE (host)
);

CREATE TABLE IF NOT EXISTS jobs (
    id serial NOT NULL,
    tag_name character varying COLLATE pg_catalog."default" NOT NULL,
    display_name character varying COLLATE pg_catalog."default" NOT NULL,
    description character varying COLLATE pg_catalog."default",
    crontab character varying COLLATE pg_catalog."default" NOT NULL,
    logfile character varying COLLATE pg_catalog."default",
    errorfile character varying COLLATE pg_catalog."default",
    application_id integer NOT NULL,
    agent_id integer NOT NULL,
    supervision_file character varying COLLATE pg_catalog."default" NOT NULL,
    CONSTRAINT jobs_pkey PRIMARY KEY (id),
    CONSTRAINT unique_tag UNIQUE (tag_name),
    CONSTRAINT job_agent FOREIGN KEY (agent_id)
        REFERENCES public.agents (id) MATCH SIMPLE
        ON UPDATE NO ACTION
        ON DELETE NO ACTION,
    CONSTRAINT job_app FOREIGN KEY (application_id)
        REFERENCES public.applications (id) MATCH SIMPLE
        ON UPDATE NO ACTION
        ON DELETE NO ACTION
);

CREATE TABLE IF NOT EXISTS executions (
    id bigserial NOT NULL,
    job_id integer NOT NULL,
    start_timestamp timestamp with time zone NOT NULL,
    status job_status NOT NULL DEFAULT 'pending'::job_status,
    pid integer,
    last_time_alive timestamp with time zone,
    CONSTRAINT executions_pkey PRIMARY KEY (id)
);
