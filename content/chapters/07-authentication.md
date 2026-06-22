---
title: 7. Authentication — Access & Refresh Tokens
description: JWT flow, token rotation, OAuth, security — how auth works end to end.
priority: critical
tags: [auth, jwt, security]
---

## Why access + refresh tokens?

| Token | Lifetime | Storage | Purpose |
|-------|----------|---------|---------|
| **Access token** | Short (15 min) | Client memory | Sent on every API request |
| **Refresh token** | Long (7–30 days) | httpOnly cookie OR secure storage | Get new access token without re-login |

**Problem with single long-lived token:** If stolen, attacker has access until expiry. Short access tokens limit damage; refresh tokens can be revoked server-side.

## Auth flow overview

```
1. Login → server returns access + refresh
2. Client stores access in memory, refresh in httpOnly cookie
3. Every API call: Authorization: Bearer <access>
4. Access expires → POST /auth/token/refresh/ with refresh
5. Server validates refresh (DB hash), returns new access (+ optionally new refresh)
6. Logout → revoke refresh token in DB
```

## Login response

```json
POST /api/v1/auth/login/
{ "email": "user@example.com", "password": "..." }

→ 200
{
  "access": "eyJhbGciOiJIUzI1NiIs...",
  "refresh": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "display_name": "Ali"
  }
}
```

## Access token (JWT) payload

```json
{
  "sub": "user-uuid",
  "exp": 1719000000,
  "iat": 1718999100,
  "type": "access"
}
```

- Signed with `JWT_SECRET` (env var / SSM)
- **Not stored in database** — stateless verification
- DRF: `JWTAuthentication` validates signature + expiry on each request

## Refresh token

- Longer-lived JWT or opaque random string
- **Hashed** and stored in `refresh_tokens` table
- Enables revocation (logout, password change, suspicious activity)

```python
# On login — store hashed refresh
RefreshToken.objects.create(
    user=user,
    token_hash=hash_token(raw_refresh),
    expires_at=now() + timedelta(days=30),
)
```

## Token refresh endpoint

```json
POST /api/v1/auth/token/refresh/
{ "refresh": "eyJ..." }

→ 200
{ "access": "eyJnew..." }
```

Optional **rotation:** also return new refresh, revoke old one. More secure — stolen refresh token only works once.

## Logout

```json
POST /api/v1/auth/logout/
{ "refresh": "eyJ..." }

→ 204
```

Sets `revoked_at` on refresh token row. Access token still valid until expiry (15 min) — acceptable tradeoff at this scale. For stricter: maintain blocklist in Redis.

## OAuth (Google)

```
POST /api/v1/auth/google/
{ "id_token": "google-id-token-from-client" }

→ Server verifies with Google, finds/creates AuthIdentity + User
→ Returns access + refresh (same as email login)
```

### `auth_identities` table role

| provider | provider_user_id | password_hash |
|----------|------------------|---------------|
| email | email hash | bcrypt hash |
| google | Google `sub` | NULL |
| apple | Apple `sub` | NULL (planned) |

One user can have multiple identities (link Google + email later).

## DRF configuration

```python
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework_simplejwt.authentication.JWTAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
}
```

Public endpoints (register, login, refresh) use `@permission_classes([AllowAny])`.

## Security checklist

| Practice | Implementation |
|----------|----------------|
| HTTPS only | ALB TLS termination |
| Short access TTL | 15 minutes |
| Refresh rotation | Optional on each refresh |
| Password hashing | bcrypt via Django `make_password` |
| User scoping | `filter(user=request.user)` everywhere |
| Secrets in env | JWT_SECRET, DB creds in SSM — not in code |
| CORS | Whitelist frontend origin only |

## Resume vs implementation note

Resume says **"token-based auth"** — this covers both DRF Token auth and JWT. For interviews, explain **JWT access + refresh** as the production pattern:

> "We use JWT access tokens for stateless API auth and refresh tokens stored hashed in Postgres for session continuity and revocation."

If you used DRF's built-in Token auth initially, say:

> "Started with DRF Token auth for simplicity; designed migration path to JWT with refresh rotation for mobile and better security."

## Common interview questions

**Q: Why not store JWT in localStorage?**
A: XSS can steal it. Access token in memory + refresh in httpOnly cookie reduces XSS impact.

**Q: What happens on password change?**
A: Revoke all refresh tokens for user — forces re-login on all devices.

**Q: How do you prevent token replay?**
A: Short access TTL + refresh rotation + revoked refresh rows in DB.

:::interview
Draw the login → API call → refresh → logout loop on whiteboard. Interviewers love seeing you understand the full lifecycle, not just "we use JWT."
:::
