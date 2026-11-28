FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN sed 's/\r$//' docker-entrypoint.sh > /usr/local/bin/app-entrypoint.sh \
    && chmod +x /usr/local/bin/app-entrypoint.sh \
    && DJANGO_DEBUG=0 python manage.py collectstatic --noinput
EXPOSE 8000
ENTRYPOINT ["sh", "/usr/local/bin/app-entrypoint.sh"]
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "1", "--threads", "6", "--timeout", "60"]
