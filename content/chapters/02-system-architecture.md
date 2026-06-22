---
title: 2. System Architecture
description: High-level diagram — clients, ECS, RDS PostgreSQL, S3, CloudFront, SQS, Celery.
priority: critical
tags: [architecture, aws, system-design]
---

## High-level architecture

```
┌─────────────┐     HTTPS        ┌──────────────┐
│  Web Client │ ───────────────▶ │     ALB      │
└──────┬──────┘                  └──────┬───────┘
       │                                  │
       │ CloudFront (audio/static)        │ HTTP
       ▼                                  ▼
┌─────────────┐                  ┌──────────────┐
│     S3      │                  │  ECS Service │
│ audio/static│                  │  Django DRF  │
└─────────────┘                  └──────┬───────┘
                                        │
                    ┌───────────────────┼───────────────────┐
                    │                   │                   │
                    ▼                   ▼                   ▼
             ┌────────────┐      ┌────────────┐      ┌────────────┐
             │ RDS        │      │ S3 (write) │      │ SQS        │
             │ PostgreSQL │      │ metadata   │      │ (planned)  │
             └────────────┘      └────────────┘      └─────┬──────┘
                                                           │
                                                           ▼
                                                    ┌────────────┐
                                                    │ Celery     │
                                                    │ workers    │
                                                    │ (planned)  │
                                                    └────────────┘
```

## One-liner

Clients hit **DRF on ECS** for API + auth; **media** comes from **S3 via CloudFront**; **PostgreSQL on RDS** is source of truth; **async work** (planned) goes through **SQS → Celery**.

## Request paths

### API requests (mutations & reads)

1. Client → **Application Load Balancer** (HTTPS, TLS termination)
2. ALB → **ECS task** (Django/Gunicorn container in private subnet)
3. ECS → **RDS PostgreSQL** (same VPC, security group allows ECS → RDS on port 5432)
4. Response back through ALB

### Media requests (audio, static assets)

1. Client → **CloudFront** edge location (nearest to user)
2. CloudFront → **S3 origin** (cache hit = fast; miss = fetch from S3)
3. API only returns **metadata + URLs** — never streams bytes through Django

:::tip
**Why separate paths?** API containers are for business logic. Media at scale belongs on CDN + object storage — cheaper, faster, and doesn't block API threads.
:::

## Where each component lives on AWS

| Component | AWS Service | Where physically |
|-----------|-------------|------------------|
| **PostgreSQL** | **RDS** | Private subnet in your VPC (e.g. `ap-south-1`) — not public internet |
| **API** | **ECS Fargate/EC2** | Private subnet, outbound via NAT for external APIs |
| **Load balancer** | **ALB** | Public subnet, routes to ECS |
| **Audio/static files** | **S3** | Regional bucket (e.g. `flowstate-assets-prod`) |
| **CDN** | **CloudFront** | Global edge; origin = S3 |
| **Job queue** | **SQS** (planned) | Regional queue |
| **Workers** | **ECS Celery tasks** (planned) | Same VPC as API; poll SQS |

## Why this architecture?

| Choice | Reason |
|--------|--------|
| ECS + Docker | Same image dev → prod; easy horizontal scaling |
| RDS PostgreSQL | Relational domain (tasks, sessions, M2M); Django migrations |
| S3 + CloudFront | Audio files are large; CDN reduces latency globally |
| SQS + Celery | Decouple slow work from fast API responses |
| Stateless API | Scale ECS tasks; session state in DB, not memory |

## Domain core (draw this on whiteboard)

```
Template ──hydrate──▶ Session ◀── Timer (runtime)
                          │
                          ├── Tasks (persistent refs)
                          └── Vibe metadata (playback on client)
```

## Scalability talking points

- **API:** Add ECS tasks behind ALB (stateless)
- **DB:** Read replica for stats queries; primary for writes
- **Media:** CloudFront handles scale automatically
- **Async:** Scale Celery worker count independently of API
- **Future:** Redis for multi-device timer sync if needed

## Security boundaries

- RDS in **private subnet** — no public IP
- ECS tasks in **private subnet** — only ALB is public-facing
- S3 buckets: **no public write**; CloudFront OAI/OAC for read
- Secrets (DB password, JWT secret) in **environment variables** or **AWS SSM Parameter Store**
