# Cloud Explorer: one container with the API, the built web app and every data file baked in.
# Build the data first (git-ignored, ~170 MB):
#   python data/build_db.py && python data/build_embeddings.py && python data/build_controls.py

# ── 1. Web app ──────────────────────────────────────────────
FROM node:20-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# ── 2. Runtime ──────────────────────────────────────────────
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    # Never reach out to Hugging Face: the model is baked into the image.
    HF_HUB_OFFLINE=1 \
    HF_HUB_DISABLE_TELEMETRY=1 \
    CLOUD_DB=/app/data/cloud.db \
    CLOUD_EMBEDDINGS=/app/data/embeddings.npy \
    CLOUD_MODELS=/app/data/models \
    WEB_DIST=/app/web/dist \
    PORT=8080
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY api/ api/
COPY data/cloud.db data/embeddings.npy data/embeddings_ids.npy data/embeddings_meta.json data/
COPY data/models/ data/models/
COPY --from=web /web/dist web/dist

# Fail the build (not the first visitor) if a data file is missing or Ask can't load offline.
RUN ASK_WARMUP=0 python -c "from api.main import DB_PATH; from api.semantic import INDEX; \
assert DB_PATH.exists(), 'cloud.db missing'; assert INDEX.available, 'embeddings missing'; \
INDEX.load(DB_PATH); print('artifacts OK:', len(INDEX.ids), 'commands indexed')"

RUN useradd --create-home --uid 10001 app && chown -R app /app/data/models
USER app

EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn api.main:app --host 0.0.0.0 --port ${PORT} --workers 1 --proxy-headers --forwarded-allow-ips='*'"]
