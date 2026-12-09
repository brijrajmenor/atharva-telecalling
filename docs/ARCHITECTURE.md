# Architecture

## Principles

1. **The browser reads, the server writes.** Pages subscribe to Realtime Database paths for live
   data. Every change goes through an API route that checks the user's Firebase ID token and
   role, validates the input with Zod, and writes with the Admin SDK. The security rules deny
   all client writes.
2. **Credentials stay on the server.** Sarvam keys, the webhook secret and the service account
   are read only in server modules, which import `server-only`. The browser receives yes/no
   readiness flags only.
3. **Nothing is invented about Sarvam.** The app calls only documented endpoints. Where the API
   has no endpoint, for example editing an agent, the app produces exact instructions for the
   Sarvam dashboard and records when they were carried out. See
   [SARVAM-INTEGRATION.md](SARVAM-INTEGRATION.md).
4. **Calling is gated in three places:** the admin compliance checklist, configured
   credentials, and the `OUTBOUND_CALLING_ENABLED` server switch. Each contact's eligibility is
   checked again at upload time.
5. **Short requests.** Every request finishes in seconds. Long jobs, such as uploading a
   campaign's contacts, are split into steps that the browser drives one at a time, so a
   redeploy or a closed tab never loses more than one step. (The design dates from Netlify's
   60-second function limit and suits any host.)

## Layout

```
src/
  app/
    (app)/                 Signed-in pages (client views rendered inside AuthGate + AppShell)
      dashboard/ campaigns/ contacts/ calls/ leads/ follow-ups/ agents/ settings/
    login/                 Sign-in (prerendered; `instant = true`)
    api/
      hotels/[hotelId]/…   Authenticated JSON API (one folder per resource)
      hotels/              POST: create a hotel (platform admins only)
      webhooks/sarvam/     campaign (HMAC-signed) and outbound (per-call token)
      health/              Liveness probe
  components/
    ui/                    shadcn/ui primitives (Radix), restyled with the Netcreators Voice tokens
    app/                   Product components: AppShell, DataTable, Panel, StatusBadge, …
    providers/             Auth, hotel (current hotel, role, settings), theme
  config/agent/            The editable conversation design: prompt template and variables
  hooks/                   useRtdbList / useRtdbValue, useIntegrationStatus, useMembers, useNow
  lib/
    domain/                Types, Zod schemas, status metadata (shared by client and server)
    integrations/sarvam/   Sarvam client, endpoints, webhook verification, payload mapping
    server/                Auth, Admin SDK, campaign launch, contacts, webhook processor
    compliance.ts phone.ts csv.ts audience.ts datetime.ts metrics.ts leads.ts format.ts
scripts/                   seed-emulator, bootstrap-admin, send-test-webhook
tests/unit/                Vitest
database.rules.json        Realtime Database security rules
```

### Next.js 16 specifics

- **Cache Components** is on (`cacheComponents: true`). The signed-in pages render on the client
  behind the Firebase `AuthGate`, so each `page.tsx` is a small server file that renders a
  client view. Client hooks such as `useSearchParams` sit inside `<Suspense>`, as Cache
  Components requires.
- **`partialPrefetching: false`** is set explicitly. Next.js 16.3 warns when Cache Components is
  on and this option is unset; `false` keeps per-link prefetching. See
  [DEPLOY-RENDER.md](DEPLOY-RENDER.md).
- **Route files export only HTTP handlers.** Shared logic lives in `lib/server`.
- **No `proxy.ts`.** Authentication is checked in each API route, through the `hotelRoute`
  helper, and security headers, including a CSP, come from `headers()` in `next.config.ts`.

## Data model (Realtime Database)

Hotel-scoped collections sit under `/{collection}/{hotelId}/{id}`, so a single rule covers each
hotel's data.

| Path | Who can read | Contents |
| --- | --- | --- |
| `users/{uid}` | that user | Profile, default hotel, `platformAdmin` flag |
| `hotels/{hotelId}` | hotel members | Name, city, time zone (always Asia/Kolkata), contact phone |
| `hotelMembers/{hotelId}/{uid}` | hotel members | Role (`admin`, `manager`, `staff`), name, email |
| `settings/{hotelId}` | hotel members | Calling hours, recording access, Vobiz details, compliance checklist |
| `contacts/{hotelId}/{id}` | hotel members | Guest, phone (E.164), consent, NDNC status, eligibility and its reasons |
| `suppressionList/{hotelId}/{phoneKey}` | hotel members | Do-not-call entries (reason, source, when) |
| `agentConfigurations/{hotelId}/{id}` | hotel members | Agent script and hotel facts; Sarvam IDs; `sarvam.syncedAt` |
| `campaigns/{hotelId}/{id}` | hotel members | Schedule, audience, status, Sarvam campaign ID, counters, pending exclusions |
| `calls/{hotelId}/{id}` | hotel members | One per dial attempt: status, outcome, transcript, extracted booking details |
| `leads/{hotelId}/{id}` | hotel members | Status, booking requirements, assignee, next follow-up, notes, confirmation |
| `followUps/{hotelId}/{id}` | hotel members | Due time, assignee, status |
| `webhookEvents/{eventKey}` | server only | Duplicate-check record and result of each webhook delivery |
| `contactPhoneIndex`, `leadByContact`, `sarvamCampaignIndex`, `contactCampaigns` | server only | Lookup indexes the server keeps |
| `campaignDialled/{hotelId}/{campaignId}/{guest}` | server only | First dial time per guest, so `stats.guestsDialled` counts each guest once even with retries |
| `callWebhookTokens/{hotelId}/{callId}` | server only | SHA-256 of each test call's webhook token |
| `campaignLaunchJobs/{hotelId}/{campaignId}` | server only | The launch snapshot: contacts per batch, next batch, lock |

`.indexOn` entries in `database.rules.json` cover every `orderByChild` query the pages make.
Records created by the seed script carry `demo: true`, and the UI shows a *Demo* marker on them.

### Rules in one sentence

A signed-in user can read a hotel's data only if `hotelMembers/{hotelId}/{uid}` exists, can read
their own `users/{uid}`, and can write nothing. Everything else is server-only.

## API

All hotel routes are `/api/hotels/{hotelId}/…` and wrapped in `hotelRoute(roles, handler)`, which:

1. verifies the `Authorization: Bearer <Firebase ID token>` header;
2. loads `hotelMembers/{hotelId}/{uid}` and checks the role (`ALL_ROLES`, `MANAGERS` or
   `ADMINS`);
3. turns `HttpError`s and Zod failures into JSON `{ error, details? }` with the right status
   code. Field errors are in `details.fieldErrors`, which the forms show next to each field.

Some rules sit beyond the role check, in the handlers themselves:

- **Staff** may update only leads that are assigned to them or unassigned, and cannot reassign
  them.
- **Lead status `booking_confirmed`** requires a `bookingReference`; without one the request
  fails with 422. Calls can never set this status.
- **Agent configuration edits** clear `sarvam.syncedAt` when the Sarvam IDs change, so the UI
  asks for the dashboard to be updated.

The browser calls these routes through `api()` in `lib/api-client.ts`, which attaches the token
and turns errors into an `ApiError`.

## Campaign launch (chunked)

```
[Launch] ──POST /launch────────► prepareLaunch
                                 • checks: switch, credentials, compliance, agent readiness, schedule
                                 • claims the draft (a transaction, so two clicks can't launch twice)
                                 • snapshots eligible contacts into campaignLaunchJobs (batches of 500)
                                 • creates the Sarvam campaign (start ≥ 5 min ahead, since it can't be edited)
         ◄── progress ──────────
loop:    ──POST /launch/batch──► uploadLaunchBatch
                                 • takes a 90-second lock on the job
                                 • checks each contact's eligibility again (late opt-outs are skipped)
                                 • if Sarvam already has this batch's cohort (looked up by name), doesn't resend it
                                 • streams the batch to Sarvam as one cohort (≤ 1000)
         ◄── progress ── until done
```

If the tab closes mid-upload, the campaign page shows **Continue upload**, which carries on from
the next batch. If preparation fails after Sarvam created the campaign, the server cancels the
campaign in Sarvam so nothing dials unexpectedly.

## Webhook pipeline

```
Sarvam ──► /api/webhooks/sarvam/campaign  (HMAC-SHA256 "timestamp.body", ±5 min, whsec_ secret)
       ──► /api/webhooks/sarvam/outbound  (test calls; per-call random token, SHA-256 compared)
              │
              ├─ reject: bad or missing signature → 401 · no secret configured → 503 + Retry-After
              ├─ validate the payload (Zod) → 422 on mismatch
              ├─ claim webhookEvents/{event}: already done → 200 "duplicate"; claimed by another request → 503 + Retry-After
              ├─ normalise: call status, outcome, transcript, booking details
              │     opted_out / wrong_number → do-not-call list (+ a pending exclusion on campaigns that queued them)
              │     interested / callback / human requested → create or update the lead (never booking_confirmed)
              └─ one multi-path update: call + lead + suppression + campaign and contact counters + event result
```

Because each event writes in a single update, a retry after a failure never double-counts.
Unknown payload fields are accepted rather than rejected, so new Sarvam fields don't break
deliveries. Phone numbers are masked in logs.

## Client data hooks

- `useRtdbList(path, query)` and `useRtdbValue(path)` subscribe with `onValue` and unsubscribe on
  unmount. List items get `id` from their key.
- `useIntegrationStatus()` keeps one shared answer per hotel from `GET /integrations`, and starts
  only one request even when several components mount together.
- React Compiler lint rules are enforced: no `setState` directly in effects (state is reset
  during render, or set from promise callbacks), and no impure calls such as `Date.now()` during
  render (`useNow()` or a lazy `useState` instead).

## Security headers

`next.config.ts` sends a Content Security Policy and four other headers:

- **CSP:**
  - Scripts and connections are limited to the site itself and Firebase.
  - No third-party scripts or frames. Firebase Auth is initialised without the popup/redirect
    resolver, which would otherwise load Google's gapi script for a helper iframe; email and
    password sign-in doesn't need it.
  - Framing is disallowed (`frame-ancestors 'none'`), and `object-src` and `form-action` are
    restricted.
  - Scripts keep `'unsafe-inline'` because prerendered pages inline the Next.js bootstrap.
- **HSTS** in production.
- **X-Content-Type-Options:** `nosniff`.
- **Referrer-Policy:** `strict-origin-when-cross-origin`.
- **Permissions-Policy:** turns off the camera, microphone, geolocation and payment.

API responses are `Cache-Control: private, no-store`.

## Tests

`tests/unit` covers the rules most likely to cause harm if they break:

- Indian phone parsing and normalisation.
- Contact eligibility: consent, NDNC, suppression, invalid and international numbers.
- Webhook signature verification: valid, tampered, stale and missing.
- Payload-to-record mapping, including *never confirms a booking automatically*.
- CSV header mapping.
- Audience filters.
- Scheduling inside IST calling hours.
- Agent readiness and rendering.

Run them with `npm test`.
