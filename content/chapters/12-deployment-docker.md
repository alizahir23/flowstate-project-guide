---
title: 12. Deployment & Docker
description: Dockerfile, docker-compose local dev, ECS deploy pipeline, env vars.
priority: medium
tags: [docker, ecs, deploy]
---

## Docker — why?

| Benefit | For Flowstate |
|---------|---------------|
| Same image everywhere | Dev laptop = ECS production |
| Isolated dependencies | Python 3.11, system libs bundled |
| Easy scaling | ECS runs N copies of same image |
| Reproducible builds | Dockerfile is source of truth |

## Dockerfile (multi-stage)

```dockerfile
# Build stage
FROM python:3.11-slim AS builder
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Runtime stage
FROM python:3.11-slim
WORKDIR /app
COPY --from=builder /usr/local/lib/python3.11/site-packages /usr/local/lib/python3.11/site-packages
COPY . .
ENV PYTHONUNBUFFERED=1
EXPOSE 8000
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "2"]
```

## Local development (docker-compose)

```yaml
services:
  db:
    image: postgres:15
    environment:
      POSTGRES_DB: flowstate
      POSTGRES_USER: flowstate
      POSTGRES_PASSWORD: localdev
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data

  api:
    build: .
    ports:
      - "8000:8000"
    environment:
      DATABASE_URL: postgres://flowstate:localdev@db:5432/flowstate
      JWT_SECRET: local-dev-secret
      DEBUG: "true"
    depends_on:
      - db
    volumes:
      - .:/app  # hot reload in dev

volumes:
  pgdata:
```

**Local Postgres** mimics RDS. Same Django migrations apply to both.

## Production deploy flow

```
1. git push → CI (GitHub Actions)
2. Run tests
3. docker build → tag with git SHA
4. docker push → ECR
5. Update ECS task definition (new image)
6. ECS rolling deploy (min healthy 100%, max 200%)
7. Run migrations (one-off ECS task or startup hook)
8. Health check passes on ALB → traffic routes to new tasks
```

## Environment variables (production)

| Variable | Source | Purpose |
|----------|--------|---------|
| `DB_HOST` | SSM | RDS endpoint |
| `DB_NAME` | SSM | Database name |
| `DB_USER` | SSM | RDS username |
| `DB_PASSWORD` | SSM | RDS password |
| `JWT_SECRET` | SSM | Sign access tokens |
| `AWS_STORAGE_BUCKET_NAME` | env | S3 bucket |
| `CLOUDFRONT_DOMAIN` | env | CDN domain for URLs |
| `ALLOWED_HOSTS` | env | Django host header |
| `CORS_ALLOWED_ORIGINS` | env | Frontend URL |

**Never** commit secrets to git. Use SSM Parameter Store or ECS task definition secrets.

## ECS task definition essentials

```json
{
  "family": "flowstate-api",
  "cpu": "512",
  "memory": "1024",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "containerDefinitions": [{
    "name": "api",
    "image": "<account>.dkr.ecr.ap-south-1.amazonaws.com/flowstate:latest",
    "portMappings": [{ "containerPort": 8000 }],
    "healthCheck": {
      "command": ["CMD-SHELL", "curl -f http://localhost:8000/health/ || exit 1"]
    },
    "secrets": [
      { "name": "DB_PASSWORD", "valueFrom": "arn:aws:ssm:...:parameter/flowstate/db-password" }
    ]
  }]
}
```

## Health check endpoint

```python
# config/urls.py
path('health/', lambda r: JsonResponse({'status': 'ok'}))
```

ALB uses this to route only to healthy tasks.

## Migrations on deploy

Option A — startup script:
```bash
python manage.py migrate --noinput && gunicorn ...
```

Option B — separate one-off ECS task before service update (safer for large migrations).

## Static files & S3

Production: `django-storages` with S3 backend for `DEFAULT_FILE_STORAGE`. Audio uploads go to S3; DB stores `s3_key` only.

## Celery worker deployment (planned)

Separate ECS service:
- Same Docker image, different CMD: `celery -A config worker -l info`
- Same VPC access to RDS
- IAM role for SQS poll + S3 read

## Rollback

ECS: revert task definition to previous image tag → rolling deploy back. RDS: restore from snapshot if migration broke (last resort).

## Monitoring (mention in interview)

| Tool | Purpose |
|------|---------|
| CloudWatch Logs | ECS container stdout |
| CloudWatch Alarms | CPU, 5xx rate on ALB |
| RDS metrics | Connections, storage |
| Sentry (optional) | Error tracking |
