# EasyEcookBook

A recipe and meal planning app: Django (`backend/`), React (`frontend/`), Postgres and MinIO, run with Docker Compose.

- Development: `docker compose up`, then http://localhost:5173
- Production: `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`, behind a proxy that adds HTTPS. Settings come from `.env`.
- The pinned MinIO images can no longer be pulled from a registry. Set `MINIO_IMAGE` and `MC_IMAGE` to use images you already have.

## Home Assistant (`local` branch only)

Links one user's meals and shopping list to a Home Assistant server on the same network.

- `python manage.py create_ha_key <email>` prints a key once. Only its hash is stored. Delete the link in the admin site to revoke it.
- The key works only under `/api/ha/`, sent as `Authorization: Bearer <key>`. A normal sign-in doesn't work there, and the key works nowhere else.
- `POST /api/ha/webhook/` registers an address to call after every change. It must be a private IP address, and the call carries no data.
- Open planner and shopping pages poll `/api/changes/` and reload when its number goes up.
- If a backup job touches `backup-status/last-success`, Home Assistant is told when the last backup ran.
