# From a seat request to a released hold

A registration records who wants a seat. A commitment records what must happen to the deposit. An invoice records what the receiving node actually observed. Keeping those records separate lets a waitlisted guest join without paying and lets a slow payment finish without a second reservation.

## Where the boundaries are

| Component | Responsibility | Source |
|---|---|---|
| Next.js on Vercel | Event editor, public flyer, tickets, QR entry, host room and same-origin API requests | [Web app](../apps/web/src/app) |
| Railway gateway | Allowlisted HTTP routes and hub peer WebSocket upgrades. Keeps node RPC on loopback. | [Gateway](../infra/scripts/organiser-gateway.mjs) |
| Fastify and scheduler | Identity, membership, capacity, offers, deadlines, invoice observations and recovery | [API](../apps/api/src/server.ts) · [Service](../apps/api/src/commitment-service.ts) |
| Engine | Legal state changes, expiry bounds, policy and reconciliation | [Engine](../packages/engine/src) |
| Supabase PostgreSQL | Application records, encrypted invoice material, audit history and payouts. Separate roles for live and paired rehearsal schemas. | [Migrations](../packages/db/migrations) |
| Fiber | Independent node databases and signing material. The hosted service keeps these on its Railway volume. | [Startup](../infra/railway/start.mjs) · [Client](../packages/fiber-client/src/client.ts) |

## A single browser payment

~~~mermaid
sequenceDiagram
    participant G as Guest browser
    participant A as Hasp API and engine
    participant H as Hub
    participant O as Organiser node
    G->>A: Reserve a seat with a request ID
    A-->>G: Ticket and lock window
    G->>A: Request invoice for this commitment
    A->>O: new_invoice with SHA-256 payment hash
    O-->>A: Invoice and payment hash
    A-->>G: Invoice, amount and asset
    G->>H: Approve send_payment
    H->>O: Forward conditional payment
    A->>O: get_invoice
    O-->>A: Received
    A-->>G: LOCKED
    alt Check-in or eligible cancellation
        A->>O: cancel_invoice
        O-->>A: Cancelled
        A-->>G: RELEASED
    else Eligible no-show after grace and review
        A->>O: settle_invoice with preimage
        O-->>A: Paid
        A-->>G: FORFEITED
    end
~~~

**Before paying.** A first-time Hasp wallet opens its own channel. The browser connects over WSS to a pinned hub identity, checks available channels and requests a limited test grant if eligible. CKB funds channel capacity. For a token deposit, both hops also need the matching xUDT and spendable liquidity in the correct direction. A compatible external wallet can choose its own route.

**Creating the hold.** The service creates a random 32-byte preimage and sends its SHA-256 hash to the organiser node. It checks the returned hash and stores the preimage in an [AES-GCM envelope](../packages/engine/src/crypto.ts). Multi-part payments are disabled. The browser requests a route hint with the current channel outpoint, fee and expiry delta. [Asset definitions](../packages/engine/src/udt.ts) determine the type script.

**Timing.** The guest's confirmation deadline, event grace period and network expiry are distinct. [Expiry calculation](../packages/engine/src/expiry.ts) targets event end plus grace and a safety margin, then applies the configured bounds. Hasp uses a 160-minute minimum and seven-day maximum for this deployment. [Event validation](../packages/engine/src/validation.ts) rejects unsupported windows. These are application choices based on [testnet experiments](../evidence/SPIKES.md).

**Resolution.** A send request only starts the attempt. The receiver's status drives the engine. The normal release cancels the original invoice. The settle-and-refund fallback is disabled. Settlement of an eligible no-show and distribution to a host are separate operations. The shared gateway limits financial writes.

## Recovery cases

- **A second click or stale tab.** The API scopes publish retries to an account and request ID. Commitment changes use a row lock, an idempotency key and an audit entry. Read the latest invoice before attempting another payment.
- **The browser disconnects.** Open the same site in the same browser and reconnect. The scheduler checks active invoice states. A browser report cannot authorize a release.
- **An offer expires.** The queue can advance to another guest. Recovery is counted only when the replacement checks in. [The handoff trace](../evidence/seat-recovery-dec15.json) separates all three steps.
- **The application and node disagree.** Keep the invoice reference, pause new deposits if needed and reconcile before retrying. SQL and Fiber cannot commit atomically. A database restore alone cannot reconstruct channel state.

The hosted API, hub, organiser and private rehearsal payer share a Railway service. This is one failure domain. See [deployment recovery](DEPLOYMENT.md) before moving nodes.
