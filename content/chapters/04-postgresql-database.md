---
title: 4. PostgreSQL & Database Overview
description: Where Postgres lives on AWS RDS, schema design principles, migrations.
priority: high
tags: [postgresql, rds, database]
---

## Where is PostgreSQL?

**PostgreSQL runs on AWS RDS** — a managed database service in your VPC.

```
VPC (e.g. ap-south-1)
├── Public subnets
│   └── Application Load Balancer
├── Private subnets
│   ├── ECS tasks (Django API)  ──5432──▶  RDS PostgreSQL
│   └── Celery workers (planned) ──5432──▶  RDS PostgreSQL
└── (no direct internet access to RDS)
```

| Property | Typical value |
|----------|---------------|
| Engine | PostgreSQL 15+ |
| Instance | `db.t3.micro` or `db.t3.small` for MVP |
| Storage | GP3, encrypted at rest |
| Network | Private subnet, security group: only ECS SG → port 5432 |
| Backups | Automated daily snapshots (RDS default) |
| Connection | Django `DATABASES` setting via env var `DATABASE_URL` |

:::mental
**Interview line:** "PostgreSQL is our source of truth on RDS in a private subnet. ECS tasks connect over the VPC — it's never exposed to the public internet."
:::

## Why PostgreSQL (not MongoDB)?

| Requirement | Why Postgres fits |
|-------------|-------------------|
| Tasks ↔ Sessions M2M | Relational joins, foreign keys |
| Template hydration (copy) | Transactions across multiple tables |
| User-scoped data | Row-level filtering with indexes |
| Timer config vs runtime | Separate tables, clear ownership |
| Django ORM | First-class support, migrations |

## Schema design principles

### 1. Normalized core entities

Each domain object has its own table: `users`, `tasks`, `sessions`, `templates`, `tags`. Avoid duplicating user email on every row.

### 2. JSONB for flexible config

Timer configs and template task blueprints use **JSONB** — structured but schema-flexible for Pomodoro vs continuous vs open-ended.

### 3. Integer seconds for time

Store focus duration as **integer seconds** — never floats. Avoids rounding bugs in analytics.

```sql
-- Good
tracked_focus_seconds INTEGER DEFAULT 0
remaining_seconds INTEGER

-- Bad
focus_hours FLOAT
```

### 4. UUID primary keys

Use UUIDs for `id` columns — safe for distributed clients, no sequential ID leakage.

### 5. Soft deletes where history matters

Templates use `deleted_at` — historical sessions keep `template_id` reference even if template is deleted.

### 6. Tag storage: array of UUIDs

MVP uses `tag_ids UUID[]` on tasks, templates, sessions. Tags table is source of truth; arrays are denormalized for fast reads.

**Tradeoff:** Deleting a tag requires updating all referencing rows. Acceptable at MVP scale; junction table if tags become heavily relational.

## Django migrations

- Schema changes via `python manage.py makemigrations` + `migrate`
- Run migrations on deploy (ECS task startup script or one-off migration task)
- Never edit production DB manually

## Indexing strategy

| Table | Index | Why |
|-------|-------|-----|
| `tasks` | `(user_id, status)` | List user's active tasks |
| `sessions` | `(user_id, started_at DESC)` | Recent sessions |
| `tags` | `(user_id, slug) UNIQUE` | Dedupe tag names |
| `auth_identities` | `(provider, provider_user_id)` | OAuth lookup |
| `session_tasks` | `(session_id, task_id)` | Session task joins |

## Connection pooling

ECS tasks should use **pgBouncer** or Django `CONN_MAX_AGE` to avoid exhausting RDS connections when scaling tasks.

## What Postgres does NOT store

| Data | Where instead |
|------|---------------|
| Audio file bytes | S3 |
| JWT tokens (access) | Client memory only |
| Refresh tokens (hashed) | `refresh_tokens` table or httpOnly cookie |
| Celery task state | SQS + result backend (Redis/DB) |

## Read vs write patterns

| Pattern | DB role |
|---------|---------|
| Timer pause/resume | Write to `timer_runtime` + `sessions` (hot path) |
| Task list | Read from `tasks` filtered by `user_id` |
| Daily summary | **Planned:** Celery aggregates reads, writes summary row |
| Stats dashboard | Read-heavy — candidate for read replica later |
