# syntax=docker/dockerfile:1

FROM python:3.12-slim AS runner
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app
ENV TF_CPP_MIN_LOG_LEVEL=2
ENV ML_PORT=8000

RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
  && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py config.py ./
COPY routers ./routers
COPY middleware ./middleware
COPY handlers ./handlers
COPY services ./services
COPY repositories ./repositories
COPY schemas ./schemas
COPY utils ./utils
COPY artifacts ./artifacts

RUN useradd --create-home --shell /bin/bash appuser \
  && mkdir -p /app/.cache/keras /app/.cache/matplotlib \
  && chown -R appuser:appuser /app

USER appuser
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=45s --retries=3 \
  CMD python -c "import os, urllib.request, json; port = os.environ.get('ML_PORT', '8000'); r = urllib.request.urlopen(f'http://127.0.0.1:{port}/api/v1/health', timeout=5); d = json.loads(r.read().decode()); assert r.status == 200 and d.get('image_model_loaded') and d.get('text_models_loaded')"

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${ML_PORT:-8000}"]
