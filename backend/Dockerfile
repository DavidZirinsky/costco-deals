FROM python:3.12-slim-bookworm

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    jq \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ARG REQUIREMENTS_FILE=requirements.txt

COPY . .

RUN pip install -r ${REQUIREMENTS_FILE}

RUN rm -rf /root/.cache

RUN groupadd -g 1000 appuser && \
    useradd -u 1000 -g appuser -s /bin/bash -m appuser

RUN chown -R appuser:appuser /app

ENV PYTHONPATH=/app

# Switch to the non-root user
USER appuser

ENV PORT=${PORT:-8080}

CMD exec uvicorn src.app:app --host 0.0.0.0 --port $PORT ${UVICORN_RELOAD:+--reload}