# One bench, two guests

Patch Club Lagos is a fictional workshop with one kit. This local rehearsal uses a Hasp-operated payer on Fiber testnet. HUSD has no cash value. No invitation is sent.

With the local demo API and web server running, run `node infra/scripts/workshop.mjs`. The script prints the start time, invitation and host room. Supply that same ISO timestamp as the argument to reuse this event. A new timestamp creates another session. The script publishes the flyer and one available seat, without making a payment or resetting any data.

1. Open the room link with an existing authorised owner session. Fresh sign-in requires configured email delivery and membership. The hosted organiser account is separate from this local rehearsal. The public workshop needs a paired phone to book. Keep the invitation open in two separate guest browser profiles.
2. Ada reserves the bench and confirms with the demo payer. Check that the room shows one held deposit. Refresh the second invitation if needed. Tobi joins the waitlist with no payment.
3. Ada cancels more than one hour before the start. Show the cancellation receipt. Return to Tobi’s ticket for the offer. Confirm the seat with 2 HUSD.
4. In the host room use the scanner on Tobi’s ticket, or open the venue screen and scan its code from Tobi’s ticket. With one machine, copy the demo venue code and use manual entry. Wait for the release receipt.
5. Show one arrival from the waitlist in the host report. Explain that the payer kept the funds after the hold was cancelled. A missed check-in follows a separate settlement path. Never describe this rehearsal as customer adoption.

If interrupted, reopen the saved guest tickets and resolve any remaining holds before starting a new rehearsal. Never repeat a payment while its status is uncertain.

## Why Fiber matters

The host needs a credible commitment before giving away the only kit. A hold invoice reserves the guest’s test funds without collecting them up front. On arrival, Hasp cancels that invoice. The host does not need to issue a second payment or ask the guest for a refund address. A no-show can instead lead to settlement after the event’s grace period.

```mermaid
flowchart LR
  Guest[Guest ticket] --> API[Hasp API]
  Staff[Staff scanner] --> API
  API --> Engine[Commitment engine]
  Engine --> DB[(PostgreSQL)]
  API --> Client[Instrumented Fiber client]
  Client --> Host[Organiser node]
  Payer[Test payer] --> Hub[Hub] --> Host
  Host -->|Invoice status| Client
```

The [commitment service](../apps/api/src/commitment-service.ts) coordinates the engine, persistence and Fiber actions. The scanner can queue a scan offline. Only a confirmed check-in counts as attendance. A scan alone cannot prove physical presence. Hasp operates the demo payer and controls settlement credentials. Independent payment, broad email delivery and workshop retention remain open. Resend delivered a code to the account owner only.

[Official criteria](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371) · [Technical evidence](QA.md) · [Trust assumptions](TRUST_AND_TERMS.md) · [Pilot worksheet](PILOT_KIT.md)
