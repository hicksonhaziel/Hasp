# Hasp — Market Validation, Differentiation & Go-To-Market (`5.2`)

## 1. Problem & Verified Opportunity
Free RSVPs across developer meetups, study cohorts, online workshops, and clinic/consulting bookings routinely experience high attrition because registering costs nothing at signup time. Existing fiat deposit platforms struggle globally due to:
- **Card settlement friction & chargeback exposure:** Refunds trigger gateway fees or irreversible dispute losses on micro-deposits ($2–$15 equivalent).
- **Custodial escrow stigma & overhead:** Pooled smart contracts or centralized ticket wallets force hosts to custody funds, pay L1 gas per RSVP/refund, and manage manual refund batches.
- **Zero cryptographic fail-safe:** If an organiser disappears or software crashes, attendees cannot reclaim escrowed deposits automatically.

## 2. How Hasp Is Different (Channel-Native Commitment Locks)
Hasp solves attendance accountability using **Nervos Fiber Network HTLC Hold Invoices**:
1. **No escrow pool, ever:** Funds stay inside the attendee's own payment channel locked under a payment hash.
2. **Instant zero-fee refunds (`cancel_invoice`):** Checking in (door QR, personal pass QR, staff scanner, online workshop code) or cancelling before cutoff releases 100% of the hold immediately (`~5–15 ms` RPC cancel on local/testnet `fnn`, recorded across Phase 2 & 3 E2E runs).
3. **Protocol-level hard expiry fail-safe:** Unsettled holds expire automatically back to the attendee channel if Hasp goes offline.
4. **Honest baseline measurement (`ORG-16`):** Built-in 50/50 A/B experiment compares `deposit` vs `reminder_only` cohorts side by side rather than exaggerating deposit lift without controls.
5. **Flexible no-show settlement policies (`POL-01..05`):**
   - Organiser compensation (`organiser`)
   - Attendee Kickback sharing across guests who showed up (`kickback`)
   - Community Grant / Donation Pool routing (`donation`)
   - Deterministic percentage splits across all three (`split`)
   - Appointment deposit-as-bill credit (`creditTowardBill`)

## 3. Initial Beachhead & GTM Phases
### Stage 1 — Web3 & Nervos Ecosystem Meetups / Hacker Houses (Month 1–2)
- **Target:** Community organizers already enthusiastic about Fiber / CKB (weekly study groups, regional hackathons, coworking passes).
- **Hook:** Zero gas fees, instant check-in release demo at door, built-in 50/50 A/B uplift field report (`/organiser/[slug]/report`).
- **Channel:** Telegram community bots (`/start <slug>` -> `/rsvp` -> `/lock`) + iframe RSVP embeds (`/embed/[slug]`) on Luma/Notion/GitHub pages.

### Stage 2 — Online Builder Cohorts & Accountable Study Clubs (Month 3–4)
- **Target:** Technical bootcamps, OSS contributor sprints, mock interview clubs.
- **Hook:** Online workshop secret code + heartbeat check-in (`CHK-08`), Loyalty Passport waivers (`REL-02`) reward trusted regulars with $0 deposits after `N` verified shows.

### Stage 3 — Stablecoin-Native Global Meetups & Clinics (RUSD Mainnet / Testnet Readiness)
- **Dependency Note:** `newInvoice` RUSD UDT support (`TESTNET_RUSD_UDT_SCRIPT`) is already implemented and tested against live `fnn v0.11.0-rc2` (`SPIKES.md` Spike S9). Full RUSD E2E user onboarding activates immediately once upstream RUSD faucet / mainnet liquidity becomes available.

## 4. Honest Claims Policy
Per `AGENTS.md` Rule 9, Hasp never cites unverified production uplift statistics or simulated settlement latency:
- Literature reference (Cochrane 7 RCTs `67.8% -> 78.6%`) is cited strictly as *reminder baseline context*.
- Testnet timings (`release_latency_ms`, `settle_invoice`, CKB tip block headers) come directly from `evidence/raw/*.json` and live `fnn` / `testnet.ckbapp.dev` responses.
