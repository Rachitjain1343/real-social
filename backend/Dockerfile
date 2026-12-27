# Real Social API: Django + Gunicorn
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8000

WORKDIR /app

COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY . .

# Collect admin CSS/JS so WhiteNoise can serve it. The key here is only for this build step.
RUN SECRET_KEY=build-only-not-secret DEBUG=True python manage.py collectstatic --noinput \
    && sed -i 's/\r$//' start.sh && chmod +x start.sh \
    && useradd --create-home appuser && mkdir -p /app/media && chown -R appuser /app

USER appuser
EXPOSE 8000
CMD ["./start.sh"]
