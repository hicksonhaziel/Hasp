# Hasp Pilot Kit & Experiment Protocol (`P2-19`)

## 1. Study Design (Honest Baseline)
Because peer-reviewed trials (Cochrane 7 RCTs: `67.8% -> 78.6%`) demonstrate that reminders alone raise attendance, Hasp evaluates refundable commitments using an optional 50/50 split (`experiment_enabled` on `/organiser/new`):
- **Control arm (`reminder_only`):** Receives identical RSVP confirmation, `.ics` calendar invite, `T-24h`, and `T-3h` reminders, with `0 CKB` lock required.
- **Treatment arm (`deposit`):** Receives identical reminders plus a `2 CKB` (testnet) confirm-to-lock prompt 24–36h prior to start, refunded immediately upon check-in.

## 2. Pre-Registered Hypotheses
- **H1:** Deposit arm lowers no-show rate by at least `40%` relative to reminder-only control.
- **H2:** At least `95%` of check-in releases via `cancel_invoice` complete in under `3s` with `0 fee`.
- **H3:** At least `60%` of invited attendees confirm their deposit lock before the event starts.
- **H4:** Returning-wallet lock completes in `< 10s`; cold-start onboarding documented honestly (`S10`: ~70–90s channel confirmation).
- **H5:** Zero funds-at-risk incidents and `100%` reconciliation match (`POST /api/admin/reconcile`).

## 3. Invitation Copy Template
> **Reserve your spot for [Event Title]**
>
> Free RSVPs often see half the room stay empty—so seats run out while food goes unused. We're piloting **Hasp** on Nervos Fiber Testnet:
> 1. Reserve free with your name & email (no wallet needed yet).
> 2. Before the session, lock a refundable **2 CKB testnet** deposit inside your own channel (1-click Sandbox or built-in WASM wallet available).
> 3. Scan the 30-second door QR when you join and watch your deposit return immediately with **zero fee**.
>
> *Participant Consent:* All tokens are Pudge Testnet tokens with no real monetary value (Note: public RUSD faucet liquidity is paused upstream by the Fiber team, so pilots currently run in CKB while retaining RUSD UDT protocol compatibility). Anonymous show-up metrics and release timings will be reported honestly in `/organiser/[slug]/report` and the public Hasp Field Report.
