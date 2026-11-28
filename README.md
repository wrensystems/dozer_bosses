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

## User flow
After signing up or signing in, residents who haven't finished are sent straight to the pre-evacuation questionnaire: primary contact, residents in the home (names, ages, phone/email), home address, other family to register (children/elderly), vehicles, and safety plan (muster point, evacuation routes). Each step is saved to the database as they continue; returning later reloads their saved answers for editing.

## API
- `POST /api/auth/register/`, `POST /api/auth/login/`, `GET /api/auth/me/`
- `GET|PUT /api/households/me/` – the evacuee's full survey (nested lists are replaced on save)
- `GET /api/admin/households/` and `/{id}/` – staff only

## Develop with Docker (hot reload)
```bash
docker compose -f docker-compose.dev.yml up --build     # start (add -d for background)
docker compose -f docker-compose.dev.yml logs -f        # logs
docker compose -f docker-compose.dev.yml down           # stop (add -v to wipe the dev database)
```
- Frontend (Vite): http://localhost:5173 — backend API: http://localhost:8000/api/ — Django admin: http://localhost:8000/django-admin/
- `./backend` and `./frontend` are mounted into the containers: Django `runserver` and Vite reload automatically when you edit code.
- Admin login: `admin` / `admin12345`. The dev database lives in its own volume, separate from the production-style stack.
- Rebuild (`up --build`) only when dependencies change (`requirements.txt`, `package.json`) or a Dockerfile changes. After model changes, restart the backend (`docker compose -f docker-compose.dev.yml restart backend`) so migrations are generated and applied.

## Run with Docker (only Docker required)

Production-style: no source mounts, code is baked into the images, so rebuild after any change.

| Task | Command |
| --- | --- |
| Build and run (foreground) | `docker compose up --build` |
| Run in background | `docker compose up --build -d` |
| View logs | `docker compose logs -f` (or `docker compose logs -f backend`) |
| Rebuild after code changes | `docker compose up --build -d` |
| Stop and remove containers | `docker compose down` |
| Stop and also wipe the database | `docker compose down -v` |

- App: http://localhost:3000 (nginx serves the frontend and proxies `/api/` to the backend)
- Admin area: http://localhost:3000/admin
- Django admin: http://localhost:3000/django-admin/
- Admin login: `admin` / `admin12345` (set by `DJANGO_SUPERUSER_*` in `docker-compose.yml`; change it and `DJANGO_SECRET_KEY` before any real use)
- Migrations run automatically on startup; data persists in the `db-data` volume.

## Run on localhost (without Docker)

Requires Python 3.10+ and Node 18+. Use two terminals.

### Backend (http://localhost:8000)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python manage.py makemigrations accounts evacuation
python manage.py migrate
python manage.py createsuperuser   # staff account = admin user
python manage.py runserver
```
API: http://localhost:8000/api/ — Django admin: http://localhost:8000/django-admin/

### Frontend (http://localhost:5173)
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173. Vite proxies `/api` to the backend on port 8000. Evacuees register on the login page; sign in with the superuser account to reach the admin area at http://localhost:5173/admin. On a phone on the same network, use `npm run dev -- --host` and open the printed network URL.

### Tests
```bash
cd backend && pytest
cd frontend && npm test
```
