# Deploying to Netlify

> **Superseded.** The app now deploys to Render: see [DEPLOY-RENDER.md](DEPLOY-RENDER.md).
> This guide is kept until the move is finished, then it and `netlify.toml` are deleted.

The whole Next.js app runs on Netlify: the pages, the API routes and the Sarvam webhooks.
Firebase provides only Authentication and the Realtime Database, on the free Spark plan. Nothing
is deployed to Firebase except the database security rules.

```
Browser ──► Netlify (Next.js pages + API routes + webhooks) ──► Sarvam API
   │                     │                                        │
   │ live reads          │ Admin SDK writes                       │ signed webhooks
   ▼                     ▼                                        ▼
Firebase Realtime Database + Auth (Spark)          https://<site>.netlify.app/api/webhooks/sarvam/…
```

## Platform support (checked December 2026)

| Next.js feature | Used by this app | Netlify |
| --- | --- | --- |
| App Router, Route Handlers, streaming | Yes | Supported by Netlify's OpenNext adapter, which Netlify applies automatically to Next.js sites. You don't install a plugin. |
| `cacheComponents` | Yes (`next.config.ts`) | Supported by the adapter. |
| `partialPrefetching` (Next.js 16.3+) | Set to `false` | Netlify's docs don't yet say whether the adapter handles Partial Prefetching. The app sets `false` explicitly, keeping per-link prefetching (also the default), and the build no longer warns. To try `true`, check a deploy preview's prefetch requests in the browser's network tab first. |
| `proxy.ts` (formerly middleware) | No | Not needed: security headers come from `headers()` in `next.config.ts`, and every API route checks the Firebase ID token itself. |

**Netlify Functions limits, and how the app stays within them**

| Limit | Value | How the app handles it |
| --- | --- | --- |
| Synchronous run time | 60 s | Each launch request does one step only: either creating the Sarvam campaign or uploading one batch of **500** guests. The browser runs the loop, and **Continue upload** resumes it if the tab closes. Webhooks do one duplicate check and one database write, so they finish in well under a second. |
| Request body | 6 MB | Contact imports are sent in chunks of 1,000 rows, a few hundred KB each. Webhook bodies over 2 MB are refused. |
| Response body | 6 MB buffered, 20 MB streamed | Call recordings are streamed from Sarvam to the browser and never buffered. A recording larger than 20 MB, roughly a very long call depending on the audio format, may fail to play. In that case, play it in the Sarvam dashboard. |
| Environment variables | 4 KB total, in Lambda-compatibility mode only | Netlify documents this cap only for functions in Lambda-compatibility mode. The service-account key is about 1.7 KB, so the full set fits even under that cap. |

## 1. Create the site

1. Push the repository to GitHub, GitLab or Bitbucket.
2. In Netlify, go to **Add new site → Import an existing project** and pick the repository.
3. Netlify detects Next.js. `netlify.toml` in the repository sets the build command
   (`npm run build`), the publish directory and Node 22, so leave the build settings as
   detected.
4. **Before the first deploy,** add the environment variables below. `NEXT_PUBLIC_*` values are
   built into the browser bundle, so a deploy made without them has to be redone.

## 2. Environment variables

Add them under **Site configuration → Environment variables**. On paid plans, set the **Scopes**
as listed. On the free plan every variable is available everywhere, which also works.

| Variable | Scope | Secret? | Value |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Builds | No (public) | Firebase web app config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Builds | No | `your-project.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Builds | No | Firebase project ID |
| `NEXT_PUBLIC_FIREBASE_DATABASE_URL` | Builds | No | Realtime Database URL |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Builds | No | Firebase web app config |
| `NEXT_PUBLIC_USE_FIREBASE_EMULATORS` | Builds | No | `false`, or leave it out |
| `FIREBASE_PROJECT_ID` | Functions | No | Service-account `project_id` |
| `FIREBASE_CLIENT_EMAIL` | Functions | No | Service-account `client_email` |
| `FIREBASE_PRIVATE_KEY` | Functions | **Yes** | Service-account `private_key` |
| `FIREBASE_DATABASE_URL` | Functions | No | Realtime Database URL |
| `SARVAM_API_KEY` | Functions | **Yes** | Sarvam API key |
| `SARVAM_ORG_ID` | Functions | No | From the Sarvam dashboard URL |
| `SARVAM_WORKSPACE_ID` | Functions | No | From the Sarvam dashboard URL |
| `SARVAM_API_BASE_URL` | Functions | No | `https://apps.sarvam.ai/api` |
| `SARVAM_WEBHOOK_ID` | Functions | No | ID of the webhook you create in Sarvam |
| `SARVAM_WEBHOOK_SIGNING_SECRET` | Functions | **Yes** | `whsec_…` signing secret |
| `APP_BASE_URL` | Functions | No | `https://<site>.netlify.app` or your custom domain, with no trailing slash |
| `OUTBOUND_CALLING_ENABLED` | Functions | No | `false` until go-live (see [COMPLIANCE.md](COMPLIANCE.md)) |

Rules:

- **Never put a secret in a `NEXT_PUBLIC_` variable.** Those values are copied into the
  JavaScript every visitor downloads. Only the Firebase web-app identifiers above belong
  there; Firebase protects the data with Auth and the security rules.
- Tick **Contains secret values** for the three secrets. Netlify then hides them in the UI and
  logs, and fails a build that would leak them.
- **`FIREBASE_PRIVATE_KEY`:** paste the key exactly as it appears in the JSON file, including the
  `-----BEGIN PRIVATE KEY-----` lines. The app accepts either literal `\n` sequences or real
  line breaks.
- **Deploy contexts:** deploy previews and branch deploys use the same Firebase project and
  Sarvam workspace. In the variable's **Values** section, choose **Different value for each
  deploy context**. Give `OUTBOUND_CALLING_ENABLED` the value `true` for **Production** only,
  and `false` for **Deploy Previews**, **Branch deploys** and **Local development**, so only
  the production site can place calls. Set this in the UI, not in `netlify.toml`: Netlify
  reads that file only during the build, so functions never see its variables. Keep
  `APP_BASE_URL` pointing at production: Sarvam has one webhook address.
- **Changes need a deploy.** Functions keep the values from the time of their deploy, so
  trigger a new deploy after changing any variable.

### Secret scanning

Netlify scans every build for secrets. Its smart detection may flag the Firebase **web** API key
(it starts with `AIza`), because the key appears in the browser bundle. That is expected and
safe: the key only identifies the project. If the build stops on it:

1. Confirm the flagged value is `NEXT_PUBLIC_FIREBASE_API_KEY` and nothing else.
2. Add an environment variable `SECRETS_SCAN_SMART_DETECTION_OMIT_VALUES` whose value is that
   key.

Don't turn scanning off.

## 3. Deploy and point Sarvam at the site

1. Trigger a deploy. When it finishes, open `https://<site>.netlify.app/api/health`; it should
   return `{"ok":true,…}`.
2. Add the Netlify domain, and any custom domain, to **Firebase → Authentication → Settings →
   Authorized domains**.
3. Create the campaign webhook in Sarvam. The address is
   `https://<site>.netlify.app/api/webhooks/sarvam/campaign`, which **Settings → Sarvam &
   Vobiz** in the app also shows. Then set `SARVAM_WEBHOOK_ID` and
   `SARVAM_WEBHOOK_SIGNING_SECRET` and redeploy. Setting or changing a variable takes effect
   only after a new deploy.

If you add a custom domain later, update `APP_BASE_URL`, update the Sarvam webhook URL and
redeploy.

## 4. Go-live checklist

- [ ] `/api/health` responds.
- [ ] Signing in works on the production domain.
- [ ] **Settings → Sarvam & Vobiz** shows every item green except *Outbound calling switched
      on*, and **Test connection** succeeds.
- [ ] The agent's **Sarvam setup** tab says *Ready*.
- [ ] Every item in **Settings → Compliance** is confirmed by an admin.
- [ ] `OUTBOUND_CALLING_ENABLED=true` is set for the **Production** context only, followed by a
      redeploy.
- [ ] A **test call** to a staff phone completes, and its result appears under **Calls**. If no
      result arrives, press **Fetch from Sarvam** on the call; then check the webhook
      deliveries list.
- [ ] A small first campaign (a handful of guests who agreed to a call) completes, and its
      results arrive under **Settings → Sarvam & Vobiz → Webhooks** as *Processed*.

## Operating

- **Logs:** Netlify → **Logs → Functions**. The app writes one JSON line per event, for example
  `webhook.campaign.rejected` or `call.recording.accessed`. Phone numbers in logs are masked.
- **Webhook problems:** **Settings → Sarvam & Vobiz → Webhooks** lists recent deliveries with
  their result.
  - **401** means the signing secret doesn't match.
  - **503** means the secret isn't set on the server; Sarvam is asked to retry.
  - A duplicate delivery is answered *duplicate* and changes nothing.
- **Rollback:** Netlify → **Deploys** → pick an earlier deploy → **Publish deploy**. Rolling
  back doesn't touch the database, and database records are backward-compatible.
- **Emergency stop:** set `OUTBOUND_CALLING_ENABLED=false` and redeploy. Then **pause** running
  campaigns in the app or in the Sarvam dashboard: the switch blocks new launches, resumes and
  test calls, but campaigns already queued in Sarvam keep running until paused.
