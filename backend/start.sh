#!/bin/sh
# Runs every time the server container starts (on Render or with docker run).
set -e

# 1. Create or update the database tables
python manage.py migrate --noinput

# 2. Optional: make an admin account from environment variables, once.
#    Set DJANGO_SUPERUSER_USERNAME, DJANGO_SUPERUSER_EMAIL,
#    DJANGO_SUPERUSER_PASSWORD and DJANGO_SUPERUSER_FULL_NAME to use it.
if [ -n "$DJANGO_SUPERUSER_USERNAME" ] && [ -n "$DJANGO_SUPERUSER_PASSWORD" ]; then
  python manage.py createsuperuser --noinput 2>/dev/null || echo "Admin user already exists, skipping."
fi

# 3. Optional: fill the app with demo people and posts (SEED_DEMO=true)
if [ "$SEED_DEMO" = "true" ]; then
  python manage.py seed_demo
fi

# 4. Start the web server
exec gunicorn config.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-2}" \
  --timeout 60 \
  --access-logfile -
