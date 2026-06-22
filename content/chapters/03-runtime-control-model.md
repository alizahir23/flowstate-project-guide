---
title: 3. Runtime Control Model
description: Timer drives Session, media is independent, three control surfaces.
priority: critical
tags: [timer, session, domain]
---

## Core principle

The **Timer** controls active focus execution. **Session state is derived from Timer runtime state.**

Users do **not** separately pause Sessions. Pausing the Timer pauses the Session.

## Timer → Session mapping

| Timer state | Session state |
|-------------|---------------|
| `running` | `active` |
| `paused` | `paused` |
| `break` | `break` |
| `completed` | `completed` or `overtime` |
| `idle` | `idle` |

:::warning
**Common mistake:** Exposing `POST /sessions/{id}/pause/` as a separate control. There is no independent session pause — only timer pause. This avoids duplicate controls and conflicting state.
:::

## Why Timer is authoritative

Without a single source of truth you'd have:

- User pauses timer but session still "active" → wrong analytics
- User pauses session but timer still running → wrong focus time
- Two buttons doing the same thing → cognitive ambiguity

**Solution:** One behavioral controller (Timer). Session is an **orchestrator**, not a controller.

## Session responsibilities

Session acts as the **runtime orchestration container**. It coordinates:

- Active tasks (via `session_tasks` M2M)
- Vibe pack selection (metadata only)
- Analytics (focus seconds, events)
- Elapsed session time
- Tag associations

Session does **NOT** independently control focus execution.

## Media playback independence

Music and ambience playback are **independent** from Session execution state.

Users may pause audio, switch tracks, or adjust volume **without** affecting:

- Timer progression
- Session analytics
- Task tracking

```
Timer/Session  ≠  Radio/Vibe playback
```

**Reason:** Audio is **environmental**, not **behavioral**.

| Control surface | Affects timer? | Affects session status? | Affects task progress? |
|-----------------|----------------|-------------------------|------------------------|
| Timer start/pause | — | Yes (derived) | Yes (duration tasks) |
| Task complete | No | No | Yes |
| Audio play/pause | No | No | No |
| Vibe animation | No | No (frontend only) | No |

## Three user interaction models

### Timer controls (primary)

- Start, pause, resume
- Break handling (Pomodoro)
- Session completion

These are the **only** controls that change session behavioral state.

### Music controls (independent)

- Play/pause, volume, track switch
- **Client-side only** for playback; optional preference sync to `user_settings`

### Task controls (independent of timer state)

- Complete subtask, edit task, switch active task
- Updates **persistent** task rows
- Does not pause/start timer

## Vibe state (frontend maps session → animation)

Backend owns: `session.status` + `timer_runtime.state`

Frontend maps to vibe animation:

| Session status | Vibe state |
|----------------|------------|
| active (timer running) | ACTIVE — 3-clip loop |
| paused / break | PAUSED — single loop clip |
| idle | IDLE — minimal animation |

Backend does **NOT** control media playback timing — only persists state changes from timer events.

## Implementation: keeping sync

When timer state changes, update both in **one database transaction**:

```python
# Pseudocode — timer pause endpoint
with transaction.atomic():
    timer_runtime.state = 'paused'
    timer_runtime.paused_at = now()
    session.status = 'paused'  # derived, not independent
    session.save()
    SessionEvent.objects.create(session=session, event_type='timer_paused')
```

:::interview
**Q: How do you keep Session and Timer in sync?**
A: Timer runtime is authoritative. Session status updated in the same transaction when timer state changes — no independent session pause API.
:::

## Template hydration (related concept)

Templates are **static blueprints**. On launch:

1. Create new Session
2. **Copy** timer config → timer_runtime
3. **Copy** vibe pack reference
4. Create **new tasks** from template blueprints (not live task refs)
5. Session is now **independent** of template

Template edits never affect past sessions.
