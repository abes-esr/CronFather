<img src="./master/frontend/src/assets/CronFather.png" align="left" width="88" alt="CronFather" />

# CronFather

Supervision des jobs cron, des containers Docker et des exécutions.

<br clear="all" />

CronFather centralise le suivi des tâches planifiées : un **master** (API + interface) reçoit les informations d’un ou plusieurs **agents** installés sur les machines qui exécutent les crons.

## Fonctionnement

```mermaid
flowchart LR
  crontab[Crontab hôte] --> agent[Agent]
  docker[Containers watchés] --> agent
  sup["Fichiers .sup"] --> agent
  agent -->|"HTTP + WebSocket"| master[Master]
  master --> db[(PostgreSQL)]
  ui[Interface web] --> master
```

### Master

Le master (Bun + Vue) expose l’API `/api/v1`, sert l’interface et persiste les données dans PostgreSQL. Les migrations du dossier `master/migrations` s’appliquent au démarrage.

L’interface permet de suivre les agents, les jobs (crontab hôte ou Docker), les exécutions et les erreurs, et de prévisualiser les fichiers `.log` / `.error` / `.sup` via l’agent.

### Agent

L’agent (Rust) tourne sur chaque hôte. Il s’enregistre auprès du master avec `CRONFATHER_HOST` (identité unique de la machine) puis :

- lit la crontab hôte et enregistre les jobs ;
- surveille les containers Docker étiquetés `cronfather.watch=true`, lit leur crontab interne et enregistre les jobs (tag `{container}{script}`, par ex. `cronfather-mock/scripts/job.sh`) ;
- scanne un dossier de **supervision** (fichiers `.sup`) et pousse les exécutions ;
- reste connecté en WebSocket (Socket.IO) pour le ping, le fetch des jobs et la lecture de fichiers.

Un même `tag_name` ne peut appartenir qu’à un seul agent. Si un job existe déjà pour un autre `CRONFATHER_HOST`, l’enregistrement est refusé (HTTP 403).

### Supervision

Les jobs peuvent écrire un fichier `{slug}_{ISO8601}.sup` dans le dossier surveillé par l’agent. Format des lignes :

```
DT;START;PID
DT;HRTBT
DT;STOP;RETOUR APPLI
DT;END;CODE RETOUR
```

`HEARTBEAT` est accepté comme alias de `HRTBT`. L’agent ingère le fichier, crée ou met à jour l’exécution, et le supprime une fois la ligne `END` présente.

## Installation locale

Prérequis : [Bun](https://bun.sh), PostgreSQL 16, [Rust](https://rustup.rs) (agent).

### Master

```bash
cp master/backend/.env.template master/backend/.env
# renseigner DATABASE_URL (et éventuellement APP_PORT)
cd master/backend && bun install && bun dev
```

Interface (dev) :

```bash
cp master/frontend/.env.template master/frontend/.env
# VITE_API_URL=http://localhost:5169
cd master/frontend && bun install && bun run dev
```

L’API écoute par défaut sur le port `5169`, le front Vite sur `1312`.

### Agent

```bash
cp agent/.env.template agent/.env
# CRONFATHER_MASTER_URL, CRONFATHER_HOST, CRONFATHER_NAME
cd agent && cargo run -p cronfather-agent
```

## Docker

Images publiées : [`abesesr/cronfather-master`](https://hub.docker.com/r/abesesr/cronfather-master) et [`abesesr/cronfather-agent`](https://hub.docker.com/r/abesesr/cronfather-agent) (tags `main`, `develop`). Les Dockerfiles de build sont `master/Dockerfile` et `agent/Dockerfile`.

### Master

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: cronfather
      POSTGRES_PASSWORD: cronfather
      POSTGRES_DB: cronfather
    volumes:
      - ./pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U cronfather -d cronfather"]
      interval: 5s
      timeout: 5s
      retries: 10

  master:
    image: abesesr/cronfather-master:main
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "5169:5169"
    environment:
      DATABASE_URL: postgres://cronfather:cronfather@db:5432/cronfather
      APP_PORT: "5169"
```

### Agent

Monter le socket Docker pour surveiller les containers, et le fichier crontab de l’utilisateur hôte.

```yaml
services:
  agent:
    image: abesesr/cronfather-agent:main
    extra_hosts:
      - host.docker.internal:host-gateway
    environment:
      CRONFATHER_MASTER_URL: http://cronfather.example.local:5169
      CRONFATHER_HOST: cron-host-1
      CRONFATHER_NAME: cron-host-1
      CRONFATHER_CRONTAB_PATH: /crontab
      CRONFATHER_SUPERVISION_FOLDER: /supervision
      DOCKER_HOST: unix:///var/run/docker.sock
      USER: deploy
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - /var/spool/cron/crontabs/deploy:/crontab:ro
      - /public/CRON/SUP:/supervision
```

Les containers à suivre doivent porter le label `cronfather.watch=true`.

## Variables d’environnement

### Master

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | URL PostgreSQL (obligatoire). |
| `APP_PORT` | Port HTTP de l’API et de l’UI servie (défaut `5169` en image, `3000` si non défini). |
| `PUBLIC_DIR` | Dossier des fichiers statiques du front (défaut `/app/public` dans l’image). |
| `NODE_ENV` | `production` dans l’image Docker. |
| `SLACK_BOT_TOKEN` | Jeton Bot Slack (optionnel, notifications). |
| `SLACK_CHANNEL` | Canal Slack (optionnel). |
| `VITE_API_URL` | URL de l’API pour le front **au build**. En image unifiée : `/` (même origine). En dev : `http://localhost:5169`. |

### Agent

| Variable | Rôle |
| --- | --- |
| `CRONFATHER_MASTER_URL` | URL du master (obligatoire), ex. `http://localhost:5169`. |
| `CRONFATHER_HOST` | Identité de l’agent (unique). Défaut : hostname de la machine. |
| `CRONFATHER_NAME` | Nom affiché. Défaut : la valeur de `CRONFATHER_HOST`. |
| `CRONFATHER_CRONTAB_PATH` | Fichier crontab à lire. Vide : `/var/spool/cron/crontabs/$USER`, puis `/var/spool/cron/$USER`, puis `crontab -l`. |
| `CRONFATHER_CRONTAB_SYNC_INTERVAL_SECS` | Intervalle de relecture / enregistrement des jobs (défaut `3600`). |
| `CRONFATHER_SUPERVISION_FOLDER` | Dossier des fichiers `.sup`. Non défini : pas d’ingest. |
| `CRONFATHER_SUPERVISION_INTERVAL_SECS` | Intervalle de scan du dossier (défaut `30`). |
| `DOCKER_HOST` | Socket Docker (défaut image : `unix:///var/run/docker.sock`). |
| `USER` / `LOGNAME` | Utilisateur pour résoudre la crontab spool si le chemin n’est pas fixé. |
| `RUST_LOG` | Niveau de logs tracing (ex. `info`). |
