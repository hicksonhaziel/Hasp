# Follow a seat from reservation to check-in

[Watch **Hasp · Free When You Show Up** on YouTube](https://youtu.be/6YDOnkwzcDA) · [Open the guest guide](https://www.hasp.lol/trust) · [Browse the public source](https://github.com/hicksonhaziel/Hasp)

## What happens in the video

The organiser runs a two-seat workshop on the left. The guest uses Hasp on an Android phone on the right.

1. [Read the invitation at 0:34](https://youtu.be/6YDOnkwzcDA?t=34). The guest can see the deposit, cancellation cutoff and consequences of missing check-in before reserving.
2. [Approve the hold at 0:49](https://youtu.be/6YDOnkwzcDA?t=49). A passkey unlocks the guest’s browser wallet. The guest approves 2 SUSD on CKB testnet. Hasp issues the pass after the receiving Fiber node reports `Received`. The seat is reserved and the guest has yet to arrive.
3. [Scan the venue QR at 1:10](https://youtu.be/6YDOnkwzcDA?t=70). The organiser displays a rotating code. The guest scans it from the ticket. Hasp verifies check-in and requests cancellation of the hold.
4. [Read the receipt at 1:30](https://youtu.be/6YDOnkwzcDA?t=90). The invoice says `Cancelled`, the deposit says `Released` and the host sees one arrival with 0 SUSD collected. No second payment is needed. The wallet may take longer to reflect the available balance.

The recording shows a real testnet payment. It shortens sign-in and channel setup, obscures private details and illustrates the route with a diagram. The [waitlist animation at 1:48](https://youtu.be/6YDOnkwzcDA?t=108) summarises a [separate HUSD test](../evidence/seat-recovery-dec15.json). The recovered seat count stayed at zero when the replacement confirmed and rose to one at check-in.

## Try it without a wallet

The filmed workshop has ended. Open the [public guide](https://www.hasp.lol/trust) and choose **I check in**, **I cancel** and **I miss it**. These examples and the homepage animation explain the outcomes without booking a seat or moving funds. For a working registration and door check, follow the [free local rehearsal](../README.md#6-run-a-free-check-in).

## Repeat the payment on testnet

Use separate host and guest accounts in different browser profiles. A real hold requires a supported passkey, test funds and a funded SUSD route. Check [service status](https://www.hasp.lol/api/status) and confirm funding and liquidity with the operator. A healthy API alone cannot establish that a payment will route.

1. **Host.** [Create a workshop](https://www.hasp.lol/organiser/new) using test details because the invitation will be public. Choose two seats, **When guests RSVP** and **2 SUSD**. Set a short event with time for setup and check-in. Review the [timing limits](TRUST_AND_TERMS.md#timing-for-new-testnet-invoices), publish and choose **Copy invite**. If funding is unavailable, choose **No deposit** before publishing to test attendance alone.
2. **Guest.** Open the invitation on the phone, review the terms, enter a ticket name and verify the account with Google or an email code. Choose **Use Hasp wallet** in a regular browser. Follow the [passkey and funding instructions](BROWSER_WALLET.md). Approve the deposit once and wait for the locked ticket.
3. **Host and guest.** Open **Venue screen** in the host room. On the guest ticket choose **Scan the venue code**. If the camera is unavailable, choose **Enter venue code instead** and enter the current code before it rotates. On one laptop, use **Copy venue code** in the host profile.
4. **Check both views.** Open **View receipt** on the guest ticket and compare it with the host’s arrival count and amount collected. If a payment is pending, keep the wallet connected and check [My Tickets](https://www.hasp.lol/me) in the original profile. Avoid a second payment while the first is unresolved.

## Compare the evidence

The [December 16 Chrome receipt](images/guest.png) and [hosted record](../evidence/hosted-checkin-dec16.json) document a different 2 HUSD invoice, a virtual passkey and a manually entered code. The [no-show settlement](../evidence/raw/e2e-walking-skeleton.json) ran on isolated testnet nodes. The public walkthrough only explains the no-show policy. It cannot settle a hold or trigger a payout. Independent wallet tests, a funded RUSD route and an outside organiser pilot remain open.
