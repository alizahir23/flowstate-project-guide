---
title: 9. AWS Infrastructure
description: ECS, RDS PostgreSQL, S3, CloudFront, VPC, ALB — where everything runs.
priority: high
tags: [aws, ecs, s3, cloudfront, rds]
---

## AWS services map

| Service | Role in Flowstate |
|---------|-------------------|
| **ECS** | Run Django API Docker containers |
| **ALB** | HTTPS entry, route to ECS tasks |
| **RDS** | Managed **PostgreSQL** — primary database |
| **S3** | Audio files, static assets, avatars |
| **CloudFront** | CDN for S3 — low-latency global delivery |
| **SQS** | Message queue for async jobs (planned) |
| **ECR** | Docker image registry for ECS |
| **VPC** | Network isolation — private RDS, public ALB |
| **SSM** | Secrets (DB password, JWT secret) |

## Deployment topology

```
Internet
    │
    ▼
┌─────────┐     ┌─────────────────────────────────────┐
│   ALB   │────▶│  ECS Service (2+ tasks)             │
│ (HTTPS) │     │  ┌─────────────┐  ┌─────────────┐   │
└─────────┘     │  │ Django/Gunicorn│  │ Django/Gunicorn│   │
                │  └──────┬──────┘  └──────┬──────┘   │
                └─────────┼────────────────┼──────────┘
                          │                │
                          ▼                ▼
                   ┌────────────┐   ┌────────────┐
                   │ RDS Postgres│   │ S3 bucket  │
                   │ (private)   │   │ (assets)   │
                   └────────────┘   └─────┬──────┘
                                          │
                                          ▼
                                   ┌────────────┐
                                   │ CloudFront │
                                   └────────────┘
```

## ECS (Elastic Container Service)

**What it does:** Runs your Docker containers without managing EC2 directly (Fargate) or on EC2 instances.

| Concept | Your setup |
|---------|------------|
| **Task definition** | CPU, memory, env vars, image from ECR |
| **Service** | Desired count = 2 tasks, auto-restart on failure |
| **Cluster** | Logical grouping of services |
| **Target group** | ALB forwards to healthy ECS tasks |

**Deploy flow:**
1. Build Docker image locally / CI
2. Push to **ECR**
3. Update ECS task definition with new image tag
4. ECS rolling deploy — new tasks start, old drain

:::tip
Say: *"Same Docker image runs locally via docker-compose and in production on ECS — eliminates works-on-my-machine issues."*
:::

## RDS PostgreSQL — WHERE YOUR DATABASE IS

**This is the answer to "where is PostgreSQL?"**

| Property | Detail |
|----------|--------|
| Service | **Amazon RDS for PostgreSQL** |
| Location | **Private subnet** in your VPC (same region as ECS, e.g. `ap-south-1`) |
| Access | Only from ECS security group on port **5432** |
| Public access | **Disabled** |
| Backups | Automated daily snapshots |
| Encryption | At rest (KMS) + in transit (SSL) |

Django connects via:

```python
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'HOST': os.environ['DB_HOST'],      # flowstate.xxxx.ap-south-1.rds.amazonaws.com
        'PORT': '5432',
        'NAME': os.environ['DB_NAME'],
        'USER': os.environ['DB_USER'],
        'PASSWORD': os.environ['DB_PASSWORD'],
        'OPTIONS': {'sslmode': 'require'},
    }
}
```

**Never** expose RDS to 0.0.0.0/0. Only ECS tasks in the same VPC.

## S3 (Simple Storage Service)

**What it stores:**

| Path prefix | Content |
|-------------|---------|
| `audio/{vibe_pack_id}/` | Focus stream MP3s |
| `static/` | App static files |
| `avatars/{user_id}/` | Profile pictures |

**Bucket policy:** No public write. Reads via CloudFront OAI/OAC — not direct public S3 URLs.

**Why not store audio in Postgres?**
- BLOBs bloat database, slow backups
- S3 is cheaper per GB
- CloudFront caches at edge — Postgres can't do that

## CloudFront (CDN)

**What it does:** Caches S3 objects at edge locations worldwide. User in Mumbai hits Mumbai edge — not US-East S3.

| Setting | Value |
|---------|-------|
| Origin | S3 bucket |
| Cache behavior | Long TTL for audio (immutable filenames) |
| HTTPS | Required |
| Signed URLs | Optional for premium content |

API returns URLs like:

```
https://d111111abcdef8.cloudfront.net/audio/rain/track-01.mp3
```

Built in serializer from `audio_track.s3_key`.

## VPC networking

| Subnet type | Contains |
|-------------|----------|
| **Public** | ALB, NAT Gateway |
| **Private** | ECS tasks, RDS, Celery workers |

ECS tasks need NAT Gateway for outbound (Google OAuth verify, etc.) but inbound only through ALB.

## SQS (planned)

Standard queue for Celery broker. Decouples API from worker failures/retries.

## Cost awareness (interview bonus)

| Service | MVP cost driver |
|---------|-----------------|
| RDS | Instance size (t3.micro ~ free tier) |
| ECS Fargate | vCPU + memory hours |
| S3 | Storage + requests (cheap for audio) |
| CloudFront | Data transfer out |
| ALB | Fixed hourly + LCU |

## Security summary

- TLS everywhere (ALB + CloudFront)
- RDS private, encrypted
- IAM roles for ECS tasks (S3 access) — not hardcoded AWS keys
- Secrets in SSM Parameter Store
- Security groups: least privilege
