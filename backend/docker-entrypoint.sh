#!/bin/sh
set -e
python manage.py migrate --noinput
python manage.py migrate --noinput --database=jasper
if [ -n "$DJANGO_SUPERUSER_USERNAME" ] && [ -n "$DJANGO_SUPERUSER_PASSWORD" ]; then
  python manage.py createsuperuser --noinput || true
fi
if [ -n "$INCIDENT_COMMANDER_USERNAME" ] && [ -n "$INCIDENT_COMMANDER_PASSWORD" ]; then
  python manage.py create_incident_commander --username "$INCIDENT_COMMANDER_USERNAME" --password "$INCIDENT_COMMANDER_PASSWORD"
fi
if [ "$SEED_DEMO_DATA" = "1" ]; then
  python manage.py seed_demo
fi
if [ "$SEED_LIVE_MOCK_HOMES" = "1" ]; then
  python manage.py seed_live_homes
fi
if [ "$SEED_JASPER_DEMO" = "1" ]; then
  python manage.py seed_jasper
fi
exec "$@"
