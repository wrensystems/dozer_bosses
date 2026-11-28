# Evacuation Planner

Mobile-friendly evacuee app plus an admin web area, React + Django REST.

```
backend/    Django + DRF API
  config/           settings, root urls
  apps/accounts/    register/login (token auth)
  apps/evacuation/  Household, members, dependents, vehicles, safety plan; admin API
  tests/            pytest tests
frontend/   React (Vite), PWA manifest
  src/pages/        Login, Dashboard, onboarding/ (survey steps), admin/ (household review)
  src/api, auth/    API client and auth context
  tests/            vitest tests
```

## API
- `POST /api/auth/register/`, `POST /api/auth/login/`, `GET /api/auth/me/`
- `GET|PUT /api/households/me/` – the evacuee's full survey (nested lists are replaced on save)
- `GET /api/admin/households/` and `/{id}/` – staff only

## Run with Docker

Install and start Docker Desktop, then run from the project directory:

```bash
docker compose up --build
```

Open http://localhost:5173. The backend is available at http://localhost:8000. Source changes are reflected in the containers, and the SQLite database persists in `backend/db.sqlite3`. This configuration is for local development only.

Stop the containers with `docker compose down`. To create an admin account, run `docker compose exec backend python manage.py createsuperuser` while the containers are running.

### Tests
```bash
docker compose exec backend pytest
docker compose exec frontend npm test
```
