#!/bin/sh
set -e
python manage.py migrate --noinput
if [ -n "$DJANGO_SUPERUSER_USERNAME" ] && [ -n "$DJANGO_SUPERUSER_PASSWORD" ]; then
  python manage.py createsuperuser --noinput || true
fi
if [ "$SEED_DEMO_DATA" = "1" ]; then
  python manage.py seed_demo
fi
if [ "$SEED_JASPER_DEMO" = "1" ]; then
  python manage.py seed_jasper
fi
exec "$@"
