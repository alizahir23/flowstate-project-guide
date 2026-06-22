---
title: 10. Celery & SQS — Async Job Processing
description: What Celery does, why SQS, example jobs, architecture — planned but designed.
priority: high
tags: [celery, sqs, async, queue]
---

## The problem async solves

Some work is **too slow** for a synchronous API response:

| Job | Why async? |
|-----|------------|
| Daily summary generation | Aggregates hours of session data |
| Streak calculation | Scans multiple days of activity |
| Scheduled reminders | Fires at specific time — not during user's API call |
| Achievement unlock checks | Complex rules across history |
| Email notifications | External service, can fail/retry |

If the API did this inline, timer pause/resume endpoints would be slow and unreliable.

:::mental
**Rule:** API responds in <200ms. Heavy work goes to background workers.
:::

## What is Celery?

**Celery** is a Python **distributed task queue**. It lets you:

1. Define **tasks** as Python functions
2. **Enqueue** them from Django (`.delay()` or `.apply_async()`)
3. **Workers** pick up tasks and execute them in the background

```python
# stats/tasks.py
from celery import shared_task

@shared_task(bind=True, max_retries=3)
def generate_daily_summary(self, user_id: str, date: str):
    user = User.objects.get(id=user_id)
    sessions = Session.objects.filter(user=user, started_at__date=date)
    total_focus = sum(s.total_focus_seconds for s in sessions)
    DailySummary.objects.update_or_create(
        user=user, date=date,
        defaults={'total_focus_seconds': total_focus, ...},
    )
```

```python
# Called from API or scheduler — returns immediately
generate_daily_summary.delay(user.id, '2025-06-21')
```

## What is SQS?

**Amazon SQS (Simple Queue Service)** is a **managed message queue**.

| Concept | Meaning |
|---------|---------|
| **Producer** | Django API puts message in queue |
| **Queue** | SQS holds messages durably |
| **Consumer** | Celery worker polls queue, executes task |

**Why SQS over Redis/RabbitMQ on AWS?**
- Fully managed — no broker to operate
- Native AWS integration
- Pay per message — cheap at MVP scale
- Dead-letter queue (DLQ) for failed jobs

## Architecture (planned)

```
┌─────────────┐    publish     ┌─────────────┐    poll      ┌─────────────┐
│  Django API │ ─────────────▶ │  SQS Queue  │ ───────────▶ │ Celery      │
│  (ECS)      │                │             │              │ Workers(ECS)│
└─────────────┘                └─────────────┘              └──────┬──────┘
                                                                   │
                    ┌──────────────────────────────────────────────┤
                    ▼                    ▼                         ▼
             ┌────────────┐      ┌────────────┐            ┌────────────┐
             │ RDS Postgres│      │ SES (email)│            │ S3 (reports)│
             └────────────┘      └────────────┘            └────────────┘
```

## Celery configuration (Django)

```python
# settings/production.py
CELERY_BROKER_URL = 'sqs://'
CELERY_BROKER_TRANSPORT_OPTIONS = {
    'region': 'ap-south-1',
    'queue_name_prefix': 'flowstate-',
}
CELERY_RESULT_BACKEND = 'django-db'  # or Redis
CELERY_TASK_DEFAULT_QUEUE = 'default'
```

Workers run as **separate ECS service** — scale independently from API.

## Example jobs for Flowstate

### 1. Daily summary (nightly cron)

```
Trigger: Celery Beat at 00:05 UTC per timezone
Task: generate_daily_summary(user_id, yesterday)
Writes: daily_summaries table
```

### 2. Streak update (after session complete)

```
Trigger: API enqueues on POST /sessions/{id}/complete/
Task: update_streak(user_id)
Reads: sessions from last N days
Writes: streaks table
```

### 3. Scheduled reminder (planned)

```
Trigger: User sets reminder in settings
Task: send_focus_reminder(user_id) at scheduled time
Sends: push notification / email via SES
```

### 4. Achievement check (planned)

```
Trigger: After task complete or session complete
Task: check_achievements(user_id, event_type)
Writes: user_achievements if unlocked
```

## Celery Beat — periodic tasks

**Celery Beat** is the scheduler (like cron):

```python
CELERY_BEAT_SCHEDULE = {
    'nightly-summaries': {
        'task': 'stats.tasks.schedule_all_daily_summaries',
        'schedule': crontab(hour=0, minute=5),
    },
}
```

Runs as separate Beat process (one instance — leader election via DB lock).

## Error handling & retries

```python
@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def send_reminder(self, user_id):
    try:
        ...
    except ExternalServiceError as exc:
        raise self.retry(exc=exc)
```

Failed messages after max retries → **Dead Letter Queue** for investigation.

## Status: planned vs built

| Component | Status |
|-----------|--------|
| SQS queue | **Planned** — architecture designed |
| Celery workers on ECS | **Planned** |
| Daily summary task | **Planned** |
| Streak task | **Planned** |
| API enqueue on session complete | **Planned** |

:::interview
Be honest: *"Async layer is designed and resume-listed as planned. Core synchronous runtime — template launch, timer, tasks — is built. Next step is wiring SQS broker and first Celery worker for daily summaries."*
:::

## Why not do it synchronously?

| Approach | Problem |
|----------|---------|
| Sync in API | Slow responses, timeouts, blocks Gunicorn workers |
| Cron on EC2 | Manual ops, no retry, single point of failure |
| **SQS + Celery** | Managed, retries, scales workers independently |

## Interview one-liner

> "Celery is our background worker framework — it runs slow jobs like daily summaries and streak calculations outside the request path. SQS is the managed queue between Django and Celery workers, so API stays fast and failed jobs can retry safely."

## Alternatives you could mention

| Alternative | When you'd use it |
|-------------|-------------------|
| AWS Lambda + SQS | Very spiky, short jobs |
| Django-Q / RQ | Simpler but less AWS-native |
| Cron + management command | MVP hack — no retry/scale |
| **Celery + SQS** | Best fit for Django on AWS ECS |
