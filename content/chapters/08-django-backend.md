---
title: 8. Django & DRF Backend Structure
description: Modular apps, serializers, views, services layer, project layout.
priority: high
tags: [django, drf, backend]
---

## Project layout

```
flowstate/
├── manage.py
├── config/
│   ├── settings/
│   │   ├── base.py
│   │   ├── development.py
│   │   └── production.py
│   ├── urls.py
│   └── wsgi.py
├── apps/
│   ├── users/
│   ├── auth/
│   ├── tasks/
│   ├── tags/
│   ├── templates/
│   ├── sessions/
│   ├── timers/
│   ├── radio/
│   └── stats/
├── docker/
│   ├── Dockerfile
│   └── docker-compose.yml
└── requirements.txt
```

## Modular Django apps

| App | Owns | Key responsibility |
|-----|------|-------------------|
| `users` | User, UserSettings, AuthIdentity | Profile, preferences, OAuth identities |
| `auth` | RefreshToken | Login, register, JWT, logout |
| `tasks` | Task, Subtask | Persistent work items |
| `tags` | Tag | Global tags per user |
| `templates` | Template | Session blueprints + launch/hydration |
| `sessions` | Session, SessionTask, SessionEvent | Runtime orchestration |
| `timers` | TimerConfig, TimerRuntime | Behavioral controller |
| `radio` | VibePack, AudioTrack | Audio metadata + S3 URLs |
| `stats` | DailySummary, Streak | Analytics (partial/planned) |

:::interview
*"I split by domain boundaries so each app owns its models, serializers, and views — not one giant views.py."*
:::

## Layered architecture inside each app

```
views.py / viewsets.py     → HTTP layer, permissions, status codes
serializers.py             → Input validation, output shape
services.py                → Business logic (hydration, timer state machine)
models.py                  → Database schema
repositories.py (optional) → Complex queries
```

**Rule:** Views stay thin. Timer state transitions live in `timers/services.py`, not in the view.

## Template launch service (example)

```python
# templates/services.py
@transaction.atomic
def launch_template(template: Template, user: User) -> Session:
    session = Session.objects.create(
        user=user,
        status='idle',
        template_id=template.id,
        vibe_pack_id=template.vibe_pack_id or get_default_vibe_pack().id,
        tag_ids=template.tag_ids or [],
    )
    TimerConfig.objects.create(
        session=session,
        **parse_timer_config(template.timer_config),
    )
    TimerRuntime.objects.create(session=session, state='idle')

    tasks = []
    for blueprint in template.task_blueprints or []:
        task = create_task_from_blueprint(user, blueprint)
        SessionTask.objects.create(session=session, task=task)
        tasks.append(task)

    return session
```

## Timer state machine

```python
# timers/services.py
VALID_TRANSITIONS = {
    'idle': ['running'],
    'running': ['paused', 'break', 'completed'],
    'paused': ['running'],
    'break': ['running', 'completed'],
}

def transition_timer(session, new_state):
    runtime = session.timer_runtime
    if new_state not in VALID_TRANSITIONS.get(runtime.state, []):
        raise InvalidTimerTransition()
    with transaction.atomic():
        runtime.state = new_state
        runtime.save()
        session.status = TIMER_TO_SESSION[new_state]
        session.save()
        SessionEvent.objects.create(session=session, event_type=f'timer_{new_state}')
```

## Serializers pattern

```python
class TaskSerializer(serializers.ModelSerializer):
    subtasks = SubtaskSerializer(many=True, read_only=True)

    class Meta:
        model = Task
        fields = ['id', 'title', 'type', 'status', 'tag_ids', 'tracked_focus_seconds', 'subtasks']
        read_only_fields = ['tracked_focus_seconds']
```

Nested writes for subtasks on create; separate endpoints for subtask updates during sessions.

## URL routing

```python
# config/urls.py
urlpatterns = [
    path('api/v1/auth/', include('apps.auth.urls')),
    path('api/v1/', include(router.urls)),  # tasks, templates, sessions, etc.
]
```

## Middleware stack

| Middleware | Purpose |
|------------|---------|
| SecurityMiddleware | HTTPS, security headers |
| CorsMiddleware | Frontend origin whitelist |
| AuthenticationMiddleware | Attach user |
| (custom) RequestIDMiddleware | Trace logs |

## Settings by environment

| Setting | Dev | Prod |
|---------|-----|------|
| DEBUG | True | False |
| DATABASE | Local Postgres / Docker | RDS via env |
| STATIC/MEDIA | Local | S3 |
| CORS | localhost:3000 | production domain |
| JWT_SECRET | .env file | SSM Parameter Store |

## Testing strategy

| Layer | What to test |
|-------|--------------|
| Services | Template hydration, timer transitions, focus time accumulation |
| API | Auth required, user scoping, launch flow |
| Models | Constraints, unique slugs per user |

## Why Django for this project?

| Need | Django advantage |
|------|------------------|
| Relational domain | ORM + migrations |
| REST API | DRF serializers, viewsets, permissions |
| Auth | Built-in user model extensibility |
| Admin (dev) | Inspect data quickly |
| Time to MVP | Faster than rolling own framework |

**Counter-question ready:** "Why not Node?" — Relational domain with many joins, Django migrations, DRF maturity. Timer ticks are client-driven with event sync — didn't need WebSockets for MVP.
