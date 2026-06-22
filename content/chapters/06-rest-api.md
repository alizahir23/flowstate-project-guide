---
title: 6. REST API Design
description: All endpoints grouped by domain, request/response patterns, error handling.
priority: high
tags: [api, rest, drf]
---

## API conventions

| Rule | Value |
|------|-------|
| Base path | `/api/v1/` |
| Format | JSON |
| Auth header | `Authorization: Bearer <access_token>` |
| Pagination | `?page=1&page_size=20` (DRF PageNumberPagination) |
| Errors | `{ "error": { "code": "...", "message": "...", "details": {} } }` |
| User scope | Every queryset filtered by `request.user` |

## Authentication endpoints

```
POST   /api/v1/auth/register/
POST   /api/v1/auth/login/              → { access, refresh, user }
POST   /api/v1/auth/token/refresh/      → { access }
POST   /api/v1/auth/logout/             → revoke refresh token
POST   /api/v1/auth/google/             → OAuth exchange
POST   /api/v1/auth/password/reset/     → (planned)
```

## Tasks

```
GET    /api/v1/tasks/                   → list (filter: status, tag, type)
POST   /api/v1/tasks/                   → create
GET    /api/v1/tasks/{id}/
PATCH  /api/v1/tasks/{id}/
DELETE /api/v1/tasks/{id}/              → soft delete or hard delete

POST   /api/v1/tasks/{id}/complete/
GET    /api/v1/tasks/{id}/subtasks/
POST   /api/v1/tasks/{id}/subtasks/
PATCH  /api/v1/tasks/{id}/subtasks/{sid}/
DELETE /api/v1/tasks/{id}/subtasks/{sid}/
```

### Example: create task

```json
POST /api/v1/tasks/
{
  "title": "Implement OAuth",
  "type": "completion",
  "description": "Google + email login",
  "tag_ids": ["uuid-deep-work"],
  "subtasks": [
    { "title": "Google OAuth", "order_index": 0 },
    { "title": "Refresh token rotation", "order_index": 1 }
  ]
}
```

## Tags

```
GET    /api/v1/tags/
POST   /api/v1/tags/
PATCH  /api/v1/tags/{id}/
DELETE /api/v1/tags/{id}/               → removes from all tag_ids arrays
```

## Templates

```
GET    /api/v1/templates/
POST   /api/v1/templates/               → name required only
GET    /api/v1/templates/{id}/
PATCH  /api/v1/templates/{id}/
DELETE /api/v1/templates/{id}/          → soft delete

POST   /api/v1/templates/{id}/launch/   → **creates Session (hydration)**
```

### Launch response shape

```json
{
  "session": { "id": "...", "status": "idle", ... },
  "timer_runtime": { "state": "idle", "remaining_seconds": 1500, ... },
  "timer_config": { "type": "pomodoro", ... },
  "tasks": [ ... ],
  "vibe_pack": { "id": "...", "tracks": [ { "url": "https://cdn.../track.mp3" } ] }
}
```

## Sessions & Timer (behavioral endpoints)

```
GET    /api/v1/sessions/
GET    /api/v1/sessions/{id}/
POST   /api/v1/sessions/{id}/complete/

POST   /api/v1/sessions/{id}/timer/start/
POST   /api/v1/sessions/{id}/timer/pause/
POST   /api/v1/sessions/{id}/timer/resume/
POST   /api/v1/sessions/{id}/timer/break/start/    → Pomodoro break
POST   /api/v1/sessions/{id}/timer/break/end/

POST   /api/v1/sessions/{id}/tasks/                  → attach task to session
DELETE /api/v1/sessions/{id}/tasks/{task_id}/
```

:::warning
There is **no** `POST /sessions/{id}/pause/` — pause goes through timer endpoint only.
:::

### Timer start — what happens server-side

1. Validate session belongs to user, timer state is `idle` or `paused`
2. Set `timer_runtime.state = running`
3. Set `session.status = active`
4. Set `session.started_at` if first start
5. Create `session_event`
6. Return updated session + timer_runtime

## Radio / Vibes

```
GET    /api/v1/vibe-packs/
GET    /api/v1/vibe-packs/{id}/
GET    /api/v1/radio/tracks/              → optional filter by vibe_pack_id
```

Returns metadata + **CloudFront URLs** — not file bytes.

## Stats

```
GET    /api/v1/stats/summary/?period=week
GET    /api/v1/stats/streaks/             → planned / partial
GET    /api/v1/stats/daily/{date}/        → planned (Celery-generated)
```

## DRF structure per endpoint

Each view follows:

```python
class TaskViewSet(viewsets.ModelViewSet):
    serializer_class = TaskSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Task.objects.filter(user=self.request.user)
```

:::interview
Mention **consistent error shape** and **user-scoped querysets** on every endpoint — shows security awareness.
:::

## Status codes

| Code | When |
|------|------|
| 200 | Success (GET, PATCH) |
| 201 | Created (POST) |
| 204 | Deleted |
| 400 | Validation error |
| 401 | Missing/invalid access token |
| 403 | Valid token but not owner |
| 404 | Resource not found (or not owned — don't leak existence) |
| 429 | Rate limited (planned) |

## Versioning

Prefix `/api/v1/` allows breaking changes in v2 without breaking mobile clients.

## What the API deliberately does NOT do

- Stream audio bytes (CloudFront does this)
- Control vibe animation (frontend maps session status)
- Pause session independently of timer
- Return other users' data (ever)
