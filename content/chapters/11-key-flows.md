---
title: 11. Key User Flows
description: Step-by-step — template launch, timer lifecycle, task progress, auth flow.
priority: critical
tags: [flows, sequences]
---

## Flow 1: Register & login

```
Client                          API                         PostgreSQL
  │                              │                              │
  │── POST /auth/register/ ─────▶│                              │
  │                              │── create User, AuthIdentity ─▶│
  │◀── { access, refresh } ──────│                              │
  │                              │                              │
  │── GET /tasks/ ───────────────▶│                              │
  │   Authorization: Bearer ...  │── filter(user=current) ──────▶│
  │◀── [ tasks ] ────────────────│                              │
```

Store access in memory. Refresh in httpOnly cookie or secure storage.

## Flow 2: Start session from template (hydration)

**Most important flow to practice — 3 minutes out loud.**

```
1. Client: POST /api/v1/templates/{id}/launch/

2. API (single transaction):
   a. Create Session (status=idle)
   b. Copy template.timer_config → TimerConfig row
   c. Create TimerRuntime (state=idle)
   d. Resolve vibe: template.vibe_pack_id OR default vibe pack
   e. For each task_blueprint → create new Task rows
   f. Link tasks via SessionTask M2M
   g. Copy tag_ids to session

3. Response: Session + TimerRuntime + TimerConfig + Tasks + VibePack with CloudFront URLs

4. Client: POST /api/v1/sessions/{id}/timer/start/

5. API:
   - timer_runtime.state = running
   - session.status = active
   - session.started_at = now (if first start)
   - SessionEvent: timer_started

6. Client maps session.status=active → ACTIVE vibe animation loop
```

:::tip
Emphasize: **copy not reference**. User edits template tomorrow — today's session unchanged.
:::

## Flow 3: Pause timer (session pauses with it)

```
1. User taps Pause

2. Client: POST /api/v1/sessions/{id}/timer/pause/
   (NOT /sessions/{id}/pause/)

3. API (transaction):
   - timer_runtime: running → paused
   - timer_runtime.paused_at = now
   - session.status = paused
   - Stop focus time accumulation for duration-based tasks
   - SessionEvent: timer_paused

4. Client: session.status=paused → PAUSED vibe loop

5. Audio pause (if user wants): CLIENT ONLY — no API call to session
```

## Flow 4: Pomodoro break cycle

```
Timer running (focus cycle)
    │
    ▼ focus duration elapsed
POST /timer/break/start/
    │
    ├── timer_runtime.state = break
    ├── session.status = break
    └── focus accumulation STOPS

User rests...

POST /timer/break/end/  OR  POST /timer/resume/
    │
    ├── timer_runtime.state = running
    ├── session.status = active
    ├── current_cycle += 1
    └── focus accumulation RESUMES
```

Break time does **not** count toward `tracked_focus_seconds` on duration-based tasks.

## Flow 5: Complete subtask during session

```
1. PATCH /api/v1/tasks/{id}/subtasks/{sid}/  { "completed": true }

2. API:
   - Update subtask.completed = true
   - Task progress recalculated
   - Does NOT affect timer state

3. Task row persists after session ends — progress is global
```

## Flow 6: Complete session

```
1. POST /api/v1/sessions/{id}/complete/
   OR timer reaches completed state

2. API:
   - timer_runtime.state = completed
   - session.status = completed
   - session.ended_at = now
   - Finalize total_focus_seconds
   - Update task.tracked_focus_seconds for duration tasks

3. (Planned) Enqueue Celery: update_streak.delay(user_id)

4. Client: vibe → IDLE
```

## Flow 7: Load audio (independent of session)

```
1. GET /api/v1/vibe-packs/{id}/
   → returns track metadata + CloudFront URLs

2. Client preloads audio clips (frontend)

3. User pauses music:
   - Client pauses HTML5 audio / Web Audio API
   - NO session API call
   - Timer keeps running
```

## Flow 8: Daily summary (planned async)

```
1. Celery Beat triggers at midnight

2. generate_daily_summary.delay(user_id, date)

3. Worker:
   - Query sessions for date
   - Aggregate focus seconds, tasks completed
   - Write daily_summaries row

4. Next day: GET /api/v1/stats/daily/{date}/ reads pre-computed row
   (fast — no aggregation in request path)
```

## Sequence diagram: full focus session

```
User     Client       API          RDS         CloudFront
 │         │           │            │              │
 │─pick───▶│           │            │              │
 │ template│──launch──▶│──insert───▶│              │
 │         │◀─session──│            │              │
 │─start──▶│──start───▶│──update───▶│              │
 │         │──get vibe▶│──read─────▶│              │
 │         │◀─urls─────│            │              │
 │         │─────────────────────── GET audio ────▶│
 │─work───▶│           │            │              │
 │─pause──▶│──pause───▶│──update───▶│              │
 │─resume─▶│──resume──▶│──update───▶│              │
 │─done───▶│──complete▶│──update───▶│              │
 │         │           │──enqueue──▶│ SQS (planned)│
```

## Practice script (say out loud)

1. "User picks a template — only name required, rest optional."
2. "Launch copies config into a new session — hydration, not live link."
3. "Timer start makes session active — timer is the behavioral controller."
4. "Pause goes through timer endpoint — session derives paused state."
5. "Audio is client-side — doesn't touch session API."
6. "Task completion updates persistent task — survives session end."
7. "Heavy stats go to Celery via SQS — planned, keeps API fast."
