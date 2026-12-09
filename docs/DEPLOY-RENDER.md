# Deploying to Render

The whole Next.js app runs on Render as one always-on Node server (`next start`): the pages, the
API routes and the Sarvam webhooks. Firebase provides only Authentication and the Realtime
Database, on the free Spark plan. Nothing is deployed to Firebase except the database security
rules.

```
Browser ──► Render web service (next start: pages + API routes + webhooks) ──► Sarvam API
   │                     │                                                  │
   │ live reads          │ Admin SDK writes                                 │ signed webhooks
   ▼                     ▼                                                  ▼
Firebase Realtime Database + Auth (Spark)        https://<service>.onrender.com/api/webhooks/sarvam/…
```

[`render.yaml`](../render.yaml) in the repository root is a Render **Blueprint**: it describes
the service (build and start commands, region, instance size, health check) and lists every
environment variable. Secret values are never in the file; Render asks for them.

## Platform notes (checked December 2026)

| Topic | This app on Render |
| --- | --- |
| Next.js features | `next start` supports everything the app uses: App Router, Route Handlers, streaming and `cacheComponents` (Next.js docs, *Self-hosting*). No adapter or plugin is needed. |
| Instance | `0.5c-512mb` (0.5 CPU, 512 MB), the smallest paid instance. Paid instances never sleep, so Sarvam's webhooks are answered at once. **Don't use the free instance:** it sleeps after 15 minutes without traffic and takes about a minute to wake, which delays or loses webhook deliveries. If the service restarts for lack of memory, change `plan` in `render.yaml` to `1c-2g`. |
| Region | `singapore`, the closest Render region to India. It can't be changed after the service is created. |
| Node.js | 22, set by `NODE_VERSION` in `render.yaml` and by [`.node-version`](../.node-version). New Render services otherwise default to a newer Node line than the one this app is tested on. |
| Port | Render sets `PORT`; `next start` listens on it on `0.0.0.0`. Nothing to configure. |
| Public address | Render sets `RENDER_EXTERNAL_URL` (`https://<service>.onrender.com`). The app uses it for webhook addresses when `APP_BASE_URL` is not set. |
| Disk | Ephemeral: the Next.js cache starts empty after each deploy. The app keeps all data in Firebase, so nothing is lost. |
| Request sizes | The app keeps its short-request design: a campaign upload is one request per batch of 500 guests, and contact imports go in chunks of 1,000 rows. A redeploy waits up to 30 seconds (`maxShutdownDelaySeconds`) for requests in flight. |

Check current prices on [render.com/pricing](https://render.com/pricing) before you start.

## 1. Create the service from the Blueprint

1. Sign in at <https://dashboard.render.com> with GitHub, and allow Render to read the
   repository `atharva-telecalling`.
2. **New → Blueprint**, pick the repository and the `main` branch. Render reads `render.yaml`
   and shows one web service, `netcreators-voice`.
3. Render asks for every variable marked `sync: false`. Fill them in from the table below.
   **All of them are needed before the first build:** `NEXT_PUBLIC_*` values are built into the
   browser bundle, so a build made without them has to be redone.
4. Apply. Render runs `npm ci && npm run build`, then `npm start`. The first build takes a few
   minutes.

If the service name `netcreators-voice` is taken, Render gives the address a suffix. Use the
address Render shows wherever this guide says `<service>.onrender.com`.

## 2. Environment variables

Values entered in the Blueprint form are stored by Render, not in the repository. Edit them later
under the service's **Environment** tab.

| Variable | Secret? | Value |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | No (public) | Firebase web app config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | No | `your-project.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | No | Firebase project ID |
| `NEXT_PUBLIC_FIREBASE_DATABASE_URL` | No | Realtime Database URL |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | No | Firebase web app config |
| `FIREBASE_PROJECT_ID` | No | Service-account `project_id` |
| `FIREBASE_CLIENT_EMAIL` | No | Service-account `client_email` |
| `FIREBASE_PRIVATE_KEY` | **Yes** | Service-account `private_key` |
| `FIREBASE_DATABASE_URL` | No | Realtime Database URL |
| `SARVAM_API_KEY` | **Yes** | Sarvam API key |
| `SARVAM_ORG_ID` | No | From the Sarvam dashboard URL |
| `SARVAM_WORKSPACE_ID` | No | From the Sarvam dashboard URL |
| `SARVAM_WEBHOOK_ID` | No | ID of the webhook created in step 3 (leave empty on the first deploy) |
| `SARVAM_WEBHOOK_SIGNING_SECRET` | **Yes** | `whsec_…` secret from step 3 (leave empty on the first deploy) |

Set by `render.yaml`, no input needed: `NODE_VERSION=22`, `NEXT_TELEMETRY_DISABLED=1`,
`NEXT_PUBLIC_USE_FIREBASE_EMULATORS=false`, `SARVAM_API_BASE_URL=https://apps.sarvam.ai/api`
and `OUTBOUND_CALLING_ENABLED=false`.

Optional: `APP_BASE_URL`, only for a custom domain (with no trailing slash).

Rules:

- **Never put a secret in a `NEXT_PUBLIC_` variable.** Those values are copied into the
  JavaScript every visitor downloads. Only the Firebase web-app identifiers above belong there;
  Firebase protects the data with Auth and the security rules.
- **`FIREBASE_PRIVATE_KEY`:** paste the key exactly as it appears in the JSON file, including the
  `-----BEGIN PRIVATE KEY-----` lines. The app accepts either literal `\n` sequences or real line
  breaks, so a multi-line paste works.
- **Changes need a redeploy.** After saving a variable, let Render redeploy. A change to a
  `NEXT_PUBLIC_` variable needs a new **build**, because those values are fixed at build time.
- Everyone with access to the Render service can read these values. Invite only the people who
  need it.

## 3. Point Firebase and Sarvam at the new address

1. Open `https://<service>.onrender.com/api/health`. It should return `{"ok":true,…}`.
2. **Firebase → Authentication → Settings → Authorized domains:** add `<service>.onrender.com`
   and any custom domain. Signing in fails on a domain that isn't listed.
3. Create the signed campaign webhook in Sarvam for the new address. Sarvam shows the signing
   secret only once, so this script prints it for you:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\create-sarvam-webhook.ps1 -AppBaseUrl https://<service>.onrender.com
   ```
   It asks for the Sarvam API key and prints `SARVAM_WEBHOOK_ID` and
   `SARVAM_WEBHOOK_SIGNING_SECRET`.
4. Put both values in the service's **Environment** tab and let it redeploy.
5. In the app, open **Settings → Sarvam & Vobiz**. The webhook addresses there should now start
   with `https://<service>.onrender.com`. Press **Test connection**.

If you add a custom domain later, add it in Render (**Settings → Custom domains**), set
`APP_BASE_URL`, add it to Firebase's authorized domains, create a new Sarvam webhook for it and
redeploy.

## 4. Go-live checklist

- [ ] `/api/health` responds.
- [ ] Signing in works on the Render address.
- [ ] **Settings → Sarvam & Vobiz** shows every item green except *Outbound calling switched
      on*, and **Test connection** succeeds.
- [ ] The agent's **Sarvam setup** tab says *Ready*, and the Sarvam agent has every input
      variable the setup tab lists, including `campaign_offer`.
- [ ] Every item in **Settings → Compliance** is confirmed by an admin.
- [ ] `OUTBOUND_CALLING_ENABLED` is changed to `true` in the **Environment** tab, followed by a
      redeploy.
- [ ] A **test call** to a staff phone completes, and its result appears under **Calls**. If no
      result arrives, press **Fetch from Sarvam** on the call; then check the webhook deliveries
      list.
- [ ] A small first campaign (a handful of guests who agreed to a call) completes, and its
      results arrive under **Settings → Sarvam & Vobiz → Webhooks** as *Processed*.

## 5. Retiring Netlify

Do this only after the go-live checklist passes on Render.

1. **Sarvam:** delete the old webhook that points at `atharva-telecalling.netlify.app`, so
   results are not sent to the old address.
2. **Netlify:** stop builds for the site (**Project configuration → Build & deploy → Stop
   builds**) or delete the site, so pushes to GitHub no longer start Netlify builds.
3. **Firebase:** remove `atharva-telecalling.netlify.app` from the authorized domains.
4. **Repository:** delete `netlify.toml` and `docs/DEPLOY-NETLIFY.md`.

## Operating

- **Logs:** Render → the service → **Logs**. The app writes one JSON line per event, for example
  `webhook.campaign.rejected` or `call.recording.accessed`. Phone numbers in logs are masked.
- **Deploys:** every push to `main` builds and deploys automatically (`autoDeployTrigger:
  commit`). A failed build leaves the previous version running. **Manual Deploy** on the service
  page redeploys without a push.
- **Webhook problems:** **Settings → Sarvam & Vobiz → Webhooks** lists recent deliveries with
  their result.
  - **401** means the signing secret doesn't match.
  - **503** means the secret isn't set on the server; Sarvam is asked to retry.
  - A duplicate delivery is answered *duplicate* and changes nothing.
- **Rollback:** Render → the service → **Events**, pick an earlier successful deploy and roll
  back to it. Rolling back doesn't touch the database, and database records are
  backward-compatible.
- **Emergency stop:** set `OUTBOUND_CALLING_ENABLED=false` and let the service redeploy. Then
  **pause** running campaigns in the app or in the Sarvam dashboard: the switch blocks new
  launches, resumes and test calls, but campaigns already queued in Sarvam keep running until
  paused.
