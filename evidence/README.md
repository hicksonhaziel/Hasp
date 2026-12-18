# Evidence register

The records below come from separate runs. Match the environment and payer before comparing them. Timestamps are UTC. All token movements used testnet.

## Android check-in · December 18

In the [final demo](https://youtu.be/6YDOnkwzcDA), a guest [approves a 2 SUSD hold](https://youtu.be/6YDOnkwzcDA?t=49) in Hasp’s passkey wallet on CKB testnet. The guest [scans the rotating venue QR](https://youtu.be/6YDOnkwzcDA?t=70) on Android. The [receipt and host view](https://youtu.be/6YDOnkwzcDA?t=83) show one arrival, a released deposit and 0 SUSD collected. The cancelled invoice leaves the attendance record intact.

This is an edited recording of a team-run test. The [waitlist animation](https://youtu.be/6YDOnkwzcDA?t=108) uses the [December 15 HUSD results](seat-recovery-dec15.json). The transaction and payment hash below identify a different HUSD payment.

## Follow one hosted deposit

On December 16, a QA guest reserved a seat on [Hasp](https://www.hasp.lol). Chrome created a passkey-protected wallet on a new browser node. The guest approved **2 HUSD**. The organiser node saw `Received`. Entering the rotating venue code returned HTTP 200. The invoice changed to `Cancelled`, the ticket became `RELEASED` and the event had zero payouts.

| Reference | What it tells you |
|---|---|
| [Wallet funding on CKB](https://pudge.explorer.nervos.org/transaction/0x65cfe1511df44e54988abf6684996c1955a1cc8b5068f6270fae9113a9844236) | The browser received test assets. The output matches the HUSD type script. |
| Fiber payment hash <br> `0xd0b70dd5658963287103d7878332a28c879b689db4d4847caf32ded1493c4d05` | Identifies the off-chain invoice. The payment hash and grant were matched through the rehearsal ticket, guest and invoice records. |
| [Hosted record](hosted-checkin-dec16.json) · [Receipt screenshot](../docs/images/guest.png) | Records the app outcome, invoice status and audit sequence. These are operator observations. A chain explorer cannot independently attest that someone attended. |

The run used pre-issued sessions for two dedicated QA accounts, a virtual authenticator and a 390 × 844 browser viewport. The guest entered the venue code through the ticket form. No physical camera or third-party wallet was involved. The event was closed and the sessions revoked afterward.

## Check the chain yourself

From the repository root with Node 22, run either command. Neither needs a wallet or API credentials.

```sh
node evidence/verify.mjs
node evidence/verify.mjs --chain
```

The first checks consistency of stored outcomes. The second also calls CKB testnet `get_transaction` and checks committed status, block number and output token type against the [hub configuration](../infra/configs/hub.yml). If the explorer rate-limits a request, use this command. [Block references](ckb-testnet.json) were checked on December 17.

| Separate CKB records | Purpose |
|---|---|
| [Funding](https://pudge.explorer.nervos.org/transaction/0x989c94c9c68bbba1a31219766f325f80c9a17c3d9856f3aa46a190015317c71a) and [channel opening](https://pudge.explorer.nervos.org/transaction/0x247af38cb727effa113c6dc61fd01d2fcb87ba0afdebe834899a7500fb2a3bcc) | Earlier [browser early-cancellation run](browser-wallet-dec16.json). The recorded browser balance after release was 10 HUSD. |
| [SUSD receipt A](https://pudge.explorer.nervos.org/transaction/0x6b4f788003cab6945d7b04dc1a8ae7c0382f1a02c983abb0fdd209d188c31b42) and [receipt B](https://pudge.explorer.nervos.org/transaction/0x21eb1776073f99e015784e76ea44572471609663f01de9a8043e6e59e7a6828b) | On-chain test token funding. See [the RPC summary](deposit-assets-dec16.json) for the separate off-chain test. |

## Other checks and their limits

| Claim | Record | Scope |
|---|---|---|
| The replacement guest arrived | [One-seat handoff](seat-recovery-dec15.json) | In an isolated HUSD run, promotion and confirmation both left recovered attendance at zero. Only check-in moved it to one. Reconciliation found zero unresolved records. |
| Both terminal paths work | [State transitions](raw/e2e-walking-skeleton.json) · [Batch and replay checks](raw/e2e-phase2.json) | Local real-node rehearsal, including no-show settlement. The public gateway restricts settlement and payout operations. |
| CKB and SUSD routed through the hub | [Asset results](deposit-assets-dec16.json) | Hasp-operated attendee, one unit per hold. Both reached Received and Cancelled. RUSD only reached invoice creation and cancellation. |
| The problem exists in at least one community | [Kisumu workshop report](https://talk.nervos.org/t/ckb-builders-workshop-in-kisumu-37-people-showed-up-ready-to-learn-and-build/11012) | The host reported 70 registrations and 37 attendees. No evidence that Hasp would have changed that outcome. |

[Early engineering measurements](SPIKES.md) are dated experiments. Individual RPC times are neither end-to-end wallet timings nor service guarantees. Browser telemetry is self-reported. Keep raw logs, personal data, venue tokens, wallet files and preimages private.
