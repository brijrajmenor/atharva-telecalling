# Compliance

> This document explains what the app enforces and what the hotel must confirm itself. It is
> not legal advice. Telecom rules in India change often: confirm your obligations with Vobiz,
> Sarvam and your own counsel before calling guests, and read the current TRAI regulations
> at <https://www.trai.gov.in>.

## Who is responsible for what

| Obligation | The hotel | The app |
| --- | --- | --- |
| DLT registration as a principal entity, and registered headers | Registers with the operator's DLT platform | Records an admin's confirmation (checklist) |
| A calling number allowed for the call category | Confirms with Vobiz (140 series for promotional calls, 160 series for service and transactional calls) | Records the confirmation and the number in Settings |
| Consent from every guest called | Collects it and records how and when | Calls only contacts whose consent is **Granted** |
| NDNC (DND) scrubbing | Checks numbers against the registry before import | Never calls numbers marked **Registered**; can't query the registry itself |
| Honouring opt-outs | — | Adds them to the do-not-call list automatically and excludes them everywhere |
| Calling hours | Chooses its hours | Allows only 09:00–21:00 IST, in the form, the API and Sarvam's schedule |
| AI and recording disclosure | Keeps it in the agent greeting | The default greeting includes both; the checklist asks for confirmation |
| Recording access and retention | Sets retention in Sarvam | Recordings are off by default; managers only when enabled; never stored by the app |
| Personal data | Decides what to import and who joins the team | Role-based access, server-only writes, masked numbers in logs |

## The three gates

Real calls happen only when **all three** are open. The server checks each one on every launch,
resume and test call:

1. **Compliance checklist** (**Settings → Compliance**). An admin confirms each item:
   - registered on the DLT platform;
   - calling-number eligibility verified with Vobiz;
   - consent documented for every contact;
   - NDNC scrubbing process in place;
   - AI and recording disclosure in the greeting;
   - Vobiz and Sarvam usage policies reviewed.

   The record keeps who confirmed and when. Test calls don't need the checklist, so the team can
   hear the agent first, but they still need the other two gates.
2. **Sarvam credentials** are set on the server.
3. **`OUTBOUND_CALLING_ENABLED=true`** is set in the hosting environment. This is a separate,
   deliberate step: someone with Netlify access turns calling on after the checklist is done.

Pausing is always allowed. Resuming is checked against the gates again.

## Who is called: eligibility

Each contact has an eligibility result, worked out on import and every time the contact
changes. It is checked again just before the contact is uploaded to Sarvam. A contact is left out
if **any** of these apply:

| Reason | Rule |
| --- | --- |
| Invalid number | Not a valid Indian mobile or landline number after normalisation to E.164. |
| International number | Not `+91`. The app calls Indian numbers only. |
| No consent | Consent is *Pending* or *Unknown*. Only **Granted** counts. |
| Consent withdrawn | Consent is *Revoked*. |
| NDNC registered | NDNC status is **Registered**. Such numbers are left out **even if consent is recorded**, a deliberately conservative choice. *Not checked* doesn't block a contact on its own: the checklist confirms that your scrubbing process covers it. |
| On the do-not-call list | The number is on the hotel's suppression list. |

The **Contacts** page shows each contact's reasons. Campaign audiences count eligible contacts
only, and the launch dialog shows how many will be called.

## Opt-out

- When the agent's `call_outcome` is **opted_out** (the guest asks not to be called again), the
  webhook adds the number to the **do-not-call list** in the same database write that records
  the call. **wrong_number** is suppressed the same way.
- The number is excluded from every future campaign, and from re-imports: importing it again
  doesn't make it callable.
- **Already queued in a running campaign?** Sarvam has no documented API to withdraw someone
  from a campaign that has started. The app re-checks eligibility before each upload batch, so
  later batches leave the guest out. If the guest was in a batch already sent, the campaign page
  shows a **pending exclusion** with instructions to add an exclusion cohort in the Sarvam
  dashboard and mark it handled.
- Managers can add numbers to the do-not-call list by hand (for example after a complaint).
  Only admins can remove a number, and the action is confirmed first.

## Calling hours

- The legal window the app allows is **09:00–21:00 IST**. Each hotel chooses its hours inside
  it (default 10:00–19:00), and each campaign inside the hotel's hours.
- The hours are enforced in the form, by the API (Zod), and in Sarvam's `allowed_schedule`, so
  Sarvam itself won't dial outside them.

## AI disclosure and recording

- The default greeting in
  [`src/config/agent/hotel-agent-prompt.ts`](../src/config/agent/hotel-agent-prompt.ts) says the
  caller is an AI assistant calling on behalf of the hotel, and that the call may be recorded,
  before any details are collected. Keep both if you edit it; the checklist asks you to confirm
  this.
- Recording playback in the app is **off by default**. An admin turns it on under **Settings →
  General → Recordings**. Only managers and admins can then play recordings, each playback is
  logged, and the audio is streamed from Sarvam, never stored by this app.
- Sarvam's data-retention settings control how long recordings and transcripts are kept.

## Bookings

A call never confirms a booking. Calls can create or update a lead with what the guest said,
and the call page says whether the details were *extracted by the agent* or *estimated from
the transcript*. Only a team member can set **Booking confirmed**, and only by entering the
reservation reference from the hotel's booking system.

## Personal data

- Contacts, calls and leads live in the hotel's Firebase Realtime Database. Only hotel members
  can read them (security rules), and only the server can write them.
- Phone numbers are masked in server logs and in call records created from webhooks.
- Choose a database location appropriate for your obligations, import only the guests you have
  a reason to call, and remove team members who leave (**Settings → Team**). Removing a member
  takes away their access immediately.
