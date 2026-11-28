# IAPGo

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
There are no resident accounts for now: the app opens on a welcome screen at `/welcomeScreen` (`/` and unknown paths redirect there; it explains how the app helps you and your family evacuate a wildfire safely and stay informed about alerts, including social media ones, with a **Get started** button) that leads to the pre-evacuation questionnaire at `/initalSurvey` (e.g. http://localhost:3000/initalSurvey; the correctly spelled `/initialSurvey` redirects there, and direct loads/refreshes work because nginx and Vite fall back to `index.html`). Steps: primary contact, residents in the home (names, ages, phone/email), home address, other family to register (children/elderly), vehicles, and an 8-section safety plan. The first save creates a household in the database and returns a private `access_token`, which the browser stores (localStorage) and sends as `X-Household-Token`; each later step updates that household, and returning on the same device reloads and edits it. The browser also remembers which step you were on, so reloading resumes there. The saved-plan link is per browser *and per address*: http://localhost:3000 (Docker), http://localhost:5173 (dev) and a different browser each hold their own, and clearing browser storage or wiping the database (`docker compose down -v`) loses it (you'll see a notice and start a new plan; old rows stay in the database for admins). Staff sign in at `/admin/login` to review households.

### Safety plan
The stored safety plan follows the structure of the Government of Canada's [Make an emergency plan](https://www.canada.ca/en/services/policing/emergencies/preparedness/get-prepared/make-plan/emergency-plan-form.html) form (guidance paraphrased): escape routes, meeting places, children, special health needs, pets, regional risks, emergency contacts, and safe-home instructions (shut-offs, extinguisher, floor drain). Field definitions and help text live in `frontend/src/pages/onboarding/safetyPlanSections.js`; the matching columns are on `SafetyPlan` in the backend. The plan can be printed from the evacuation stage and the admin household page.

### Evacuation alerts
1. A staff user opens **Evacuation notices** (`/admin/notices`) and issues a notice (title + message). Only one notice is active at a time; issuing a new one ends the previous.
2. Resident apps poll `GET /api/notices/active/` every 10 seconds (push notifications are future work). While a notice is active the app takes residents to the **evacuation stage** at `/evacuation` (any other resident route redirects there; a direct load or refresh of `/evacuation` works, and without an active notice it redirects to the welcome screen): an alert banner showing why (the admin must give a reason when issuing a notice), the status form (Are you in a safe location? What do you have? Medical attention? Transportation?), and the resident's safety plan.
3. Submissions are saved per household per notice (`EvacuationResponse`; resubmitting updates it). The admin page lists responses live and highlights households that are not safe, need medical attention, or lack transportation.
4. Staff end the evacuation with **End evacuation**; residents return to the questionnaire.

**After pulling this change run `docker compose down -v` once** (it adds migration 0003; use `down -v` only if you don't need existing data) or simply `docker compose up --build`, which applies migrations on start.

### Progress and review
A stepper at the top shows every step (done = check mark, current = ringed, upcoming = muted) and any step can be opened directly; unsaved edits are kept and saved when you move. Fields validate inline (green check when valid, message for bad email/phone/number). **Review my information** opens a summary of all answers (including unsaved ones) grouped by section, with status badges and an Edit button per section; closing it returns to the step you were on. Step definitions and completion rules live in `frontend/src/pages/onboarding/surveyModel.js`.

### Pets
The "Other family & pets" step also registers pets (name, type, breed, count, special needs/medication, carrier needed, vet contact). They are stored per household (`Pet`, migration 0004; replaced on save like other lists), shown in the review panel, the admin household page and the printable plan during an evacuation. The evacuation status form is unchanged.

### Review my safety plan and demo data
Once the safety plan has content and you have reached the last step (or finished), a **Review my safety plan** button appears above the stepper and on the Done page. It opens `/safetyPlan`, a read-only, printable view with an Edit button per section. Stepper circles turn dark with a check only for steps that hold data; empty or skipped steps stay white.

To see a fully filled-in example, use the dev stack (`docker compose -f docker-compose.dev.yml up --build`), which seeds a demo household (`SEED_DEMO_DATA=1`; idempotent, resets the demo each start). Open http://localhost:5173/initalSurvey?demo=00000000-0000-4000-8000-00000000d3a0 then click **Review my safety plan**. Without Docker: `python manage.py seed_demo`. The production-style compose does not seed; set `SEED_DEMO_DATA: "1"` on the backend to enable it. The demo token is public, so never seed real deployments.

### Help
A floating **Help** button is shown on every screen (resident, evacuation stage and admin). It opens a short dialog summarising the four welcome-screen points; close it with the Close button, Escape or by clicking outside.

### Look and feel
All screens share one theme: design tokens (colours, fonts) live at the top of `frontend/src/styles.css`, and `frontend/src/components/Shell.jsx` provides the common header/footer. Use the `btn`, `btn-secondary`, `btn-danger`, `alert`, `notice` and `table-wrap` classes for new UI so it stays consistent.

## API
- `POST /api/auth/login/` (staff), `GET /api/auth/me/`
- `POST /api/households/` – create a household (anonymous); returns `access_token`
- `GET|PUT /api/households/me/` (header `X-Household-Token`) – the evacuee's full survey (nested lists are replaced on save)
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
