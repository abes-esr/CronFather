ALTER TABLE agents
    ADD COLUMN IF NOT EXISTS scope character varying COLLATE pg_catalog."default" NOT NULL DEFAULT '';
