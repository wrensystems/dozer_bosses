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

## Setup (not yet run)
Backend: `pip install -r requirements.txt`, `python manage.py makemigrations accounts evacuation && python manage.py migrate`, `createsuperuser` (staff = admin), `runserver`; tests: `pytest`.
Frontend: `npm install`, `npm run dev` (proxies `/api` to :8000); tests: `npm test`.
