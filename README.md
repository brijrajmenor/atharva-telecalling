# Netcreators Voice

AI outbound calling for hotels, by Netcreators Automation.

A web app for hotel reservation teams. It runs AI voice calls to guests who have asked about a
stay, and turns the useful conversations into leads the team follows up. The conversations run
on **Sarvam Voice Agents (Samvaad)**, and calls go out from the hotel's **Vobiz** number, which
is connected to Sarvam.

The app never confirms a booking on its own. A call can create or update a lead. Only a team
member can mark a lead *Booking confirmed*, and only by entering the reservation reference.

## What it does

| Area | What the team can do |
| --- | --- |
| **Dashboard** | For the last 7, 30 or 90 days: calls, connect rate, interested guests, qualified leads, confirmed bookings and talk time. Also calls per day, conversation outcomes, the lead pipeline, recent calls and campaign activity. |
| **Campaigns** | Create a campaign from an agent and a set of guests, schedule it in calling hours, launch, pause, resume, stop, and see its history. |
| **Contacts** | Import a CSV with a column-mapping preview, Indian phone-number checks and duplicate detection. Record consent and NDNC status, and keep a do-not-call list. |
| **Live calls** | Follow calls in progress (status only: Sarvam has no live-audio API). |
| **Calls** | Read each call's transcript and the booking details the agent collected. Managers can play the recording if the hotel allows it. |
| **Leads** | Work leads through nine statuses, with notes, assignment and follow-ups. Export to CSV. |
| **AI agents** | Write the agent's script and hotel facts, then copy the generated prompt into the Sarvam dashboard. Place a test call. |
| **Settings** | Property details, calling hours, recording access, the compliance checklist, Sarvam and Vobiz status, webhook deliveries, and the team. |

## Stack

- **Next.js 16** (App Router, Cache Components) with TypeScript, deployed to **Render** as one Node server (`render.yaml`).
- **Firebase Authentication** and **Realtime Database**, on the free **Spark** plan. The app
  uses no Firebase Hosting, Cloud Functions or Firestore.
- **Tailwind CSS 4**, **shadcn/ui** (Radix), **Lucide** icons, **Motion** and **Recharts**. Some
  components are adapted from **21st.dev** and restyled with the app's tokens.
- **Zod** validates every API input and every webhook payload.
- **Vitest** runs the unit tests.

## Quick start (local, with demo data)

You need Node 20.9 or later (22 recommended) and the Firebase CLI (`npm i -g firebase-tools`).
You don't need Sarvam or Vobiz credentials for this.

```powershell
npm install
```

```powershell
Copy-Item .env.example .env.local
```

Then set these in `.env.local`:
- `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-hotel-outbound`
- `FIREBASE_PROJECT_ID=demo-hotel-outbound`
- The two `*_EMULATOR_HOST` lines, uncommented.

```powershell
npm run emulators
```

In a second terminal:

```powershell
npm run seed
```

```powershell
npm run dev
```

Open http://localhost:3000 and sign in with the demo admin that `scripts/seed-emulator.ts`
creates; its email and password are at the top of that file. Seeded records carry a **Demo**
marker. They exist only in the emulator and never reach Sarvam.

> **Windows and `npm run test`:** if Vitest stops with *Cannot find native binding*, npm skipped
> Rolldown's optional native package (npm bug #4828). Install it without saving:
> `npm install --no-save @rolldown/binding-win32-x64-msvc@<rolldown version>`. To find the
> version, run `npm ls rolldown`. This affects only the tests, not `next build`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3000. |
| `npm run build` / `npm start` | Production build and server. |
| `npm run lint` | ESLint, including the React Compiler rules. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm test` | Unit tests: phone rules, eligibility, webhook signatures, payload mapping, CSV, scheduling. |
| `npm run emulators` | Firebase Auth and Realtime Database emulators. The emulator UI is on port 4000. |
| `npm run seed` | Loads demo data into the emulators. It refuses to run against a real project. |
| `npm run bootstrap-admin -- --email you@hotel.com --name "Your Name"` | Makes a user a platform admin, who can then add hotels. |
| `npm run webhook:test -- --campaign <sarvam campaign id>` | Sends a correctly signed sample Sarvam webhook to your app (see [SETUP](docs/SETUP.md#local-development)). |

## Documentation

| Document | Read it for |
| --- | --- |
| [docs/SETUP.md](docs/SETUP.md) | Setting up Firebase, Sarvam and Vobiz, step by step. |
| [docs/DEPLOY-RENDER.md](docs/DEPLOY-RENDER.md) | Deploying to Render: the Blueprint, environment variables, webhooks, go-live checks. |
| [docs/DEPLOY-NETLIFY.md](docs/DEPLOY-NETLIFY.md) | The previous Netlify setup, kept until the move to Render is finished. |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the pieces fit: data model, security rules, API routes, webhook pipeline. |
| [docs/SARVAM-INTEGRATION.md](docs/SARVAM-INTEGRATION.md) | Which Sarvam APIs are used, what is done in the Sarvam dashboard, and the known limits. |
| [docs/COMPLIANCE.md](docs/COMPLIANCE.md) | TRAI, DLT, NDNC, consent, opt-out and recording, and how the app enforces them. |
| [docs/DESIGN.md](docs/DESIGN.md) | The Netcreators Voice design system: tokens, type, components and accessibility. |

## Safety switches

The app places real calls only when **all three** of these are true:

1. An admin has confirmed every item on the compliance checklist (**Settings → Compliance**).
2. Sarvam credentials are set on the server.
3. The server environment variable `OUTBOUND_CALLING_ENABLED` is `true`.

Guests who opted out, are on the do-not-call list, have no recorded consent, are registered on
NDNC, or have invalid or non-Indian numbers are left out of every campaign. See
[docs/COMPLIANCE.md](docs/COMPLIANCE.md).
