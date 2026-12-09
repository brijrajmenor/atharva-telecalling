# Setup

This guide sets up the services the app depends on, in order:

1. [Firebase](#1-firebase-spark-plan) (Auth + Realtime Database, free Spark plan)
2. [Render](#2-render), a short pointer: the full guide is [DEPLOY-RENDER.md](DEPLOY-RENDER.md)
3. [The first admin and hotel](#3-first-admin-and-first-hotel)
4. [Sarvam](#4-sarvam-voice-agents): the API key, webhook and agent
5. [Vobiz](#5-vobiz-number), connected through Sarvam
6. [Compliance and go-live](#6-compliance-and-the-calling-switch)

Local development with emulators is covered [at the end](#local-development).

---

## 1. Firebase (Spark plan)

The app uses Firebase **Authentication** (email and password) and the **Realtime Database**
only. Both are free on Spark. Do not turn on Firebase Hosting, Cloud Functions, App Hosting or
Firestore, and do not upgrade to Blaze: Render runs the server code.

1. Create a project at <https://console.firebase.google.com>.
2. **Authentication → Sign-in method:** enable **Email/Password**. Leave the other providers
   off.
3. **Authentication → Settings → Authorized domains:** add your Render domain
   (`<service>.onrender.com`) and any custom domain.
4. **Realtime Database → Create database.** Pick a location near India, for example
   `asia-southeast1`, and start in **locked mode**.
5. **Deploy the security rules** from this repository. This deploys only the database rules and
   works on Spark:
   ```powershell
   firebase deploy --only database --project <your-project-id>
   ```
   The rules let signed-in hotel members read their own hotel's data. Nobody can write from the
   browser: every write goes through the app's API, which checks the member's role first.
6. **Project settings → General → Your apps → Web app.** Register a web app and copy its config
   into the `NEXT_PUBLIC_FIREBASE_*` variables. These values identify the project; they are not
   secrets.
7. **Project settings → Service accounts → Generate new private key.** From the downloaded JSON,
   copy `project_id`, `client_email` and `private_key` into `FIREBASE_PROJECT_ID`,
   `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY`. Treat this file like a password: never
   commit it, and delete the download once the values are stored in Render.

> **Spark limits to watch:** 100 simultaneous database connections, 1 GB stored and 10 GB
> downloaded per month. Every open browser tab holds one connection. A single hotel team stays
> far below these limits, but check **Realtime Database → Usage** after launch.

## 2. Render

Create the Render service from the Blueprint (`render.yaml`) and add every environment variable
before you continue. Sarvam needs the service's public HTTPS address for its webhooks. Follow
[DEPLOY-RENDER.md](DEPLOY-RENDER.md), then come back here.

## 3. First admin and first hotel

Only a **platform admin** can add a hotel. Create the first one from your computer, pointing
`--key` at the service-account JSON you downloaded in step 1.7:

```powershell
npm run bootstrap-admin -- --key "C:\path	o\service-account.json" --email you@yourhotel.com --name "Your Name"
```

Without `--key`, the script uses `.env.local`, which normally targets the local emulators.

- If the account doesn't exist, the script creates it and prints a one-time password-reset link.
  Open the link to choose a password.
- To remove platform-admin rights later, run the same command with `--revoke`.

Sign in to the deployed site. Because you belong to no hotel yet, the app asks for the hotel's
details and makes you that hotel's first **admin**. Add the rest of the team from
**Settings → Team**. New members get an email to set their password.

| Role | Can |
| --- | --- |
| **Staff** | View contacts, campaigns, calls and leads. Work leads that are assigned to them or unassigned: notes, follow-ups, status changes. Create leads. |
| **Manager** | Everything staff can do, plus: import and edit contacts, add numbers to the do-not-call list, create and run campaigns, build agents, place test calls, assign any lead, play recordings (when allowed). |
| **Admin** | Everything, plus: settings, the compliance checklist, the team, removing numbers from the do-not-call list, Sarvam connection tests and webhook delivery history. |

## 4. Sarvam Voice Agents

### 4.1 API access

1. In the Sarvam dashboard, open **Settings → API keys** and create a key. Store it as
   `SARVAM_API_KEY`.
2. The **organisation ID** and **workspace ID** appear in the dashboard URL. Store them as
   `SARVAM_ORG_ID` and `SARVAM_WORKSPACE_ID`.
3. Keep `SARVAM_API_BASE_URL=https://apps.sarvam.ai/api` unless Sarvam gives you another base
   URL.

### 4.2 Campaign webhook (signed)

1. Sarvam dashboard → **Settings → Webhooks** → create a webhook:
   - **URL:** `https://<service>.onrender.com/api/webhooks/sarvam/campaign`. The exact address is
     shown in the app under **Settings → Sarvam & Vobiz → Webhooks**.
   - **Signing secret:** create the webhook with one.
2. Store the webhook's ID as `SARVAM_WEBHOOK_ID`. Store the signing secret (it starts with
   `whsec_`) as `SARVAM_WEBHOOK_SIGNING_SECRET`. Sarvam shows the secret only once.
3. Redeploy so the new variables take effect.
4. In the app, open **Settings → Sarvam & Vobiz** and press **Test connection**.

Every campaign the app creates uses this stored webhook. Deliveries without a valid signature
are rejected. Test calls use the second address,
`/api/webhooks/sarvam/outbound`. Sarvam cannot sign those, so the app checks a single-use token
that it attaches to each test call instead. You don't register this address anywhere.

### 4.3 Build the agent

Sarvam's API cannot create or edit an agent, so this part happens in the Sarvam dashboard,
guided by the app:

1. In the app, go to **AI agents → New configuration** and fill in the hotel facts, rooms, FAQs
   and script. The defaults come from
   [`src/config/agent/hotel-agent-prompt.ts`](../src/config/agent/hotel-agent-prompt.ts).
2. Open the configuration's **Sarvam setup** tab and work through its checklist:
   - Create the agent in Sarvam and paste the generated **instruction**.
   - Add the **input variables**: `customer_name`, `hotel_name`, `agent_name`,
     `previous_enquiry`.
   - Add the **output variables**, with each one's type, values and extraction prompt as listed.
   - Choose the voice and languages, and connect the Vobiz telephony connection.
   - **Commit** the agent.
3. Copy the **App ID**, **version**, **connection ID** and **agent phone number(s)** from Sarvam
   into the configuration's **Sarvam connection** panel.
4. Press **Sarvam is up to date**. If you edit the configuration later, the app shows *Update
   Sarvam* until you paste the new instruction and press the button again.
5. Use **Place test call** to call a number you control. Test calls need Sarvam credentials
   and the server calling switch (section 6), but not the compliance checklist, so you can hear
   the agent before go-live. Numbers on the do-not-call list are refused.

Details: [SARVAM-INTEGRATION.md](SARVAM-INTEGRATION.md).

## 5. Vobiz number

Vobiz connects to Sarvam, not to this app:

1. In the Sarvam dashboard, add the Vobiz number as a **telephony connection**, with the SIP
   credentials or trunk details Vobiz gives you.
2. Attach that connection to the agent (step 4.3).
3. In the app, open **Settings → Sarvam & Vobiz → Vobiz number**. Record the number, the
   connection name and its status, so the team knows which number guests see.
4. Ask Vobiz to confirm that the number is allowed for your call category. Promotional calls
   use the 140 series; service and transactional calls use the 160 series. See
   [COMPLIANCE.md](COMPLIANCE.md).

## 6. Compliance and the calling switch

1. An admin completes **Settings → Compliance**. Every item needs a tick, and the record keeps
   who confirmed it and when.
2. Only then set `OUTBOUND_CALLING_ENABLED=true` in Render and redeploy. This second,
   deliberate step is the server's master switch: while it is off, the API refuses launches and
   test calls whatever the checklist says.
3. Import contacts with consent and NDNC status recorded, create a campaign, and launch.

---

## Local development

```powershell
npm install
```

```powershell
Copy-Item .env.example .env.local
```

In `.env.local`, for the emulators:

```ini
NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-hotel-outbound
FIREBASE_PROJECT_ID=demo-hotel-outbound
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000
# The SDKs reroute these to the emulator; keep the normal URL shape.
NEXT_PUBLIC_FIREBASE_DATABASE_URL=https://demo-hotel-outbound-default-rtdb.firebaseio.com
FIREBASE_DATABASE_URL=https://demo-hotel-outbound-default-rtdb.firebaseio.com
```

Then run each of these in its own terminal:

```powershell
npm run emulators
```

```powershell
npm run seed
```

```powershell
npm run dev
```

- The emulator UI is at http://localhost:4000. The demo admin's sign-in is at the top of
  [`scripts/seed-emulator.ts`](../scripts/seed-emulator.ts).
- Seeded records are marked **Demo**, and the API never sends them to Sarvam.
- To try the webhook pipeline without Sarvam:
  1. Put any `whsec_…` value in `SARVAM_WEBHOOK_SIGNING_SECRET` in `.env.local`. The dev server
     reloads it automatically.
  2. The script needs the **Sarvam** campaign ID of a campaign this app launched. Seeded
     campaigns have none, so link one in the emulator UI (http://localhost:4000 → Realtime
     Database):
     - set `campaigns/<hotelId>/<campaignId>/sarvam/campaignId` to any value, for example
       `local-test`;
     - add `sarvamCampaignIndex/local-test` = `{ "hotelId": "<hotelId>", "campaignId": "<campaignId>" }`.
  3. Run:
     ```powershell
     npm run webhook:test -- --campaign local-test --contact <contactId> --outcome interested
     ```
     Add `--repeat 3` to check that duplicate deliveries are ignored, or `--bad-signature` to
     check that unsigned deliveries are rejected.

### Checks

```powershell
npm run lint
```

```powershell
npm run typecheck
```

```powershell
npm test
```

On Windows, if Vitest reports *Cannot find native binding*, npm skipped Rolldown's native
package (npm bug #4828). Install it without saving it:

```powershell
npm install --no-save @rolldown/binding-win32-x64-msvc@<version from `npm ls rolldown`>
```
