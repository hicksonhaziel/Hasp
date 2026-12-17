# Hasp

**A refundable seat deposit for workshops with a waiting list.**

[Open Hasp](https://www.hasp.lol/) · [Host an event](https://www.hasp.lol/organiser/new) · [How deposits work](https://www.hasp.lol/trust) · [Testnet evidence](evidence/README.md) · [Documentation](docs/README.md)

A workshop has one kit left. Ada reserves it, then realises she can't come. She cancels before the deadline. Hasp releases her deposit and offers the kit to Tobi. The organiser can tell whether Tobi accepted **and whether he actually arrived**.

That last distinction matters. An invitation sent to the waitlist still leaves the organiser guessing how many benches to prepare. Hasp follows the seat through check-in.

![Hasp event discovery with the pocket synth workshop](docs/images/home.png)

## Try the guest journey

1. Open an [event invitation](https://www.hasp.lol/events/build-a-pocket-synth-b921dd). Read the amount, cancellation cutoff and check-in deadline. If the workshop has ended, [find another](https://www.hasp.lol/#events).
2. Enter a name and verify your account with Google or an email code. Where capacity is limited, a guest on the waiting list pays nothing until offered a seat.
3. When confirmation opens, choose **Hasp wallet** or use the invoice QR or link with a compatible Fiber testnet wallet. You can skip wallet setup for events without deposits.
4. Show your ticket to staff, scan the venue QR or enter its rotating code. Look for the release receipt in [My Tickets](https://www.hasp.lol/me).

| The invitation | The receipt |
| --- | --- |
| ![Workshop invitation showing the deposit, rules and name field](docs/images/invite.png) | ![Hosted rehearsal receipt showing 2 HUSD released and nothing collected](docs/images/guest.png) |
| A guest sees the terms before signing in. | A separate hosted rehearsal reached a confirmed release. |

> [!IMPORTANT]
> **CKB testnet only.** HUSD is a test token issued by Hasp and has no redemption value. First use of the browser wallet needs a compatible passkey, test funding and a channel confirmation. Keep the same browser and site data. A release receipt and a wallet balance update can arrive at different times.

## Why Fiber fits a seat deposit

A regular ticket sale collects money immediately. Here the organiser should collect nothing when the guest turns up. A [Fiber hold invoice](https://www.fiber.world/docs/concept/payments/hold-invoice) lets Hasp wait for the outcome before deciding whether to complete the payment.

| What happens | What Hasp does | What the guest sees |
| --- | --- | --- |
| The guest approves the invoice | Waits for the receiving node to report `Received` | A locked deposit and an admission pass |
| The guest arrives or cancels in time | Calls `cancel_invoice` and checks the result | A release receipt. No second payment is needed. |
| The guest misses the grace period | Marks a no-show. An eligible settlement uses `settle_invoice` with the preimage. | A forfeit only after settlement is confirmed |

**Hasp runs the resolution service.** The browser wallet keeps its signing keys on the guest’s device. Hasp controls the receiving node and can resolve a hold. The attendance decision comes from Hasp and the host. CKB cannot establish who walked through the door.

## For organisers

[Sign in](https://www.hasp.lol/organiser/login), upload a flyer, choose a deposit policy and set capacity. Leave capacity blank for an open event. In the live room, staff can check in guests while the host tracks reservations, arrivals, releases and replacements. A scoped door link keeps a volunteer out of financial controls.

![Organiser event editor with flyer upload, optional capacity and live ticket preview](docs/images/host.png)

## Architecture

```mermaid
flowchart TB
  Guest["Guest or organiser"] --> Web["Next.js on Vercel"]
  Web -->|Same-origin API| Gateway["Railway HTTPS gateway"]
  Gateway --> API["Fastify API and scheduler"]
  API --> Engine["Commitment engine"]
  API --> DB[("Supabase PostgreSQL")]
  API --> Mail["Resend"]
  API --> Client["Timed Fiber RPC client"]
  Client --> Org["Organiser node"]
  Client --> Hub["Hasp hub"]
  Client --> Test["Private rehearsal payer"]
  Guest --> Wallet["Passkey browser node or external Fiber wallet"]
  Wallet -->|Payment route| Hub
  Test -->|Rehearsals only| Hub
  Hub -->|Hold invoice payment| Org
  Hub --- Chain["CKB testnet · channel funding"]
  Org --- Chain
```

The gateway forwards browser WebSockets to the hub's peer port. JSON-RPC stays private. The [engine](packages/engine/src/state-machine.ts) defines legal transitions. The [commitment service](apps/api/src/commitment-service.ts) coordinates the database and nodes. Hasp uses **Nervos Fiber Network** for payments and PostgreSQL for application data. There is no Google Firebase dependency.

[Architecture and failure handling](docs/ARCHITECTURE.md) · [Wallet keys and funding](docs/BROWSER_WALLET.md) · [Security review](docs/SECURITY.md)

## What we verified

| Test | Result | Evidence |
| --- | --- | --- |
| Hosted 2 HUSD check-in | A new browser node paid through the hub. The organiser cancelled the hold. Zero payouts. | [Hosted run](evidence/hosted-checkin-dec16.json) · [CKB funding transaction](https://pudge.explorer.nervos.org/transaction/0x65cfe1511df44e54988abf6684996c1955a1cc8b5068f6270fae9113a9844236) |
| One-seat handoff | One replacement arrived. Both deposits were released. | [Before, confirmed and after](evidence/seat-recovery-dec15.json) |
| No-show | A local real-node run reached `FORFEITED`. Public settlement controls are restricted. | [Both outcomes](evidence/raw/e2e-walking-skeleton.json) |
| Other assets | Native CKB and SUSD reached `Received` and `Cancelled` in node tests. RUSD invoice creation and cancellation only. | [RPC summary](evidence/deposit-assets-dec16.json) |

The hosted run used QA accounts, Chrome's virtual passkey and manual entry of a real rotating code. Physical camera testing, third-party wallet compatibility, a funded RUSD route and an independent organiser pilot remain open. The landing animation illustrates the flow. All four screenshots above came from the running app.

## Run it

With **Node 22** and **pnpm 9.15.0**, start with the checks that require no funded wallet or private service credentials.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test
node evidence/verify.mjs
```

To check five public CKB transaction records as well, run `node evidence/verify.mjs --chain`. The [evidence guide](evidence/README.md) explains how these differ from the off-chain invoice history.

<details>
<summary><strong>Start a local API and web app</strong></summary>

Use a fresh checkout and an isolated PostgreSQL database. Copy the example only if you have no local configuration. Set separate secrets, configure a sign-in provider and follow the [local runbook](docs/LOCAL_SETUP.md) before accepting deposits.

```sh
cp -n .env.example .env
docker compose -f infra/docker-compose.yml up -d postgres
pnpm --filter @hasp/api start
```

In another terminal, from the repository root, run `pnpm --filter @hasp/web start`. Open [localhost:3000](http://localhost:3000). The API applies migrations at startup. Payments require live testnet nodes with funded channels. Starting PostgreSQL alone cannot create a payment route.

</details>

## Where this goes next

Start with recurring hands-on workshops. Ask hosts how much notice a replacement needs and count how often an offered seat becomes an actual arrival. A testnet rehearsal establishes the mechanics. It cannot establish whether deposits improve turnout.

[Judging guide](docs/JUDGING_REVIEW.md) · [Market and acquisition](docs/MARKET_AND_GTM.md) · [Pilot worksheet](docs/PILOT_KIT.md) · [Roadmap](docs/ROADMAP.md) · [Credits](docs/CREDITS.md)
