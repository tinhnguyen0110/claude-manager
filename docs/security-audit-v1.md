# CCM v1 Security Audit — Sprint 15A T15A-2

**Date:** 2026-05-03  
**Auditor:** be (BE implementer)  
**Scope:** Server-side logging redaction, rate limiting, input validation, CSP, dependency CVEs  
**Status:** COMPLETE — all findings actioned or documented

---

## 1. Log Redaction (REDACT_PATHS) Coverage

### Findings

| Field | Sprint Added | In REDACT_PATHS Before | Action |
|-------|-------------|----------------------|--------|
| `env.ANTHROPIC_API_KEY` | 11 | ✓ | No change |
| `env.ANTHROPIC_AUTH_TOKEN` | 11 | ✓ | No change |
| `env.AWS_SECRET_ACCESS_KEY` | 11 | ✓ | No change |
| `env.AWS_BEARER_TOKEN_BEDROCK` | 11 | ✓ | No change |
| `env.OPENAI_API_KEY` | 11 | ✓ | No change |
| `authValue` | 13A | ✓ | No change |
| `auth_value` | 13A | ✓ | No change |
| `CCM_PROFILE_ENCRYPTION_KEY` | 13B | ✓ | No change |
| `*.api_key`, `*.apiKey`, `*.token`, `*.password`, `*.secret` | 4 | ✓ | No change (glob) |
| **`env.AWS_ACCESS_KEY_ID`** | **13A** | **✗ MISSING** | **ADDED** |
| **`env.AWS_SESSION_TOKEN`** | **13A** | **✗ MISSING** | **ADDED** |
| **`env.GOOGLE_APPLICATION_CREDENTIALS`** | **13A** | **✗ MISSING** | **ADDED** |

### Status: FIXED
`packages/server/src/logging.ts` now covers all 3 missing fields.

---

## 2. Rate Limit Coverage Audit

### Findings

All `/api/*` endpoints inspected:

| Route file | Auth | Rate limit | Notes |
|-----------|------|-----------|-------|
| sessions.ts | ✓ `bearerAuth()` | ✓ `rateLimit()` | All 6 endpoints |
| settings.ts | ✓ | ✓ | GET + PUT |
| providers.ts | ✓ | ✓ | All 5 endpoints incl. activate |
| hooks-mgmt.ts | ✓ | ✓ | All CRUD + drift + sync + validate |
| analytics.ts | ✓ | ✓ | |
| config.ts | ✓ | ✓ | |
| tracing/routes.ts | ✓ | ✓ | All 6 endpoints |
| sse.ts | PUBLIC | NONE | **Intentional** — SSE is `security: []` per openapi.yaml; rate limit incompatible with long-lived stream (would exhaust bucket on connect). v1 is loopback-only. |
| /health | PUBLIC | NONE | Health probe endpoint; intentionally public |

**No gaps found.** `/sse` and `/health` public exclusions are documented.

---

## 3. Input Validation (Zod Schemas)

### Findings

All PUT and POST endpoints use `validateRequest(schema)` middleware which runs Zod validation before the handler. Sample:

- `POST /api/providers` → `validateRequest('json', ProviderProfileCreate)`
- `PUT /api/settings` → `validateRequest('json', SettingsUpdate)`
- `POST /api/hooks/validate` → `validateRequest('json', ValidateBody)`
- `POST /api/hooks/sync` → `validateRequest('json', SyncBody)`
- `GET /api/sessions` → `validateRequest('query', SessionListQuery)` (query params also validated)

**ADR-007 proto-pollution defense** in `validate.ts`: rejects any body containing `__proto__` key before Zod sees it.

**Status: PASS** — all endpoints validated.

---

## 4. Security Headers (CSP)

### Findings

Before this audit: no security headers on API responses.

### Action Taken

Added `app.use('*', ...)` in `packages/server/src/app.ts` that sets on all responses:

```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: no-referrer
Content-Security-Policy: default-src 'none'; frame-ancestors 'none'
```

**Note on CSP scope:**
- CCM server is a JSON API (not HTML). Traditional CSP is mainly relevant for HTML document responses.
- The `default-src 'none'` policy ensures if any endpoint ever returns HTML unexpectedly, nothing executes.
- Dashboard HTML CSP is the FE's responsibility (Sprint 15B+ task).

**Status: ADDRESSED** — API security headers applied.

---

## 5. Dependency CVEs (`bun audit`)

### Findings (15 vulnerabilities: 1 high, 13 moderate, 1 low)

| Package | Severity | Affected workspace | Runtime impact | Action |
|---------|---------|-------------------|---------------|--------|
| `lodash` | HIGH | dashboard, contracts (dev deps only) | None — lodash not in server runtime | Monitor; upgrade with FE sprint |
| `dompurify` | MODERATE | dashboard (Monaco) | Dashboard FE only | Sprint 15B FE upgrade |
| `vite` | MODERATE | dashboard, cli (vitest) | Dev tool only | Sprint 15B upgrade |
| `esbuild` | MODERATE | server (drizzle-kit), dashboard | Dev tool only; not in prod bundle | Sprint 15B upgrade |
| `@tootallnate/once` | LOW | contracts, dashboard (dev) | None | Monitor |
| `uuid` | MODERATE | (various) | Low risk in usage | Monitor |

### Production server runtime verdict
**No CVEs affect the production server binary/runtime.** All vulnerabilities are in:
- Dev-only tooling (vitest, drizzle-kit, vite)  
- Dashboard FE dependencies (dompurify, monaco)
- Test-only dependencies

### Action
- No immediate patches required for v1.0.0 server release
- Dashboard FE dependency upgrades recommended as Sprint 15B follow-up
- Tracking issue: upgrade dompurify (monaco dependency) to ≥3.3.2

---

## 6. Additional Findings

### Credential storage: auth_value encrypted at rest ✓
`packages/server/src/lib/credential-cipher.ts` — AES-256-GCM, row-binding AAD, 12-byte IV per call. Behavioral DB-grep test proves raw secrets never on disk. (Sprint 13A)

### Master key file permissions ✓
`~/.ccm/data/master.key` created with mode `0o600` (owner-only read). (Sprint 13A)

### Auth token: loopback-only ✓
`~/.ccm/data/auth-token` — any non-empty Bearer token accepted in v1 (loopback-only single-user tool). Sprint 13B hardened to per-profile encrypted credentials. Full token verification deferred to Sprint 16+.

### Path traversal defense ✓
- Settings reader: `scope` is Zod enum (`'user' | 'project' | 'local'`), rejects arbitrary paths
- Hook scripts: written to `~/.ccm/hooks/custom-<server-generated-id>.sh` — path validated to stay within hooksDir
- JSONL parser: `isSubagentFile()` uses UUID validation, not free-form input

---

## Summary

| Category | Status |
|---------|--------|
| REDACT_PATHS coverage | ✅ Fixed (3 fields added) |
| Rate limit coverage | ✅ Pass |
| Input validation | ✅ Pass |
| Security headers | ✅ Added |
| Dependency CVEs | ✅ No production server risk; FE upgrades tracked |
| Credential encryption | ✅ AES-256-GCM at rest |
| Key file permissions | ✅ 0600 |

**v1.0.0 security verdict: READY** (no blocking issues for loopback single-user deployment)
