---
name: api-data-request-security-checks
description: Defensive security review and repeatable test plan for the Express data-request flow (POST /api/generate URL fetch -> article extraction -> AI response) and the authentication endpoints. Covers SSRF, authentication, rate limiting, error handling, output validation, and secret hygiene.
domain: cybersecurity
subdomain: application-security
tags:
- appsec
- ssrf
- authentication
- rate-limiting
- nodejs
- express
- security-testing
- code-review
version: '1.0'
author: security-review
license: Apache-2.0
nist_csf:
- DE.CM-01
- PR.AC-01
- PR.DS-02
mitre_attack:
- T1190
- T1110
- T1078
---

# API Data Request — Security Checks and Testing

> **Scope & Legal Notice:** This README is for authorized security review of **this repository only**. All tests below are written against a local instance you own. The source `skill.md` describes Windows DPAPI credential-access tooling (SharpDPAPI, Mimikatz, Impacket); this project is a Node.js/Express API with no DPAPI artifacts, so that offensive workflow is **out of scope**. Only the skill's *document structure* (frontmatter, objectives, mapping, workflow, validation criteria) is reused here. Do not run any procedure against systems you do not own or have written authorization to test.

## Quick Verdict

| Rating | Summary |
|--------|---------|
| **Overall risk: Medium–High** | The URL-fetch path has a DNS-rebinding SSRF gap and no response-size cap. Login/register are not actually rate limited. Several endpoints leak internal error messages. Do not expose publicly until **SEC-01** and **SEC-02** are fixed. |
| Positive controls already present | HTTPS-only URL schemes, IP-range filtering on DNS results, manual redirects, 10s fetch timeout, Helmet, single-origin CORS, JWT guard on `/api/generate`, bcrypt password hashing, `.env` git-ignored. |

## Overview

The "data request" reviewed here is:

```
POST /api/generate   { url, tone }
   -> verifyTokenMiddlewate        (src/middleware/verify.middleware.js)
   -> limitRequest                 (src/middleware/rateLimiting.middleware.js)
   -> AiController input checks    (src/controller/ai.controller.js)
   -> ExtractArticle(url)          (src/service/ai.extract.js)   <-- SSRF boundary
   -> ResponseAiService(text,tone) (src/service/ai.service.js)   <-- outbound AI call
   -> JSON response
```

Supporting paths reviewed: `POST /api/login`, `POST /api/register`, `src/middleware/procted.js` (currently unused), and `index.js` middleware wiring.

## When to Use

- Before deploying changes to `ai.extract.js`, `ai.controller.js`, or auth routes.
- After any change to CORS, Helmet, JWT, or rate-limit configuration.
- For purple-team validation that SSRF/auth controls actually fire (DE.CM-01).
- As a regression checklist when onboarding new contributors.

## Prerequisites

- Local clone of this repo with a valid `.env` (never commit it — see `.gitignore`).
- Node.js, `npm`, `curl` (or PowerShell `Invoke-WebRequest`), and optionally `jq`.
- A test JWT obtained from a local `POST /api/login`.
- Written authorization for the environment under test.

## Objectives

1. Confirm arbitrary user-supplied URLs cannot reach internal/loopback/link-local services.
2. Confirm authentication cannot be brute-forced and is not user-enumerable.
3. Confirm invalid/expired tokens fail closed with the correct status code.
4. Confirm clients never receive stack traces, driver errors, or internal error strings.
5. Confirm fetched content cannot exhaust memory or drive uncontrolled outbound cost.
6. Confirm secrets and upstream keys are never exposed through the API.

## Current Findings

| ID | Check | Location | Severity | Status |
|----|-------|----------|----------|--------|
| SEC-01 | DNS rebinding / TOCTOU: `dns.lookup()` validates addresses, then `fetch()` re-resolves the hostname. A hostile DNS can return a public IP for the check and `127.0.0.1` for the connection. | `src/service/ai.extract.js:14`, `:34` | **High** | Needs fix |
| SEC-02 | Rate limiter mounted *after* `authRouter`, so `/api/login` and `/api/register` are never rate limited. | `index.js:17` | **High** | Needs fix |
| SEC-03 | Unknown email causes `user.password` on `undefined` -> 500 with a JS error message; valid vs invalid emails are distinguishable (user enumeration). | `src/controller/auth.controller.js:11-18` | Medium | Needs fix |
| SEC-04 | Internal `error.message` returned to clients on login, AI, and token-verification failures. | `auth.controller.js:38`, `ai.controller.js:45`, `verify.middleware.js:29` | Medium | Needs fix |
| SEC-05 | No cap on fetched response body (`await res.text()`), enabling memory-exhaustion DoS from a hostile site. | `src/service/ai.extract.js:40` | Medium | Needs fix |
| SEC-06 | `jwt.verify` failures return **500** instead of 401 and no `algorithms` allowlist is pinned. | `src/middleware/verify.middleware.js:23-29` | Medium | Needs fix |
| SEC-07 | Registration accepts unvalidated input, weak passwords, and uses bcrypt cost `8` (below current guidance). | `src/controller/auth.controller.js:44-48` | Medium | Needs fix |
| SEC-08 | Unused `requireApiKey` would expose `OPENROUTER_API_KEY` to callers, throws in `timingSafeEqual` on length mismatch, and never calls `next()`. | `src/middleware/procted.js:11-20` | Medium (latent) | Remove or fix |
| SEC-09 | AI output returned without schema validation; fetched article text is injected into the model prompt (prompt-injection / untrusted-content risk). | `src/controller/ai.controller.js:22,39` | Medium | Needs fix |
| SEC-10 | Rate-limit window is `15*60*100` = 90 s, not 15 min; no `trust proxy` configuration for Vercel. | `index.js:4-8,17` | Low | Needs fix |
| SEC-11 | Redirects are disabled (breaks legitimate sites), no port allowlist, URL credentials not stripped. | `src/service/ai.extract.js:27-38` | Low | Review |
| SEC-12 | Protocol allowlist, DNS IP-range checks, manual redirects, 10 s timeout, Helmet, single-origin CORS, JWT guard, bcrypt, git-ignored `.env`. | Various | Info | Pass |

## MITRE ATT&CK Mapping

| Technique | Name | Relevance to these checks |
|-----------|------|---------------------------|
| T1190 | Exploit Public-Facing Application | SSRF via crafted `url` (SEC-01), oversized response DoS (SEC-05). |
| T1110 | Brute Force | Missing rate limit on `/api/login` (SEC-02), user enumeration (SEC-03). |
| T1078 | Valid Accounts | Weak password policy / low bcrypt cost (SEC-07) aids credential stuffing. |
| T1552 | Unsecured Credentials | Upstream API key exposure in `procted.js` (SEC-08). |

## Workflow — Repeatable Tests

Start the app locally (`npm run dev`) and obtain a token:

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"your-test-user@example.com","password":"your-password"}' | jq -r .data.token)
```

### 1. SSRF boundary (`ExtractArticle`)

Literal internal targets should be rejected **before** any outbound connection:

```bash
for u in \
  'http://127.0.0.1:3000/' \
  'http://localhost/' \
  'http://169.254.169.254/latest/meta-data/' \
  'http://[::1]/' \
  'http://10.0.0.1/' \
  'http://192.168.1.1/' \
  'file:///etc/passwd'; do
  echo "== $u"
  curl -s -X POST http://localhost:3000/api/generate \
    -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d "{\"url\":\"$u\",\"tone\":\"casual\"}"
done
```

- **Expected after hardening:** HTTP 400 with a generic `Invalid URL` message.
- **Current behaviour:** rejected, but via thrown strings (`BLOCKED_URL` / `BLOECKED_URL` typo) returned as 500 — see SEC-04.

DNS rebinding (SEC-01): in an isolated lab, point a test domain at a DNS server that answers with a public IP on the first query and `127.0.0.1` on the second. Submit that domain as `url` and observe whether the server reaches its own loopback interface. Fix by resolving once and dialing the validated IP directly (custom agent/`lookup` callback), or by re-validating at connect time.

Additional SSRF checks:
- Confirm `redirect: "manual"` is retained; never switch to `follow` without re-validating every hop.
- Send a URL with `user:pass@host` and confirm credentials are not forwarded/logged.
- Send a URL to a public IP on an unusual port (e.g. `:9200`) and decide whether to allowlist `80/443` only.

### 2. Response size / resource exhaustion

Serve a local or controlled endpoint that streams >50 MB of HTML without `Content-Length`, then submit it. Watch server RSS.

- **Expected:** request aborted after a fixed byte limit (e.g. 1–2 MB) with a generic error.
- **Current:** full body buffered in memory (SEC-05).

### 3. Authentication and token handling

```bash
# Missing token -> expect 401
curl -s -i -X POST http://localhost:3000/api/generate \
  -H 'Content-Type: application/json' -d '{"url":"https://example.com"}'

# Malformed / expired token -> currently 500, should be 401
curl -s -i -X POST http://localhost:3000/api/generate \
  -H 'Authorization: Bearer not.a.jwt' -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com"}'

# Unknown email -> currently 500 + JS error, should be generic 401
curl -s -i -X POST http://localhost:3000/api/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"nobody@example.com","password":"x"}'

# Weak/empty registration input -> currently accepted
curl -s -i -X POST http://localhost:3000/api/register \
  -H 'Content-Type: application/json' \
  -d '{"fullname":"","email":"not-an-email","password":"1"}'
```

Also verify `JWT_SECRET` is long (>32 random chars), rotated, and absent from source control. Pin verification with `jwt.verify(token, secret, { algorithms: ["HS256"] })`.

### 4. Rate limiting

```bash
for i in $(seq 1 15); do
  curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/login \
    -H 'Content-Type: application/json' \
    -d '{"email":"nobody@example.com","password":"wrong"}'
done
```

- **Current:** all `500`/`401`, no `429` (SEC-02).
- **Target:** `429` after the configured threshold, with `Retry-After` on both auth and `/api/generate`.
- Fix by mounting `limitRequest` globally (`app.use("/api", limitRequest)`) **before** the routers, or on each auth route directly. Correct the window to `15 * 60 * 1000` and set `app.set("trust proxy", 1)` for Vercel so clients are not bucketed together.

### 5. Error handling and headers

```bash
curl -sI http://localhost:3000/                      # Helmet headers present
curl -s -i -X OPTIONS http://localhost:3000/api/generate \
  -H 'Origin: https://evil.example' \
  -H 'Access-Control-Request-Method: POST'           # no ACAO header expected
```

Confirm no `Access-Control-Allow-Origin: https://evil.example`, no `X-Powered-By`, and that error bodies contain only `status` and a generic `message`.

### 6. Secret hygiene

```bash
git check-ignore -v .env          # must report .env as ignored
git ls-files | Select-String '\.env$'   # must be empty (PowerShell)
```

Delete or disable `src/middleware/procted.js` (SEC-08). Upstream provider keys belong only in server-side environment variables.

### 7. Untrusted AI output

Submit a page containing adversarial instructions in its article body. Confirm returned JSON matches the declared schema (string fields, array lengths, no executable markup) before the frontend renders it. Treat all model output as untrusted; validate with a schema (e.g. Zod) and never auto-publish without review.

## Detection and OPSEC Notes

- Log rejection reasons server-side (`BLOCKED_URL`, size exceeded, token failures) with request ID and source IP — but never return them to the caller.
- Alert on repeated `401`/`429` bursts per IP (DE.CM-01) and on outbound requests to non-allowlisted ports.
- Monitor outbound DNS + egress from the server process; SSRF attempts show as internal connection attempts from the API host.
- Keep `console.log(error)` out of production paths; use a structured logger with redaction.

## Tools and Resources

| Tool | Purpose |
|------|---------|
| `curl` / `Invoke-WebRequest` | Craft auth, SSRF, and rate-limit requests. |
| `jq` | Parse token/response JSON in shell tests. |
| OWASP ASVS / OWASP Top 10 | Baseline for SSRF (A10), broken auth (A07), security misconfiguration (A05). |
| Node `undici` custom `Agent`/`lookup` | Pin validated DNS results to prevent rebinding. |
| Zod / Ajv | Validate AI JSON output before use. |

## Validation Criteria

- [ ] SEC-01 fixed: hostname resolved once, validated IP pinned for the actual connection; rebinding lab test blocked.
- [ ] SEC-02 fixed: `/api/login` and `/api/register` return `429` under brute force.
- [ ] SEC-03 fixed: unknown email and wrong password return the same generic `401`.
- [ ] SEC-04 fixed: no `error.message`, stack, or driver text in any API response.
- [ ] SEC-05 fixed: fetched body capped (e.g. 2 MB) with timeout and content-type check.
- [ ] SEC-06 fixed: token failures return `401`; `algorithms: ["HS256"]` pinned.
- [ ] SEC-07 fixed: input validation, email format, password policy, bcrypt cost >= 12.
- [ ] SEC-08 fixed: `procted.js` removed or rewritten without exposing provider keys.
- [ ] SEC-09 fixed: AI output validated against schema; prompt-injection test reviewed.
- [ ] SEC-10 fixed: 15-minute window, `trust proxy` configured for the deployment.
- [ ] SEC-11 reviewed: redirect/IPv6/port/credential-in-URL behaviour documented.
- [ ] Regression: all checks re-run after every change to the data-request path and recorded with date + reviewer.
