# CronFather Master Backend
Point central de gestion des Cron.

## Configuration
Variables d'environnement à configurer :
- **APP_PORT** : Le port utilisé par l'API,
- **DATABASE_URL** : URL Postgres pour la base de données.

## Migrations de base de données
Les migrations sont dans le dossier **master/migrations**, numérotées dans l'ordre.\
Les nouvelles sont appliquées automatiquement à chaque redémarrage de l'application, ou bien via `bun migrate`.
