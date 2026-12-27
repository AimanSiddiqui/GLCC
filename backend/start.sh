#!/bin/sh
# Starts the server in the container. Safe to run again: both setup steps skip what is done.
set -e
python manage.py migrate --noinput
python manage.py createcachetable
exec gunicorn config.wsgi --bind "0.0.0.0:${PORT:-8000}" --workers "${WORKERS:-2}" --threads 4 \
  --worker-tmp /dev/shm --no-control-socket --timeout 60 --access-logfile -
