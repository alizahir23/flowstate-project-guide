---
title: 5. Complete Data Models & ER Diagram
description: Every table, field, relationship — users, tasks, sessions, timers, templates, tags, radio.
priority: critical
tags: [models, erd, schema]
---

## Entity relationship overview

```
User ──┬── Task ── Subtask
       ├── Tag
       ├── Template ── (optional TimerConfig JSONB, task blueprints JSONB)
       ├── Session ──┬── TimerRuntime
       │             └── SessionTask (M2M) ── Task
       ├── AuthIdentity
       └── UserSettings

VibePack ── AudioTrack ── (s3_key → S3)
Session ── (optional) VibePack
```

## Users domain

### `users`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `email` | VARCHAR UNIQUE | Login identifier |
| `username` | VARCHAR UNIQUE | Display handle |
| `display_name` | VARCHAR | |
| `avatar_url` | VARCHAR | S3 key or URL |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### `user_settings`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | UUID FK → users | One-to-one |
| `default_volume` | INTEGER | 0–100 |
| `notification_enabled` | BOOLEAN | |
| `timezone` | VARCHAR | For reminders (planned) |
| `preferences` | JSONB | Extensible |

### `auth_identities`

Supports Google, Email/Password, Apple (planned).

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | UUID FK → users | |
| `provider` | ENUM | `email`, `google`, `apple` |
| `provider_user_id` | VARCHAR | OAuth sub or email hash |
| `password_hash` | VARCHAR NULL | Only for email provider |
| `created_at` | TIMESTAMPTZ | |

**Unique:** `(provider, provider_user_id)`

## Tags

### `tags`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | UUID FK → users | Scoped per user |
| `name` | VARCHAR | Display: "Deep Work" |
| `slug` | VARCHAR | Stored: `deep-work` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**Unique:** `(user_id, slug)`

Referenced on other entities via `tag_ids UUID[]`.

## Tasks domain

### `tasks`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | UUID FK → users | Owner |
| `title` | VARCHAR | |
| `description` | TEXT NULL | |
| `type` | ENUM | `completion`, `duration` |
| `status` | ENUM | `pending`, `active`, `completed` |
| `priority` | ENUM NULL | `low`, `medium`, `high` |
| `estimated_duration_seconds` | INTEGER NULL | |
| `tracked_focus_seconds` | INTEGER DEFAULT 0 | Accumulated from sessions |
| `session_count` | INTEGER DEFAULT 0 | |
| `tag_ids` | UUID[] | References tags.id |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |
| `completed_at` | TIMESTAMPTZ NULL | |

**Key idea:** Tasks are **long-lived**. Sessions reference them; completing a task during a session updates this row permanently.

### `subtasks`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `task_id` | UUID FK → tasks | |
| `title` | VARCHAR | |
| `completed` | BOOLEAN DEFAULT false | |
| `order_index` | INTEGER | Display order |
| `created_at` | TIMESTAMPTZ | |

## Templates

### `templates`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | UUID FK → users | |
| `name` | VARCHAR | **Required** — only mandatory field |
| `vibe_pack_id` | UUID FK NULL → vibe_packs | Optional |
| `timer_config` | JSONB NULL | See Timer Config schema below |
| `task_blueprints` | JSONB NULL | Array of task templates |
| `tag_ids` | UUID[] | |
| `deleted_at` | TIMESTAMPTZ NULL | Soft delete |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**Progressive completeness:** Template valid with only `name`. Missing vibe → default at launch. Missing tasks → empty session. Missing timer → open-ended default.

### `timer_config` JSONB schema

```json
{
  "type": "pomodoro",
  "focus_duration_seconds": 3000,
  "break_duration_seconds": 600,
  "cycles": 4,
  "long_break_seconds": 900,
  "long_break_interval": 4
}
```

Types: `pomodoro` | `continuous` | `open`

### `task_blueprints` JSONB schema

```json
[
  {
    "title": "Implement OAuth",
    "type": "completion",
    "subtasks": ["Google", "Apple"],
    "tag_slugs": ["backend"]
  }
]
```

On template launch → creates **new** `tasks` rows from blueprints.

## Sessions & Timers

### `sessions`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | UUID FK → users | |
| `status` | ENUM | Derived from timer: `idle`, `active`, `paused`, `break`, `completed` |
| `template_id` | UUID FK NULL | Historical reference (nullable if deleted) |
| `vibe_pack_id` | UUID FK NULL | |
| `tag_ids` | UUID[] | Manual + auto-derived from tasks |
| `started_at` | TIMESTAMPTZ NULL | Set on timer start |
| `ended_at` | TIMESTAMPTZ NULL | Set on complete |
| `total_focus_seconds` | INTEGER DEFAULT 0 | Excludes breaks |
| `created_at` | TIMESTAMPTZ | |

### `session_tasks` (M2M)

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `session_id` | UUID FK → sessions | |
| `task_id` | UUID FK → tasks | |
| `added_at` | TIMESTAMPTZ | |

### `timer_configs` (copied at session start)

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `session_id` | UUID FK UNIQUE → sessions | One config per session |
| `type` | ENUM | Immutable rules |
| `focus_duration_seconds` | INTEGER NULL | |
| `break_duration_seconds` | INTEGER NULL | |
| `cycles` | INTEGER NULL | |
| `config_json` | JSONB | Full config snapshot |

### `timer_runtime` (mutates during session)

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `session_id` | UUID FK UNIQUE → sessions | |
| `state` | ENUM | `idle`, `running`, `paused`, `break`, `completed` |
| `remaining_seconds` | INTEGER NULL | Countdown timers |
| `elapsed_seconds` | INTEGER DEFAULT 0 | Stopwatch / open mode |
| `current_cycle` | INTEGER DEFAULT 1 | Pomodoro |
| `paused_at` | TIMESTAMPTZ NULL | |
| `last_tick_at` | TIMESTAMPTZ NULL | For sync |
| `updated_at` | TIMESTAMPTZ | |

**Separation:** `timer_configs` = static rules copied at launch. `timer_runtime` = live state updated on every event.

### `session_events` (analytics)

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `session_id` | UUID FK | |
| `event_type` | VARCHAR | `timer_started`, `timer_paused`, `break_started`, etc. |
| `payload` | JSONB NULL | |
| `created_at` | TIMESTAMPTZ | |

## Radio / Vibes

### `vibe_packs`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `name` | VARCHAR | e.g. "Rain Forest" |
| `description` | TEXT | |
| `preview_s3_key` | VARCHAR | Thumbnail |
| `is_default` | BOOLEAN | Applied when template has no vibe |
| `created_at` | TIMESTAMPTZ | |

### `audio_tracks`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `vibe_pack_id` | UUID FK | |
| `title` | VARCHAR | |
| `s3_key` | VARCHAR | `audio/rain/track-01.mp3` |
| `duration_seconds` | INTEGER | |
| `order_index` | INTEGER | Playlist order |
| `clip_type` | ENUM NULL | `active_loop`, `pause_loop` (for vibe system) |

API returns CloudFront URLs built from `s3_key` — never raw S3 paths to client for security.

## Stats (partial / planned)

### `daily_summaries` (planned — Celery-generated)

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | UUID FK | |
| `date` | DATE | |
| `total_focus_seconds` | INTEGER | |
| `sessions_completed` | INTEGER | |
| `tasks_completed` | INTEGER | |
| `generated_at` | TIMESTAMPTZ | |

### `streaks` (planned)

| Column | Type | Notes |
|--------|------|-------|
| `user_id` | UUID FK UNIQUE | |
| `current_streak` | INTEGER | |
| `longest_streak` | INTEGER | |
| `last_active_date` | DATE | |

## Auth tokens

### `refresh_tokens`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | UUID FK | |
| `token_hash` | VARCHAR | Hashed refresh token |
| `expires_at` | TIMESTAMPTZ | |
| `revoked_at` | TIMESTAMPTZ NULL | Logout / rotation |
| `created_at` | TIMESTAMPTZ | |

Access tokens are **not stored** — short-lived JWT in client memory.

## Django app → model mapping

| Django app | Models |
|------------|--------|
| `users` | User, UserSettings, AuthIdentity |
| `auth` | RefreshToken |
| `tasks` | Task, Subtask |
| `tags` | Tag |
| `templates` | Template |
| `sessions` | Session, SessionTask, SessionEvent |
| `timers` | TimerConfig, TimerRuntime |
| `radio` | VibePack, AudioTrack |
| `stats` | DailySummary, Streak (planned) |
