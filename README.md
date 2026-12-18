# Hasp

**Seat deposits for free workshops on Nervos Fiber Network**

A workshop can have a full guest list and still have unused kits. With Hasp, guests reserve a seat with a deposit that the organiser never collects if they check in. An early cancellation gives someone on the waitlist a chance to attend.

**[Watch the demo on YouTube · Free When You Show Up](https://youtu.be/6YDOnkwzcDA)** · [Try the walkthrough](https://www.hasp.lol/trust) · [Open Hasp](https://www.hasp.lol/) · [Run locally](#local-setup)

## Review the demo

Follow the organiser on the left and the guest’s Android phone on the right. Both are using Hasp on CKB testnet.

| Jump to | What to watch for |
| --- | --- |
| [0:34 · Invitation](https://youtu.be/6YDOnkwzcDA?t=34) | The guest reviews the cancellation cutoff and no-show rules before reserving a seat. |
| [0:49 · Fiber hold](https://youtu.be/6YDOnkwzcDA?t=49) | The guest unlocks the browser wallet with a passkey and approves **2 SUSD**. Hasp waits for the receiving node to confirm the hold before issuing the pass. |
| [1:10 · Check-in](https://youtu.be/6YDOnkwzcDA?t=70) | The guest scans the rotating venue QR. The phone shows the release and the host sees one arrival. |
| [1:30 · Receipt](https://youtu.be/6YDOnkwzcDA?t=90) | **Cancelled** refers to the Fiber invoice. The check-in stands, the host collected **0 SUSD** and no refund payment was needed. |
| [1:48 · Waitlist](https://youtu.be/6YDOnkwzcDA?t=108) | An animation shows a [separate HUSD rehearsal](evidence/seat-recovery-dec15.json). A recovered seat counts only when the replacement checks in. |

The payment and scan were real. The edit shortens sign-in and channel setup. The route diagram illustrates how the payment travels. The filmed event has ended. The [interactive guide](https://www.hasp.lol/trust) lets you explore all three outcomes without an account or funds.

[Repeat the demo](docs/JUDGE_WALKTHROUGH.md) · [Payment evidence](#what-we-verified) · [Architecture](#architecture) · [Roadmap](docs/ROADMAP.md)

![Hasp event discovery during the pocket synth rehearsal](docs/images/home.png)

## Who it helps

Hasp is for organisers of recurring workshops with limited equipment, coaches or seats. A [reported workshop turnout gap and a deposit precedent](docs/MARKET_AND_GTM.md) motivated the project. Neither establishes that Hasp improves attendance.

The host can distinguish **a waitlist offer**, **a confirmed replacement** and **an arrival**. In the [one-seat rehearsal](evidence/seat-recovery-dec15.json), recovery counted only when the replacement checked in. An independent pilot is still open.

## How a workshop runs

### Organiser workflow

- **Publish an event.** Add a flyer, time, location and seat limit. Leave the limit blank for open registration.
- **Choose a commitment policy.** Offer free registration, request a deposit at RSVP or open confirmation closer to the event.
- **Run the door.** Give staff a scoped check-in link. Monitor arrivals and outstanding deposits from the live room.
- **Review attendance.** Compare cancellations, waitlist offers and replacement check-ins. Export the roster or review the event report.

![Organiser event editor with flyer upload, optional capacity and live ticket preview](docs/images/host.png)

### Guest workflow

1. **Reserve.** Choose an active invitation from [Explore events](https://www.hasp.lol/#events), review the terms and enter a ticket name. Verify your account with Google or an email code. A waitlisted guest pays nothing until offered a seat.
2. **Confirm.** For a deposit, use the optional passkey-protected Hasp wallet or take the invoice QR or link to a compatible Fiber wallet. The browser wallet keeps its signing keys on the guest's device. First use needs a supported passkey plus a funded route. Eligible test events can provide test funds. Free events skip this step.
3. **Check in.** Show your ticket, scan the venue QR or enter the rotating code. Find your receipt in [My Tickets](https://www.hasp.lol/me).

| The invitation | The receipt |
| --- | --- |
| ![Workshop invitation showing the deposit, rules and name field](docs/images/invite.png) | ![Hosted rehearsal receipt showing 2 HUSD released and nothing collected](docs/images/guest.png) |
| A guest sees the terms before signing in. | This receipt comes from the December 16 Chrome test with 2 HUSD. The Android video uses 2 SUSD. |

[Guest guide](https://www.hasp.lol/trust) · [Phone checklist](docs/PHONE_TEST.md) · [Hosted walkthrough](docs/JUDGE_WALKTHROUGH.md)

## Local setup

These steps start the web app, API and an empty database. You can inspect the interface and run the test suite before configuring sign-in or moving test funds.

### 1. Get the code and tools

Use **Node.js 22**, **pnpm 9.15.0** and Docker with the Compose plugin. Docker supplies PostgreSQL 16. The commands below assume a shell on Linux or macOS.

```sh
git clone https://github.com/hicksonhaziel/Hasp.git
cd Hasp
node --version
pnpm --version
docker compose version
```

If pnpm is missing, run `npm install --global pnpm@9.15.0`. Run the remaining commands from the repository root.

### 2. Install dependencies and create local settings

```sh
pnpm install --frozen-lockfile
node scripts/init-local.mjs
```

The [initializer](scripts/init-local.mjs) reads [`.env.example`](.env.example) and creates a private `.env`. It generates the database password and separate keys for sessions, check-in, payment preimages and Fiber nodes. It preserves an existing file.

> [!IMPORTANT]
> Check `DATABASE_URL` before starting the API. Migrations run automatically. Use an isolated development database and keep the same keys across restarts. Never commit `.env`.

### 3. Start PostgreSQL and build the workspace

```sh
docker compose --env-file .env -f infra/docker-compose.yml up -d --wait postgres
pnpm build
```

Compose uses fixed container names and a fixed subnet. On a machine with a previous installation, check stopped containers too. Use [isolated PostgreSQL](docs/LOCAL_SETUP.md#isolated-postgresql) if names overlap. PostgreSQL listens on `127.0.0.1:5433`. The build compiles the shared packages, API and Next.js app. You only need to rebuild after code or build-time configuration changes.

### 4. Run the two services

**Terminal A · API**

```sh
pnpm --filter @hasp/api start
```

**Terminal B · Web**

```sh
pnpm --filter @hasp/web start
```

Open **[localhost:3000](http://localhost:3000)**. Use `localhost` consistently for both services so the browser sends the session cookie correctly.

### 5. Verify the installation

```sh
curl http://localhost:4000/api/events
curl http://localhost:4000/api/status
```

| Response | Meaning |
| --- | --- |
| `{"events":[]}` | The API can read the fresh database. Your first published event will appear here. |
| `{"status":"degraded"}` | Expected when the Fiber nodes are offline. Check the event endpoint separately. |
| `{"status":"operational"}` | The service can reach its required nodes. Each currency still needs a funded route. |

### 6. Run a free check-in

Choose one sign-in method in the root `.env`, then restart the API.

| Method | Settings |
| --- | --- |
| Google | Set `GOOGLE_CLIENT_ID` and authorise `http://localhost:3000` as a JavaScript origin. |
| Email codes | Set `SMTP_URL` and `SMTP_FROM` for a working SMTP account and approved sender. |

1. In the host profile, open [Create an event](http://localhost:3000/organiser/new). Choose a future time, one seat and **No deposit**. Review, publish and copy the invitation.
2. In a second browser profile, open the invitation, enter a name and verify a different account. Choose **Get my ticket**. There should be no wallet prompt.
3. In the host room, open **Venue screen** and choose **Copy venue code**. On the guest ticket, choose **Enter venue code instead**, paste the current code and check in before it rotates.
4. Expect a receipt showing no payment and one arrival in the host room. For a deposit rehearsal, follow [the funded testnet steps](docs/QA.md#repeat-on-dedicated-funded-testnet-nodes).

Without a sign-in provider, open [the local walkthrough](http://localhost:3000/trust) to inspect the policy and run the [workspace checks](#verification-and-development).

For hot reload while editing the frontend, stop Terminal B and run `pnpm --filter @hasp/web dev`.

To shut down, stop both terminals with Ctrl+C and run `docker compose --env-file .env -f infra/docker-compose.yml stop postgres`.

[Provider setup](docs/SIGN_IN.md) · [Local configuration](docs/LOCAL_SETUP.md) · [Hosted deployment](docs/DEPLOYMENT.md)

## Fiber testnet setup

The hosted app already has a hub and receiving node. A fresh checkout has no funded channels. Follow these steps only if you want to operate your own payment environment.

**Start fresh nodes** with the password generated in step 2. Never boot a stale copy of an active channel database.

```sh
docker compose --env-file .env -f infra/docker-compose.yml up -d fnn-hub fnn-organiser fnn-attendee
docker compose --env-file .env -f infra/docker-compose.yml ps
```

| Node | Local RPC port | Responsibility |
| --- | --- | --- |
| Hub | `8227` | Routes conditional payments between channels |
| Organiser | `8327` | Creates, cancels and settles hold invoices |
| Rehearsal payer | `8427` | Pays real testnet invoices in isolated test scenarios |

**Fund the route.** Compose starts empty nodes. Before paying, check all three conditions.

- Each node has enough test CKB for channel capacity and fees.
- Both hops use the same [asset type script](packages/engine/src/udt.ts) for token payments.
- Each channel is `ChannelReady` with liquidity in the payment direction.

**Connect a payer.** For a self-hosted browser wallet, configure a secure WebSocket gateway and pin your own hub identity. The repository ships with the hosted hub identity. See [node setup](docs/LOCAL_SETUP.md#add-real-testnet-payments) and [wallet configuration](docs/BROWSER_WALLET.md) before attempting a payment.

### Using a laptop without a phone

For a new Hasp wallet, select **Use Hasp wallet** on a deposit ticket. After the route check, choose **Create with passkey**. If Chrome prompts for a phone, go back and look for **Google Password Manager** or **This device**. On Linux, use a regular signed-in Chrome profile with saving passkeys enabled. A compatible provider must support the WebAuthn PRF extension to protect the wallet keys.

A passkey alone cannot restore channel state. Keep the original browser profile, site data and passkey. If setup is unavailable, a compatible funded Fiber wallet can use the invoice. See [wallet requirements](docs/BROWSER_WALLET.md) and [Chrome passkey settings](https://support.google.com/chrome/answer/13168025).

## Why Fiber fits a seat deposit

A [Fiber hold invoice](https://www.fiber.world/docs/concept/payments/hold-invoice) reserves the deposit until attendance is resolved. When the guest checks in, the host collects nothing.

| What happens | What Hasp does | What the guest sees |
| --- | --- | --- |
| The guest approves the invoice | Waits for the receiving node to report `Received` | A locked deposit and an admission pass |
| The guest arrives or cancels in time | Calls `cancel_invoice` and checks the result | A release receipt. No second payment is needed. |
| The guest misses the grace period | Marks a no-show. An eligible settlement uses `settle_invoice` with the preimage. | A forfeit only after settlement is confirmed |

For new events, allow seven days at most from first lock through event end, grace and ten additional minutes for resolution. [Timing details](docs/TRUST_AND_TERMS.md#timing-for-new-testnet-invoices). Your wallet balance may take time to recover after expiry.

**Hasp runs the resolution service.** The browser wallet keeps its signing keys on the guest’s device. Hasp controls the receiving node and can resolve a hold. The attendance decision comes from Hasp and the host. CKB cannot establish who walked through the door.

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

The gateway forwards browser WebSockets to the hub's peer port. JSON-RPC stays private.

The [engine](packages/engine/src/state-machine.ts) defines legal transitions. The [commitment service](apps/api/src/commitment-service.ts) coordinates the database and nodes.

[Architecture and failure handling](docs/ARCHITECTURE.md) · [Wallet keys and funding](docs/BROWSER_WALLET.md) · [Security review](docs/SECURITY.md)

## What we verified

| Test | Result | Evidence |
| --- | --- | --- |
| Android guest · December 18 | The guest scanned the venue QR and released a 2 SUSD hold. The host recorded one check-in and collected 0 SUSD. | [Scan](https://youtu.be/6YDOnkwzcDA?t=70) · [Receipt](https://youtu.be/6YDOnkwzcDA?t=90) |
| Chrome guest · December 16 | A new browser node placed a 2 HUSD hold through the hub. Venue-code check-in cancelled it before collection. Zero payouts. | [Hosted run](evidence/hosted-checkin-dec16.json) · [CKB funding transaction](https://pudge.explorer.nervos.org/transaction/0x65cfe1511df44e54988abf6684996c1955a1cc8b5068f6270fae9113a9844236) |
| One-seat handoff | One replacement arrived. Both deposits were released. | [Before, confirmed and after](evidence/seat-recovery-dec15.json) |
| No-show | A local real-node run reached `FORFEITED`. Public settlement controls are restricted. | [Both outcomes](evidence/raw/e2e-walking-skeleton.json) |
| Other assets | Native CKB and SUSD reached `Received` and `Cancelled` in node tests. RUSD invoice creation and cancellation only. | [RPC summary](evidence/deposit-assets-dec16.json) |

**Test conditions.** The December 16 test used QA accounts, a virtual passkey and manual code entry. Its [payment hash and funding transaction](evidence/README.md#follow-one-hosted-deposit) belong to that HUSD run. The Android demo uses a separate testnet invoice. The homepage animation illustrates booking.

**Still open.** Testing on additional phones, an independent Fiber wallet, a funded RUSD route and an outside organiser pilot.

## Verification and development

Run the same checks used by [GitHub Actions](.github/workflows/ci.yml) from the repository root. Build before type checking or testing so the workspace packages' compiled exports exist.

```sh
pnpm audit --prod --audit-level high
pnpm build
pnpm typecheck
pnpm test
node evidence/verify.mjs
```

The evidence verifier checks stored results without creating a payment. Run payment scenarios only in a dedicated testnet environment with an isolated database and disposable node identities. See [QA history](docs/QA.md) for prerequisites.

Two optional checks use public network services. Neither initiates a payment.

```sh
# Verify five CKB transactions and their output token scripts
node evidence/verify.mjs --chain

# Check the hosted gateway, session handling and restricted routes
node tests/e2e/hosted-boundary.mjs
```

## Repository map

| Directory | Start here for |
| --- | --- |
| [apps/web](apps/web) | Next.js pages, event editor, QR scanner and browser wallet |
| [apps/api](apps/api) | Fastify routes, identity, scheduler and invoice resolution |
| [packages/engine](packages/engine) | Commitment states, deadlines and reconciliation |
| [packages/fiber-client](packages/fiber-client) | Typed RPC calls, timeouts and redacted evidence |
| [packages/db](packages/db) | PostgreSQL migrations and connections |
| [infra](infra) | Fiber configuration, Compose and Railway deployment |
| [tests/e2e](tests/e2e) | End-to-end scenarios, including tests that move testnet assets |
| [evidence](evidence/README.md) | Recorded results, transaction hashes and their limitations |

## Troubleshooting

| Symptom | Check first |
| --- | --- |
| Database connection refused | Run `docker compose --env-file .env -f infra/docker-compose.yml ps postgres`. Check that port 5433 is free. |
| Password authentication failed | An existing PostgreSQL volume retains its original password. Match the credentials in `.env` to that volume. |
| Login does not persist | Use the same browser hostname. Check `PUBLIC_WEB_URL` and the web build's `NEXT_PUBLIC_API_URL`. |
| Invoice exists but payment cannot route | Compare the network, token script and available liquidity on each hop. Check the ticket before retrying. |

## Pilot and distribution plan

Start with CKB meetups and campus developer communities. Ask hosts about their last waitlist, then offer a voluntary rehearsal. Compare reminder-only registration with a deposit event. Track how many guests finish wallet setup, how many seats get filled and how much support the host provides.

The next milestone is a host choosing to run a second workshop. Test willingness to pay for coordination and reporting independently of no-show collections.

## Team and review access

Hickson Haziel built the application and Fiber integration. Jesse (Billionaire Dev) led organiser outreach. Both spoke with workshop organisers.

The [source code](https://github.com/hicksonhaziel/Hasp), [evidence register](evidence/README.md) and [documentation](docs/README.md) are public. You can [try a free local check-in](#6-run-a-free-check-in) without a funded Fiber channel.

[Judging guide](docs/JUDGING_REVIEW.md) · [Market and acquisition](docs/MARKET_AND_GTM.md) · [Pilot worksheet](docs/PILOT_KIT.md) · [Roadmap](docs/ROADMAP.md) · [Credits](docs/CREDITS.md)
