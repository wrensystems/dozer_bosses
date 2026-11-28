# Evacuation Planner

Mobile-friendly evacuee app plus an admin web area, React + Django REST.

```
backend/    Django + DRF API
  config/           settings, root urls
  apps/accounts/    staff login (token auth)
  apps/evacuation/  Household, members, dependents, vehicles, safety plan; admin API
  tests/            pytest tests
frontend/   React (Vite), PWA manifest
  src/pages/        onboarding/ (questionnaire steps), Done, Login (admin only), admin/ (household review)
  src/api, auth/    API client and auth context
  tests/            vitest tests
```

## User flow
There are no resident accounts for now: the app opens directly on the pre-evacuation questionnaire at `/`. Steps: primary contact, residents in the home (names, ages, phone/email), home address, other family to register (children/elderly), vehicles, and safety plan (muster point, evacuation routes). The first save creates a household in the database and returns a private `access_token`, which the browser stores (localStorage) and sends as `X-Household-Token`; each later step updates that household, and returning on the same device reloads and edits it. The browser also remembers which step you were on, so reloading resumes there. The saved-plan link is per browser *and per address*: http://localhost:3000 (Docker), http://localhost:5173 (dev) and a different browser each hold their own, and clearing browser storage or wiping the database (`docker compose down -v`) loses it (you'll see a notice and start a new plan; old rows stay in the database for admins). Staff sign in at `/admin/login` to review households.

## API
- `POST /api/auth/login/` (staff), `GET /api/auth/me/`
- `POST /api/households/` – create a household (anonymous); returns `access_token`
- `GET|PUT /api/households/me/` (header `X-Household-Token`) – the evacuee's full survey (nested lists are replaced on save)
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
- Rebuild (`up --build`) only when dependencies change (`requirements.txt`, `package.json`) or a Dockerfile changes. After model changes, create a migration (`docker compose -f docker-compose.dev.yml exec backend python manage.py makemigrations`), commit it, and restart the backend so it is applied.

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
- If saving fails with a 500 after pulling updates, your Docker volume may hold an old database schema: run `docker compose down -v` and start again (this wipes saved data).
- Migrations are committed in the repo and applied automatically on startup; data persists in the `db-data` volume.

## Run on localhost (without Docker)

Requires Python 3.10+ and Node 18+. Use two terminals.

### Backend (http://localhost:8000)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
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
Open http://localhost:5173. Vite proxies `/api` to the backend on port 8000. Residents land directly on the questionnaire; sign in with the superuser account at http://localhost:5173/admin/login to reach the admin area. On a phone on the same network, use `npm run dev -- --host` and open the printed network URL.

### Tests
```bash
cd backend && pytest
cd frontend && npm test
```
