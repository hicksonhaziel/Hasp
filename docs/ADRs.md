# Architecture decisions

These decisions reflect the December 17 build. The [initial experiments](../evidence/SPIKES.md) explain how the team chose the protocol settings.

## 1. Run an organiser node and a hub

Hasp pins fnn and the browser SDK to 0.11.0-rc2. The browser opens a channel to the hub. A second channel connects the hub to the organiser node. A third hosted node pays only in private rehearsals. This gives guests their own payer identity while keeping the receiving side available after the host closes the dashboard. The operator is responsible for liquidity, availability and fair resolution.

## 2. Delay the deposit when the event is far away

A registration can exist before any invoice. A confirmation window bounds the time a guest ties up liquidity. A host can choose immediate confirmation for an eligible event. Issuing a long-lived invoice alone does not establish that every hop will accept the expiry. Keep the validation tests and [expiry logic](../packages/engine/src/expiry.ts) aligned.

## 3. Keep payment separate from login

A guest may choose a browser wallet after RSVP or use a compatible external Fiber wallet. A new browser wallet uses a passkey. Previously created passphrase wallets keep their upgrade path. JoyID proves account control through a message signature. It does not pay the event invoice. The shared payer remains isolated from public accounts.

## 4. Cancel an attended guest's hold

The receiving service withholds the preimage at invoice creation. A confirmed arrival or eligible cancellation leads to invoice cancellation. Settling first and then paying the guest back would require a second route and another failure path. The alternate refund flow remains disabled. No-show settlement is a separate action with policy and time checks.

## 5. Keep three kinds of evidence

Payment and channel observations come from Fiber. The application audit records who requested a transition. CKB transactions show channel funding or asset movement. The three answer different questions. Never infer attendance from a transaction hash or final settlement from a browser message.

## 6. Use one hosted test installation

Vercel serves the browser app. Railway runs the gateway, APIs and nodes. Supabase holds PostgreSQL records. A single volume simplified migration and keeps one writer for each node identity. It also ties availability to one service and trial budget. [Recovery precautions](DEPLOYMENT.md) take priority over fast rollback.
