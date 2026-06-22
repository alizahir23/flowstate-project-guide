---
title: 1. Project Overview & 60-Second Pitch
description: What the product is, three modules, stack, and your elevator pitch.
priority: critical
tags: [overview, pitch]
---

## What is Flowstate / Productivity Suite?

**Flowstate** (resume name: **Productivity Suite**) is a focus/productivity platform with three integrated modules:

| Module | What it does |
|--------|--------------|
| **Radio / Vibes** | Ambient audio + immersive visual loops for focus environments |
| **Task Management** | Persistent tasks with subtasks, tags, completion/duration tracking |
| **Timer** | Pomodoro, continuous, or open-ended timing — **primary behavioral controller** |

A **Session** is the runtime container that orchestrates timer, tasks, vibes, and analytics during a focus block.

:::mental
**One sentence:** A productivity platform where the Timer drives session behavior, tasks persist across sessions, and audio/vibes are independent ambient layers.
:::

## Tech stack (resume-accurate)

| Layer | Technology |
|-------|------------|
| API | **Django REST Framework** (Python) |
| Database | **PostgreSQL** on **AWS RDS** |
| Auth | Token-based (JWT access + refresh tokens — see Auth chapter) |
| Storage | **S3** for audio/static assets |
| CDN | **CloudFront** for low-latency delivery |
| Compute | **ECS** (Docker containers) |
| Async (planned) | **AWS SQS** + **Celery** workers |

## Your 60-second pitch (memorize this)

> **Productivity Suite (Flowstate)** is a focus platform combining **Radio** (ambient audio), **Task Management**, and a **Timer**, orchestrated by a **Session** runtime.
>
> I built the backend on **Django REST Framework** with **JWT access/refresh auth**, modular Django apps, and a **normalized PostgreSQL** schema for users, tasks, sessions, timers, templates, and audio metadata.
>
> Static and audio assets live on **S3**, served through **CloudFront**. The API runs in **Docker on ECS** behind an ALB. **PostgreSQL runs on RDS** in the same VPC as ECS.
>
> **Planned:** **SQS + Celery** for async jobs — reminders, streak tracking, daily summaries.
>
> Key design choice: the **Timer is the behavioral controller** — Session state is **derived from** Timer state. **Audio/vibes are independent** and don't affect timer or analytics.

## Naming: Radio vs Vibe

Resume says **Radio**; PRD says **Vibe/Flowstate**. Use this line:

> "Internally we call immersive environments **Vibes**; on the resume I summarized the audio module as **Radio** — focus streams from S3. Same system: metadata in Postgres, files on S3, delivered via CloudFront."

## Built vs planned (be honest)

| Status | Items |
|--------|-------|
| **Built** | DRF REST API, auth, modular apps, PostgreSQL schema, Docker + ECS, S3 + CloudFront |
| **Planned** | SQS + Celery (reminders, streaks, daily summaries), full Apple OAuth, achievements, social shares |

:::interview
Say: *"The core runtime loop — template launch, timer-driven session, task persistence — is implemented. Async analytics is the next layer, and the infrastructure choice (SQS + Celery) is already designed."*
:::

## Three ideas interviewers must remember

1. **Template → Session hydration** — copy on launch, not live reference
2. **Timer → Session** — timer is source of behavioral truth
3. **Media independence** — audio doesn't affect timer, tasks, or analytics
