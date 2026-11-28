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
On the admin dashboard, a large **Send Notice** bar is shown only to **Incident Commanders**: staff users in the Django group `Incident Commander` (the API returns `is_incident_commander` on `/api/auth/me/` and login, and that, not the role picked at sign-in, decides what the UI shows). The backend enforces it too: issuing or ending a notice (`POST /api/admin/notices/`, `.../deactivate/`) and everything below returns 403 for other staff. Reading notices/households stays available to any staff.

**Incident Commander login (demo):** `commander` / `commander12345` (seeded by `python manage.py seed_jasper`, which both Docker compose files run on start via `SEED_JASPER_DEMO=1`; public demo credentials, never seed real deployments). Sign in at `/admin/login` (pick the Incident Commander role, any ID field is the username), then open **Send Notice** (`/admin/send-notice`).

**Send notice map (Jasper wildfire example):** a Leaflet + OpenStreetMap map (no API key; tiles load from tile.openstreetmap.org in the browser) centred on Jasper, Alberta (52.8737, -118.0814) shows every geocoded household. `seed_jasper` creates 52 clearly fake households ("... (MOCK)", `780-555-xxxx` phones, `@mock.invalid` emails, real Jasper street names, made-up numbers) around the townsite and a few outlying homes (Pyramid Lake Rd, Hwy 93 S, Hwy 16 E); it is idempotent. Households have `latitude`/`longitude` (migration 0012; set by admins or seed data, never by residents; there is no live geocoder yet). Press **Draw area**, click the map to add points, **Finish area**; homes inside turn red and are counted (client-side preview; the server repeats the point-in-polygon check on send). Then either:
- **Send evacuation notice**: creates an `EvacuationNotice` scoped to those households (`area_polygon`, `households`; unscoped notices still go to everyone). Only the targeted households' `GET /api/notices/active/` (with their `X-Household-Token`) returns it, so only they enter `/evacuation`. One notice is active at a time, so it replaces the previous one.
- **Send mock SMS**: records an `SmsMessage` with one `SmsRecipient` per home that has a phone (household phone, else alternate); homes without one are counted in `skipped_no_phone`. This is a **mock**: no SMS provider is called, the UI shows "DEMO – mock SMS" with the recipient list and a log.

API (Incident Commander only): `GET /api/admin/map/households/`, `POST /api/admin/send-to-area/` (`{polygon: [[lat, lng], ...], action: "notice"|"sms", title, reason, message}`), `GET /api/admin/sms/`. Existing databases need `docker compose up --build` (runs migration 0012 and the seed).

1. A staff user opens **Evacuation notices** (`/admin/notices`) and issues a notice (title + message). Only one notice is active at a time; issuing a new one ends the previous.
2. Resident apps poll `GET /api/notices/active/` every 10 seconds (push notifications are future work). While a notice is active the app takes residents to the **evacuation stage** at `/evacuation` (any other resident route redirects there; a direct load or refresh of `/evacuation` always works (both states have a checklist-style **Open my safety plan** dropdown inside the calm "Stay calm. Take a deep breath." card showing your saved plan read-only, which keeps your check-in answers when opened or closed): without an active notice it shows the Jasper National Park / Town of Jasper, Alberta wildfire evacuation order (22 July 2024) with the order, Highway 16 and Highway 93 closures and reception locations as reported by Global News, Fire Fighting in Canada and Parks Canada, with a "Source / last updated" line (edit it in `frontend/src/config/evacuationScenario.js`; reception-centre street addresses and any Hinton or Edmonton centre could not be confirmed, so they are not listed) with working check-in questions, whose answers are saved against the device's anonymous household via `PUT /api/households/me/checkin/` (latest answers are prefilled on return); admins read them, linked to the device ID, at `GET /api/admin/checkins/`): a calm, reassuring tone ("Stay calm. Take a deep breath." with the safety plan dropdown), an alert banner showing why (the admin must give a reason when issuing a notice), the status form (Do you need emergency services? Have you had something to eat/drink recently? (Yes, I've eaten / Yes, I've had water or drinks / No, nothing recently; stored in the existing `has_food` / `has_water` fields, so no migration) Transportation?; the medical-attention question was removed from the form, its stored `needs_medical` field is kept for existing data), and the resident's safety plan.
3. Submissions are saved per household per notice (`EvacuationResponse`; resubmitting updates it). The admin page lists responses live and highlights households that need emergency services, (for older answers) need medical attention, or lack transportation.
4. Staff end the evacuation with **End evacuation**; residents return to the questionnaire.

**If Submit on /evacuation says "We could not send your answers just yet"** your Docker containers are probably running an older backend image that lacks the check-in endpoint or migrations 0006-0009. Rebuild and restart: `docker compose up --build` (add `-d` for background); migrations are applied on start, and your data is kept.

**After pulling this change run `docker compose down -v` once** (it adds migration 0003; use `down -v` only if you don't need existing data) or simply `docker compose up --build`, which applies migrations on start.

### Progress and review
A stepper at the top shows every step (done = check mark, current = ringed, upcoming = muted) and any step can be opened directly; unsaved edits are kept and saved when you move. Fields validate inline (green check when valid, message for bad email/phone/number). **Review my information** opens a page styled like **Review my safety plan** (eyebrow, large title, Back to questionnaire, household heading, bold section headings each with an Edit button and two-column label/value rows, plus status badges; no checkboxes) summarising all answers including unsaved ones; closing it returns to the step you were on. Step definitions and completion rules live in `frontend/src/pages/onboarding/surveyModel.js`.

### Mock 911 call
On `/evacuation`, answering **Yes** to "Do you need emergency services?" starts a 5-second countdown (with a **Cancel mock call** button) and then a **simulated** 911 call, with an animated phone icon (decorative; animation is disabled for `prefers-reduced-motion`). This is a demo only: it is labelled "DEMO – this is a mock call" on screen and never dials, uses no `tel:` link and makes no telephony calls. If the countdown completes, the check-in is saved with `mock_911_at` (migration 0008; set by the server, cleared when the answer changes to No), which admins see in `GET /api/admin/checkins/` and in the notice responses table.

### Emergency services question
The status form asks "Do you need emergency services?" (`needs_emergency_services`, migration 0007; replaces `is_safe`, existing answers are inverted). Answers are stored with the household's UUID (`device_id`) and contact details, readable by admins at `GET /api/admin/checkins/`.

### Box breathing
The calm card on `/evacuation` has a small 4-4-4-4 box-breathing animation (a dot traces a square; the text label cycles Breathe in / Hold / Breathe out / Hold every 4 seconds). It is CSS only, the visual is `aria-hidden`, and with `prefers-reduced-motion` it is static and shows the full "Breathe in 4 · Hold 4 · Breathe out 4 · Hold 4 seconds" cue instead.

### Evacuation route question
The check-in also asks **Are you using your evacuation route?** (Yes/No, required in the form, after the transportation question). It is stored as `using_evacuation_route` on `DeviceCheckIn` and `EvacuationResponse` (migration 0010; nullable so existing rows stay "not answered"), returned by `/api/admin/checkins/` and the notice responses, and shown as a "Using route" column in the admin table.

### Family and pets accounted for
The check-in asks **Is your family and pets accounted for?** as a checklist built from the initial survey (members, registered dependents, pets; sample names on the no-notice preview; a single "everyone" checkbox if nothing is registered). It is optional and prefilled on return. The ticks are saved as `family_accounted` with the offered names in `family_roster` (JSON lists on `DeviceCheckIn`/`EvacuationResponse`, migration 0011; existing rows get empty lists). Admins get `accounted_summary` (e.g. "2 of 3 accounted") and `not_accounted` on `/api/admin/checkins/` and notice responses, shown in the responses table. **Are you using your evacuation route?** is the last question before Submit.

### Sharing location
After **Submit** on `/evacuation` a dialog asks (optionally) to share the device's location with local governments and emergency responders, explaining the benefits (faster response, resources routed to you, welfare checks) and what is shared. **Share my location** calls the browser Geolocation API and saves latitude, longitude, accuracy and time (`SharedLocation`, migration 0009, linked to the household UUID and contact info) via `PUT /api/households/me/location/`, which rejects anything without `consent: true`; **Not now** saves nothing and the answers stay submitted. Denied or unavailable geolocation shows a calm message. Admins see `location` on `GET /api/admin/checkins/` and in the notice responses table. `DELETE /api/households/me/location/` removes it.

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
- `GET /api/notices/active/` – the active evacuation notice or `null` (public, polled)
- `GET|PUT /api/notices/active/response/` (header `X-Household-Token`) – the household's status form for the active notice
- `GET|POST /api/admin/notices/`, `POST /api/admin/notices/{id}/deactivate/`, `GET /api/admin/notices/{id}/responses/` – staff only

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

### Sticky titles

On the questionnaire the current step title (e.g. "Step 4 of 13") stays pinned to the top of the screen while you scroll a long step, and in the "Review my information" panel each section title stays pinned while you scroll through that section.

### Safety plan checklist

While the `/evacuation` plan dropdown is open, its "Open my safety plan" header stays pinned to the top of the screen as you scroll, so you can close it from anywhere.

On `/safetyPlan` and in the `/evacuation` plan dropdown, every item in the safety plan (and each pet) has a real checkbox. Ticks are stored in the browser (localStorage) per household, so they persist on that device; the boxes also show when printing. The admin household view stays read-only.
