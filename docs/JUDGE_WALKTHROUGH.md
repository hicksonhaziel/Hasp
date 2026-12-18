# One bench, two guests

Start with a workshop that has a single kit left. The question for the host is whether someone will use it. Keep the story on the invitation, ticket and live room.

## Start here as a reviewer

- **No account or wallet:** [Open the public deposit walkthrough](https://www.hasp.lol/trust) to try check-in, cancellation and the no-show explanation. It is an interactive guide, not a payment test. A past invitation can close while the guide remains available.
- **Verify a recorded payment:** Read the [hosted 2 HUSD record](../evidence/hosted-checkin-dec16.json) alongside the [receipt screenshot](images/guest.png). It shows a real testnet hold and release; it used a virtual passkey and manual entry of the venue code. Don't infer a physical camera scan or verified outside wallet from it.
- **Verify seat recovery separately:** [The one-seat rehearsal](../evidence/seat-recovery-dec15.json) shows the recovered attendance counter at zero after an offer and even after confirmation. Only the replacement's check-in moves it to one.

If filming the two results as separate segments, label them as separate runs. Keep the actual approval, held ticket and release receipt visible. If a physical scan is unavailable, show the venue-code path and say which method you used. A repeatable checkout is more useful than a tour of currencies.

## Replacement invitation for approval

On December 17 the [synth invitation](https://www.hasp.lol/events/build-a-pocket-synth-b921dd) had ended at 17:30 UTC. The public list had no upcoming events. A fresh guest saw no laptop pairing request. The animation on the home page cannot reserve a seat. Keep the walkthrough as the permanent entry.

Only after Haze approves publication, open [Create an event](https://www.hasp.lol/organiser/new) and create a **new** event with a dedicated QA host. Do not clone a real roster or edit the previous event. Check [status](https://www.hasp.lol/api/status), the available grant budget, issuer balance and HUSD channel liquidity first. The status endpoint alone cannot verify them.

| Editor field | Proposed value |
|---|---|
| Name and host | Hasp judge rehearsal · Testnet only / Hasp QA |
| Type and venue | Workshop / Online rehearsal, no physical venue |
| Description | Practice a 2 HUSD testnet hold. No physical class or cash value. Arrange a check-in time with the host before locking. Cancel before the displayed deadline or check in with the host’s rotating code. A missed check-in may result in collection. |
| Starts and ends | Start 48 hours after creation and finish 30 minutes later. Verify the displayed local timezone. |
| Seats | Use one seat per controlled recording. For an open invitation use only the number of guests the host can support and fund. |
| Policy | When guests RSVP, 2 HUSD, cancel two hours before start, 30 minutes of grace, host receives eligible forfeits. Leave optional experiments and waivers off. |

Select **Review event**, inspect deadlines, then **Publish event** only with approval. Copy the resulting invitation URL. Open it signed out on a phone, check that it shows the name field, amount and terms without a pairing request, and verify the host can provide a code. Remove the live link from judge instructions if the event fills, expires or loses funding. A guest without a host present should use the walkthrough.

The first possible lock through event end, grace and ten minutes for settlement and safety must fit within seven days. For later dates choose **Closer to the event** with a shorter window. Verify the live deployment before promising a particular schedule.

## Record one payment

1. Show the host’s published policy, then the guest’s amount and cancellation cutoff.
2. Reserve, open the passkey wallet and approve once. Label any cut for funding or channel confirmation.
3. Hold on the locked ticket and receiver status `Received`. Hide codes, private ticket links and account details.
4. Enter the rotating venue code or scan it. Show the receipt, `Cancelled` for the same payment and one arrival. Say which input method and funding source you used.

## Rehearse on a funded deployment

Use an isolated funded deployment for rehearsals. Use the public site only for an approved test.

1. Use a dedicated host account at `/organiser/new` on the chosen deployment. Use test details because publication is public. Set a capacity of one, choose 2 HUSD and lock at RSVP. Choose a start far enough ahead for the early cancellation cutoff and a short event within the allowed hold window.
2. Open the invitation in a separate guest profile. Show the amount and policy before entering the guest name. Verify the account and reserve. A waitlisted profile should see no payment request.
3. Choose the optional Hasp wallet with a PRF-capable passkey. Google or email verifies the guest's account. The passkey protects the local payment wallet. A compatible external Fiber wallet can use the same invoice, but that path has not been independently verified. Record the initial funding and channel confirmation separately if they take time. Never show keys or authentication codes. A returning guest should unlock the original browser profile.
4. Approve **Lock 2 HUSD** and wait for the locked ticket. In the host room, open **Venue screen**. On one laptop, choose **Copy venue code** and paste it under **Enter venue code instead** on the guest ticket before it rotates. Keep active codes out of the recording. Wait for the release receipt and compare the host's arrival count. Show the same payment reference where available.
5. Reconcile the result before closing the rehearsal. If a hold is uncertain, leave the browser connected and investigate. Do not pay twice. With **Closer to the event**, guests reserve first and return to lock when the confirmation window opens.

## Show the waitlist benefit

In a separate run, let the original guest cancel before the cutoff. The next guest receives an offer. Show how a confirmed replacement still leaves the recovered attendance count at zero. Only check-in changes it. The [controlled run](../evidence/seat-recovery-dec15.json) records each stage.

## Keep the demonstration honest

The [hosted run](../evidence/hosted-checkin-dec16.json) exercised a real browser node and venue code entry. The [local no-show test](../evidence/raw/e2e-walking-skeleton.json) exercised settlement. Label them separately. Wallet balance recovery can lag behind a receipt. Network outages are a reason to show a labelled earlier recording. An external wallet signature, a CKB funding transaction and the homepage animation cannot establish an actual lock.

The public service has limited trial resources. Check [status](https://www.hasp.lol/api/status), login, grant availability and current liquidity before recording. Use fresh test details if the sample event has expired.
