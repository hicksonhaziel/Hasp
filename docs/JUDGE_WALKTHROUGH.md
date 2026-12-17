# One bench, two guests

Start with a workshop that has a single kit left. The question for the host is whether someone will use it. Keep the story on the invitation, ticket and live room.

## Start here as a reviewer

- **No account or wallet:** [Open the public deposit walkthrough](https://www.hasp.lol/trust) to try check-in, cancellation and the no-show explanation. It is an interactive guide, not a payment test. A past invitation can close while the guide remains available.
- **Verify a recorded payment:** Read the [hosted 2 HUSD record](../evidence/hosted-checkin-dec16.json) alongside the [receipt screenshot](images/guest.png). It shows a real testnet hold and release; it used a virtual passkey and manual entry of the venue code. Don't infer a physical camera scan or verified outside wallet from it.
- **Verify seat recovery separately:** [The one-seat rehearsal](../evidence/seat-recovery-dec15.json) shows the recovered attendance counter at zero after an offer and even after confirmation. Only the replacement's check-in moves it to one.

If filming the two results as separate segments, label them as separate runs. Keep the actual approval, held ticket and release receipt visible. If a physical scan is unavailable, show the venue-code path and say which method you used. A repeatable checkout is more useful than a tour of currencies.

## Rehearse the hosted payment

1. Use a dedicated host account at [Create an event](https://www.hasp.lol/organiser/new). Use test details because publication is public. Set a capacity of one, choose 2 HUSD and lock at RSVP. Choose a start far enough ahead for the early cancellation cutoff and a short event within the allowed hold window.
2. Open the invitation in a separate guest profile. Show the amount and policy before entering the guest name. Verify the account and reserve. A waitlisted profile should see no payment request.
3. Choose the optional Hasp wallet with a PRF-capable passkey. Google or email verifies the guest's account; the passkey protects the local payment wallet. A compatible external Fiber wallet can use the same invoice, but that path has not been independently verified. Record the initial funding and channel confirmation separately if they take time. Never show keys or authentication codes. A returning guest should unlock the original browser profile.
4. Approve **Lock 2 HUSD** and wait for the locked ticket. In the host room, open the rotating venue code. Scan it from the guest ticket or use **Enter venue code instead**. Wait for the release receipt and compare the host's arrival count. Show the same payment reference where available.
5. Reconcile the result before closing the rehearsal. If a hold is uncertain, leave the browser connected and investigate. Do not pay twice. For advance bookings, the host can choose **Closer to the event**: RSVP opens earlier, and the guest is asked to lock near the start. The seven-day cap is a bound on the hold, not on all event registration.

## Show the waitlist benefit

In a separate run, let the original guest cancel before the cutoff. The next guest receives an offer. Show how a confirmed replacement still leaves the recovered attendance count at zero. Only check-in changes it. The [controlled run](../evidence/seat-recovery-dec15.json) records each stage.

## Keep the demonstration honest

The [hosted run](../evidence/hosted-checkin-dec16.json) exercised a real browser node and venue code entry. The [local no-show test](../evidence/raw/e2e-walking-skeleton.json) exercised settlement. Label them separately. Wallet balance recovery can lag behind a receipt. Network outages are a reason to show a labelled earlier recording. An external wallet signature, a CKB funding transaction and the homepage animation cannot establish an actual lock.

The public service has limited trial resources. Check [status](https://www.hasp.lol/api/status), login, grant availability and current liquidity before recording. Use fresh test details if the sample event has expired.
