---
title: 13. Interview Q&A Cheat Sheet
description: Likely questions with short answers — system design, tradeoffs, deep dives.
priority: critical
tags: [interview, qa]
---

## Project overview questions

**Q: Tell me about your project.**
A: Productivity Suite — focus platform with Radio (ambient audio), Tasks, and Timer orchestrated by Sessions. Backend is Django REST Framework, PostgreSQL on RDS, deployed on ECS with S3/CloudFront for media. Key design: Timer drives session behavior; audio is independent.

**Q: What was the hardest technical challenge?**
A: Separating timer config from runtime state, and template hydration — copying blueprint into independent session without live references. Also keeping timer as single behavioral controller so session and analytics stay consistent.

**Q: What would you do differently?**
A: Add Celery earlier for stats; consider junction table for tags at scale; Redis for refresh token blocklist if user base grows.

## System design questions

**Q: Draw your architecture.**
A: Client → ALB → ECS (DRF) → RDS PostgreSQL. Media: Client → CloudFront → S3. Async (planned): API → SQS → Celery workers → RDS.

**Q: Where is PostgreSQL?**
A: AWS RDS in a private subnet in our VPC. ECS tasks connect on port 5432 over the VPC. Not publicly accessible. Encrypted at rest and SSL in transit.

**Q: Why ECS over Lambda?**
A: Django is a long-running web server — Gunicorn workers fit containers better. Lambda cold starts and 15-min limit aren't ideal for consistent API latency. ECS gives us Docker parity with local dev.

**Q: Why S3 + CloudFront for audio?**
A: Audio files are large and read-heavy. Postgres BLOBs would bloat backups. S3 is cheap storage; CloudFront caches at edge for low latency globally. API returns URLs, never streams bytes.

**Q: How would you scale this?**
A: Stateless API — add ECS tasks. Read replica for stats. CloudFront scales media automatically. Celery workers scale independently. Future: Redis for multi-device timer sync.

## Domain model questions

**Q: Why copy template data instead of referencing it?**
A: Sessions are historical records. User may edit template later; past sessions should reflect what was actually run, not current template state.

**Q: How do Session and Timer stay in sync?**
A: Timer runtime is authoritative. Session status updated in same DB transaction on timer state change. No independent session pause API.

**Q: Why are tasks persistent, not session-owned?**
A: Tasks represent ongoing work commitments. Progress must survive session end. Sessions temporarily reference tasks via M2M.

**Q: Why tag_ids arrays instead of junction table?**
A: MVP speed — fast reads, simple filtering. Tradeoff: tag deletion requires updating arrays. Would migrate to M2M if tag analytics become complex.

## Auth questions

**Q: How does authentication work?**
A: JWT access token (15 min) in Authorization header for API calls. Refresh token (30 days) hashed in Postgres — used to get new access without re-login. Logout revokes refresh token.

**Q: Why access + refresh instead of one token?**
A: Short access limits damage if stolen. Refresh can be revoked server-side. Industry standard for SPAs and mobile.

**Q: Where are tokens stored?**
A: Access in client memory (not localStorage — XSS risk). Refresh in httpOnly cookie or secure storage. Refresh hash in `refresh_tokens` table.

## Celery / SQS questions

**Q: What does Celery do in your project?**
A: Background task runner for slow work — daily summaries, streak updates, scheduled reminders. Keeps API endpoints like timer pause fast.

**Q: Why SQS as the broker?**
A: Managed, durable, AWS-native. No RabbitMQ/Redis to operate. DLQ for failed jobs. Fits our ECS-on-AWS stack.

**Q: Is Celery deployed?**
A: Planned — architecture designed, on resume as next layer. Core synchronous runtime is built. Would deploy workers as separate ECS service polling SQS.

**Q: Example async job?**
A: On session complete, enqueue `update_streak(user_id)`. Worker reads recent sessions, updates streaks table. API returns 200 immediately.

## API questions

**Q: How do you prevent users seeing each other's data?**
A: Every queryset filtered by `request.user`. Serializers never accept user_id from client — set from auth context. 404 instead of 403 where appropriate to avoid leaking existence.

**Q: Why no WebSockets for timer?**
A: MVP timer ticks client-side with periodic sync on state changes (start/pause/complete). WebSockets add infra complexity we didn't need yet. Would add for multi-device real-time sync.

## Tradeoffs table (memorize)

| Decision | Choice | Tradeoff |
|----------|--------|----------|
| Timer vs Session control | Timer authoritative | Simpler UX; session is orchestrator |
| Template → Session | Copy on launch | Historical accuracy vs storage |
| Tasks | Persistent + session refs | Continuity vs simpler disposable lists |
| Tags | UUID arrays | Fast MVP vs relational purity |
| Media | S3 + CloudFront | Backend doesn't stream; client handles playback |
| Vibe animation | Frontend maps session state | Rich UX without backend media logic |
| Auth | JWT access + refresh | Secure vs simpler single token |
| Async | SQS + Celery (planned) | Reliable retries vs operational complexity |

## Behavioral / STAR prompts

**Situation:** Designing session runtime with timer and audio modules.

**Task:** Avoid conflicting pause controls and wrong analytics when user pauses music.

**Action:** Made Timer the sole behavioral controller; Session derives status; audio controls client-only.

**Result:** Single pause button for focus; analytics accurate; clear separation of concerns for interview explanation.

## 5-minute whiteboard checklist

- [ ] Draw Client → ALB → ECS → RDS
- [ ] Add S3 + CloudFront side path
- [ ] Add SQS → Celery (dotted = planned)
- [ ] Draw Template → Session ← Timer
- [ ] Walk template launch flow
- [ ] Walk timer pause flow
- [ ] Mention built vs planned honestly

## Quick numbers to know

| Metric | Value |
|--------|-------|
| Access token TTL | ~15 minutes |
| Refresh token TTL | ~30 days |
| Django apps | ~9 domain apps |
| Core modules | Radio, Tasks, Timer (+ Session orchestrator) |
| DB | PostgreSQL on RDS |
| Time storage | Integer seconds (not floats) |

:::interview
Practice the **template launch → timer start → pause → complete** flow in under 3 minutes. That's 80% of what interviewers probe on personal projects.
:::
