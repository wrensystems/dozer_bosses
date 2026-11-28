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

## Run with Docker (only Docker required)
```bash
docker compose up --build
```
Open http://localhost:3000. Migrations run on startup and an admin user is created from the `DJANGO_SUPERUSER_*` values in `docker-compose.yml` (default `admin` / `admin12345` — change before any real use, along with `DJANGO_SECRET_KEY`). Admin area: http://localhost:3000/admin; Django admin: http://localhost:3000/django-admin/. Data persists in the `db-data` volume; `docker compose down -v` resets it.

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
