# Hasp Trust Model, Privacy & Terms (`DOC-02` / `DOC-05`)

## 1. Plain-Language Trust Model
> **Deposits are not pooled and stay in the attendee's channel as a locked payment. Hasp's resolution service releases or forfeits per the event policy.**

We deliberately never describe Hasp as "trustless escrow." Under Fiber Network hold invoices, whichever service holds the payment preimage can call `settle_invoice` after the check-in grace window ends.

Hasp enforces strict safeguards so neither attendees nor organisers lose funds silently:
- **Per-commitment unique preimage:** Generated with `crypto.randomBytes(32)` and encrypted at rest using AES-256-GCM bound to the invoice's `payment_hash` AAD (`packages/engine/src/crypto.ts`). Preimages never appear in logs or `evidence/`.
- **Strict state-machine guards (`packages/engine`):** `settle_invoice` is blocked before `grace_ends_at` and inside the pre-expiry safety margin (`5 min` before `final_expiry_at`).
- **Auto-expiry failsafe:** Unsettled holds revert cleanly to the payer channel upon expiration.
- **Audit trail:** Every state change, manual override, and reason is appended to `audit_log` and visible on the attendee ticket page.

## 2. Check-In Limitations
QR codes can be photographed or forwarded. Hasp reduces sharing abuse via 30-second rotating HMAC venue QR codes (`CHK-01`), single-use signed ticket QRs backed by `used_checkin_nonces` (`CHK-02`), and staff manual overrides (`CHK-03`), while never claiming cryptographic proof of physical presence.

## 3. Privacy & Testnet Disclaimer
- Current deployments run solely on **CKB Pudge Testnet** (`Fibt`). No mainnet value is handled.
- Minimal PII is collected (name + email or Telegram handle for event confirmation, calendar invites, and reminders).
- Attendee reliability tiers (`REL-01..03`) use salted SHA-256 hashes of email/Telegram handles and support full privacy opt-out via `/me` (`PUT /api/attendees/preferences`).
- Online check-ins (`CHK-08`) verify rotating host secret codes + explicit presence signals without intrusive webcam surveillance.
- Check-in records, optional CKB Layer-1 tip attestations, and audit logs remain inspectable for dispute resolution.
