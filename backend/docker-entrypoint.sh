#!/bin/sh
set -e
# No migrations are committed yet, so generate them on startup.
python manage.py makemigrations accounts evacuation --noinput
python manage.py migrate --noinput
if [ -n "$DJANGO_SUPERUSER_USERNAME" ] && [ -n "$DJANGO_SUPERUSER_PASSWORD" ]; then
  python manage.py createsuperuser --noinput || true
fi
exec "$@"
