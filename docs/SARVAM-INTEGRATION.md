# Sarvam integration

Sarvam Voice Agents (Samvaad) holds the conversations. This app prepares the guest lists, starts
and controls campaigns, receives the results, and turns them into calls, leads and do-not-call
entries. The hotel's Vobiz number is a telephony connection inside Sarvam; the app never talks
to Vobiz directly.

Everything below comes from Sarvam's public API documentation, checked in December 2026. Where
the API has no endpoint for something, this document says so and gives the manual step instead.

## Authentication

Every request sends `X-API-Key: <SARVAM_API_KEY>` to `https://apps.sarvam.ai/api`, using the
service prefix for each endpoint. The client is
[`src/lib/integrations/sarvam/client.ts`](../src/lib/integrations/sarvam/client.ts).

**Retries:**

- Reads and updates are retried on 429 (honouring `Retry-After`), 502, 503 and 504.
- Requests that create something are **never retried automatically**: creating a campaign,
  streaming a cohort, placing a call. A blind retry could create a second campaign or dial the
  same guest twice. The app checks Sarvam's current state before trying again.

## Endpoints used

| Purpose | Method and path | Where |
| --- | --- | --- |
| Create campaign | `POST /scheduling/v1/orgs/{org}/workspaces/{ws}/campaigns` | `campaigns.ts` |
| Get / list campaigns | `GET …/campaigns/{id}`, `GET …/campaigns` | `campaigns.ts` |
| Edit campaign (only while scheduled or paused) | `PATCH …/campaigns/{id}` | `campaigns.ts` |
| Pause / resume / cancel | `PUT …/campaigns/{id}/status` `{ action }` | `campaigns.ts` |
| Upload guests (at most 1000 per request) | `POST …/campaigns/{id}/cohorts/stream` | `campaigns.ts` |
| Find an already-uploaded batch | `GET …/campaigns/{id}/cohorts?search=` | `campaigns.ts` |
| Test call | `POST /outbounds/v1/orgs/{org}/workspaces/{ws}/outbounds` | `calls.ts` |
| Look up an attempt | `GET /analytics/v1/{org}/{ws}/{app_id}/attempts` (filter on `attempt_id`) | `calls.ts` |
| Look up an interaction with its transcript | `GET /analytics/v1/{org}/{ws}/{app_id}/interactions` (filter on `interaction_id`) | `calls.ts` |
| Transcript | `GET /analytics/v1/{org}/{ws}/{app_id}/transcripts/{interaction_id}` | `calls.ts` |
| Recording (audio, streamed) | `GET /analytics/v1/{org}/{ws}/{app_id}/recordings/{interaction_id}` | `calls.ts` |

### What the app sends when it creates a campaign

- **`app_config`:**
  - `app_id`, `app_version` and `app_type: "agent"`;
  - `connection_configs`, from the agent's connection ID and phone numbers;
  - `retry_config`, from the campaign form;
  - `attempts_per_second`;
  - `webhook_config.webhook_id = SARVAM_WEBHOOK_ID`, so results arrive signed.
- **`start_timestamp` / `end_timestamp`:** the start is at least 5 minutes ahead, because Sarvam
  can't change a start time after creation.
- **`allowed_schedule`:** time zone `Asia/Kolkata`, the days, and the hours. The form and the
  API both reject hours outside 09:00–21:00.

Each guest in a cohort is sent as:

```json
{
  "user_phone_number": "+9198XXXXXXXX",
  "user_identifier": "<contact id in this app>",
  "app_variables": {
    "customer_name": "…",
    "hotel_name": "…",
    "agent_name": "…",
    "previous_enquiry": "…",
    "campaign_offer": "…"
  },
  "app_overrides": { "initial_language_name": "…" }
}
```

`campaign_offer` is the optional "Offer for guests" text from the campaign form (empty when there is none, cut to 300 characters). It is fixed once guests are queued on Sarvam. The agent prompt tells the agent it may repeat only this offer.

`previous_enquiry` is cut to 300 characters. The language is either the campaign's language or
the guest's preferred language, depending on the campaign setting.

`app_variables` keys must exist as input variables on the agent in Sarvam, and Sarvam accepts
only string values.

## Work done in the Sarvam dashboard

Sarvam's public API has **no endpoints to create or edit an agent**: not its instruction, voice,
languages, variables or telephony connection. So:

1. The app's **AI agents** page holds the hotel's script and facts, starting from
   [`src/config/agent/hotel-agent-prompt.ts`](../src/config/agent/hotel-agent-prompt.ts).
2. **Sarvam setup** renders two things to paste into the dashboard:
   - the full instruction text;
   - the variable specification. Its source is
     [`src/config/agent/output-variables.ts`](../src/config/agent/output-variables.ts).
3. An admin pastes both, connects the Vobiz connection, commits the agent, and copies back four
   values: **App ID**, **version**, **connection ID** and **agent number(s)**.
4. The admin presses **Sarvam is up to date**. Any later edit shows *Update Sarvam* until it is
   pasted again. Campaigns can't launch until all four IDs are present.

**Output variables the agent must extract:**

- `call_outcome`, an enum: `interested`, `callback_requested`, `human_requested`,
  `not_interested`, `opted_out`, `wrong_number`, `no_conversation`;
- `check_in_date`, `check_out_date`;
- `adults`, `children`, `rooms`;
- `room_preference`, `budget_per_night`;
- `purpose_of_visit`, `special_requirements`;
- `preferred_language`, `callback_time`;
- `customer_comments`.

The app reads them from the variables the agent returns at the end of the call. Names are
matched loosely (`Call Outcome` works for `call_outcome`), and so are values (`Interested.` or
`hot lead` count as `interested`). Booking details come only from these variables.

If `call_outcome` is missing, the app decides from the evidence it has, in this order:

1. opt-out or wrong-number phrases in what the guest said (these always win);
2. stay dates and party size the agent extracted: the guest is **interested**;
3. other "not interested" phrases;
4. booking signals in the guest's own words (a month, adults, rooms, a package or booking),
   in English, Hindi or Gujarati: two or more mean **interested**.

Otherwise the outcome is *unknown*. Outcomes decided this way are marked as estimated on the
call page. Staff can always set **Guest interest** on the call (interested, call back later,
wants to talk to staff, not interested); the guest's lead follows that choice.

## Webhooks

| Kind | Route | How it's authenticated |
| --- | --- | --- |
| Campaign attempt (one per dial attempt) | `POST /api/webhooks/sarvam/campaign` | `Sarvam-Signature: sha256=<hex>` = HMAC-SHA256 of `"<Sarvam-Timestamp>.<raw body>"` with the full `whsec_…` secret. Timestamps more than 5 minutes off are rejected. Compared in constant time. |
| Instant outbound (test calls) | `POST /api/webhooks/sarvam/outbound` | Sarvam can't sign inline webhook URLs. The app puts a random 24-byte token in `webhook_config.metadata`, stores its SHA-256, and compares the two on delivery. |

Both routes:

- Validate the payload with Zod and accept unknown fields.
- Ignore duplicates: each event is claimed once in `webhookEvents`.
- Map Sarvam's states into the app's call statuses and outcomes in
  [`mappers.ts`](../src/lib/integrations/sarvam/mappers.ts).
- Write everything in one update.
- Return a non-2xx status on failure, so Sarvam redelivers.

To check the pipeline without a live call, run `npm run webhook:test`.

**On Netlify:** the route reads the raw request text before parsing anything, so the HMAC
covers exactly the bytes Sarvam signed. This can't be exercised locally against Netlify itself.
After the first deploy, run one campaign with a single guest (or point `npm run webhook:test
-- --url https://<site>.netlify.app` at a test campaign) and check that the delivery shows as
*Processed* in **Settings → Sarvam & Vobiz → Webhooks**. A 401 there means the signature
headers or the secret don't match.

## Limitations (and what the app does instead)

| Limitation | Effect | What the app does |
| --- | --- | --- |
| **No API to create or edit agents.** | The prompt and variables can't be pushed automatically. | Generates paste-ready text, tracks sync with `syncedAt`, and blocks launches until the IDs are filled in. |
| **No live call events or audio.** | No live transcript or listen-in. | **Live calls** shows dialing and in-progress state from the records the app keeps, and points to Sarvam's own monitoring. |
| **The campaign start time can't be edited after creation.** | A slow upload could miss the start. | Schedules the start at least 5 minutes after launch and uploads in batches before it. |
| **No documented format for exclusion (`stop_file`) cohorts.** | Opt-outs from a campaign that has already started can't be removed through the API. | The app checks each guest's eligibility again before every upload batch. A guest who opts out after being queued is listed on the campaign as a **pending exclusion**, with instructions to add them to an exclusion cohort in the Sarvam dashboard and then mark it handled. They stay on the app's do-not-call list either way. |
| **At most 1000 guests per cohort stream.** | Large lists need several requests. | Batches of 500, one request each, within Netlify's 60-second limit. |
| **Instant-outbound webhooks are unsigned.** | Anyone could post to the URL. | A per-call random token is checked against a stored hash. |
| **Webhooks can be lost** (for example during a redeploy). | A call may stay *Dialing*. | **Fetch from Sarvam** on the call page reads the attempt, interaction and transcript from the Analytics API. |
| **Recordings can be large; Netlify streams up to 20 MB per response.** | Very long calls may not play in the app. | Recordings are streamed, never stored. Managers can play them only if the hotel allows it. For very long calls, use the Sarvam dashboard. Sarvam's retention settings control how long they are kept. |
| **Analytics lists are cached for about 60 s and rate-limited.** | *Fetch from Sarvam* may need a minute after a call ends. | 429 responses are retried with `Retry-After`; the error shown says to try again shortly. |
| **The app can't query the NDNC registry or verify DLT registration.** | Compliance can't be checked automatically. | Admin attestation plus per-contact consent and NDNC fields. See [COMPLIANCE.md](COMPLIANCE.md). |

If Sarvam adds endpoints for any of these, add them in
[`src/lib/integrations/sarvam`](../src/lib/integrations/sarvam) with types taken from the
official docs, and replace the manual step.
