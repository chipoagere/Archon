# Data sovereignty

This document states precisely what leaves an Archon deployment. It is written to be handed to a
procurement officer or an information-security reviewer without editing.

## Summary

**By default, no laboratory data leaves the server Archon runs on.**

There is no telemetry, no analytics, no error-reporting service, no CDN, no font host, and no
licence check. The application makes no outbound network request in its default configuration.

## What is enforced technically

| Control | Mechanism |
|---|---|
| Browser cannot contact third-party origins | Content-Security-Policy `connect-src 'self'`, set in `next.config.ts` |
| No external scripts, styles, fonts or images | CSP `default-src 'self'`, `img-src 'self' data: blob:`, `font-src 'self' data:` |
| No embedding by third parties | `frame-ancestors 'none'`, `X-Frame-Options: DENY` |
| Attachments served only from this origin | `/api/files` authorises against the owning record and sets a restrictive CSP |
| Outbound webhooks cannot reach internal networks | DNS resolution checked against private and reserved ranges on every delivery |

These are verifiable without reading the source: open the browser developer tools on any page and
observe that no request leaves the origin.

## The one exception: the AI assistant

Archon includes an optional laboratory assistant. It is **disabled by default** and is controlled
by a single environment variable.

| `AI_MODE` | Behaviour | Suitable under a data-residency mandate |
|---|---|---|
| `off` *(default)* | The assistant is hidden entirely and its API returns 503. | Yes |
| `local` | Runs against a model you host yourself (Ollama, vLLM, or any OpenAI-compatible endpoint). Data reaches only that endpoint. | Yes, if the endpoint is inside your boundary |
| `cloud` | Sends the conversation, and whatever sample, notebook and protocol data the assistant retrieves, to OpenRouter over TLS — and on to whichever model provider OpenRouter routes the request to. | **No** |

### If you enable `cloud` mode, understand what is transmitted

The assistant has tools that query your database. When a user asks "which samples are on hold?",
the sample records that answer the question are sent to the external API as part of the
conversation. The same applies to notebook content, protocol definitions and member names.

Cloud mode routes through **OpenRouter**, which is a gateway rather than the model host. Your
data therefore reaches two parties: OpenRouter itself, and the upstream provider serving the
model named in `OPENROUTER_MODEL_*`. Both are outside your boundary, and the upstream provider
changes if you change the model. Review OpenRouter's data-retention settings and the upstream
provider's terms before enabling this in a regulated deployment.

Archon does not hide this:

- Every assistant invocation writes an audit entry recording `externalTransmission: true`.
- The accreditation dashboard shows **Data sovereignty (AI)** as a failed deployment control.
- The generated evidence pack states, in the technical controls table, that the assistant is in
  cloud mode.

An assessor reading the pack will see it. That is deliberate — a sovereignty claim that can be
quietly contradicted by a configuration flag is worth nothing.

### Recommended configuration for regulated deployments

```env
AI_MODE="off"
```

or, to keep the capability without the exposure:

```env
AI_MODE="local"
LOCAL_AI_BASE_URL="http://ollama.internal:11434/v1"
LOCAL_AI_MODEL="llama3.1"
```

## Data at rest

Set `ENCRYPTION_KEY` to enable AES-256-GCM field-level encryption of sensitive content before it is
written to PostgreSQL. This means an attacker with a database dump, or a database administrator
without the application key, cannot read encrypted fields.

The key is held only in the application environment. **Back it up separately from the database** —
a database backup without the key is unrecoverable.

## Data in transit

Archon does not terminate TLS itself. Run it behind a reverse proxy with a valid certificate and
set `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the `https://` origin. The application sets
`Strict-Transport-Security` with a two-year max-age and marks session cookies `Secure` in
production.

If `NEXT_PUBLIC_APP_URL` is not HTTPS, Archon logs a warning at boot and the accreditation
dashboard reports the HTTPS control as failed.

## Outbound webhooks

Webhooks are the only feature that deliberately makes outbound requests, and only to endpoints an
administrator has configured. Each delivery re-validates the target: the hostname is resolved and
every resulting address checked against loopback, link-local, private, carrier-grade NAT and cloud
metadata ranges. Redirects are not followed.

To restrict webhooks to an approved set of destinations:

```env
WEBHOOK_ALLOWED_HOSTS="hooks.yourlab.org,lims.partner.example"
```

## Verifying these claims

1. **Network:** run Archon, open the browser network tab, exercise the application, and confirm
   every request targets your own origin.
2. **Server:** run `ss -tunp` or equivalent on the host and confirm no outbound connections other
   than to your PostgreSQL instance and your SMTP relay.
3. **Source:** the entire outbound surface is three files — `src/lib/actions/webhooks.ts`,
   `src/lib/email/mailer.ts`, and `app/api/assistant/chat/route.ts`. There is nowhere else a
   network call is made.
