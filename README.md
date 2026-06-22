# Flowstate / Productivity Suite — Interview Guide

Static site to prepare you for system design interviews about your personal project.

## Quick start

```bash
cd ~/flowstate-project-guide
node scripts/build.mjs    # rebuild content from markdown
python3 -m http.server 8080
# Open http://localhost:8080
```

## Chapters

1. Project Overview & 60-Second Pitch
2. System Architecture
3. Runtime Control Model
4. PostgreSQL & Database Overview
5. Complete Data Models & ER Diagram
6. REST API Design
7. Authentication — Access & Refresh Tokens
8. Django & DRF Backend Structure
9. AWS Infrastructure (ECS, S3, CloudFront, **RDS PostgreSQL**)
10. Celery & SQS — Async Job Processing
11. Key User Flows
12. Deployment & Docker
13. Interview Q&A Cheat Sheet

## Edit content

Chapters live in `content/chapters/*.md` with YAML frontmatter and `##` sections.

After editing:

```bash
node scripts/build.mjs
```

## Deploy to GitHub Pages

```bash
gh auth login   # if needed
./deploy.sh
```
