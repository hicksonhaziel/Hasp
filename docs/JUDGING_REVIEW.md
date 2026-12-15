# Hasp judging review · 15 December 2026

**The question to answer on camera is whether the next guest actually takes the empty seat.** Start with one workshop kit, one cancellation and someone waiting. Finish with the replacement in the room and the host's collection at zero. Explain why a hold makes this possible without a second payment.

The [announcement](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371) allows a hosted interface with recorded Fiber functionality. It gives no numeric limit on screens or published criterion weights. The [organiser's follow-up](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371/10) asks teams to demonstrate a focused, working flow, explain their code and show real user research. Treat three minutes as our editorial target. Confirm the final form in [CKBoost](https://ckboost.netlify.app/campaign/0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450).

## What a reviewer can do

- Open [Explore](https://hasp-workshops.vercel.app/). The private workshop lets an unpaired visitor compare check-in, cancellation and absence. Its rules are illustrative. The [direct invitation](https://hasp-workshops.vercel.app/events/build-a-pocket-synth-b921dd) remains useful when it ages out of the upcoming list.
- For a hosted walkthrough, a signed-in host can publish a no-deposit workshop, copy the invitation and open it in another browser. The guest enters a ticket name, verifies their account, confirms and opens My Tickets. Check in from the host room. Publishing lists the event publicly. Use test details and cancel the event after rehearsal.
- For the payment demonstration, follow the [local workshop](JUDGE_WALKTHROUGH.md). Show the actual venue scan and release receipt. The hosted rehearsal uses a separate paired guest gateway. It cannot grant dashboard access.
- The laptop must stay awake with internet access. Vercel serves the interface. The laptop runs the API, PostgreSQL and Fiber nodes. Host collections, distribution and outbound payout actions are restricted on this test deployment. The deployment has no production uptime guarantee.

## Judging checklist

| Criterion | Best demonstration | Remaining risk |
|---|---|---|
| Functional completeness | [Testnet result](../evidence/seat-recovery-dec15.json) records the offer, replacement and check-in | Preserve a screen recording in case the laptop disconnects |
| User flow and experience | Invitation → name → sign-in → ticket → release | Observe a new guest completing this unaided |
| Fiber and CKB relevance | Match the payment reference on the hold and cancelled invoice | Independent HUSD wallet unverified |
| Technical soundness | Engine transitions, scoped staff access, reconciliation and duplicate scan handling | Rehearse the exact submitted checkout and a recovery plan |
| User friendliness | Show amount, deadline and cancellation terms before confirmation | Record same-phone handoff and physical camera results separately |
| Market viability | Compare a recurring host plan with the value of a recovered workshop kit | Obtain a host's real cost and willingness to repeat |
| Documentation quality | README, [architecture](JUDGE_WALKTHROUGH.md), [QA](QA.md), limitations | Verify private repository access and clean setup |
| Practical usefulness | Count replacement attendance separately from invitations | The rehearsal establishes mechanics only |
| Potential for further development | [Pilot and acquisition plan](MARKET_AND_GTM.md) | Validate repeat demand before adding wallet infrastructure |

## Why this payment design

The [Fiber invoice format](https://www.fiber.world/docs/concept/payments/invoice-guide) identifies the network, amount, asset and payment hash. A funded testnet route is essential. [Hold invoices](https://www.fiber.world/docs/concept/payments/hold-invoice) distinguish receipt from settlement. On confirmed attendance, the host node cancels the hold. A missed deadline can lead to settlement after review in the full local flow. A wallet's available balance may update later.

[JoyID message signing](https://docs.joyid.dev/guide/ckb/sign-message) proves account control. I found no documented JoyID operation for paying this HUSD hold. Mobile sharing hands the original request to the system share sheet. Only the observed Fiber state can confirm it. Never demonstrate a signature as a payment. The [community LSP discussion](https://talk.nervos.org/t/fiber-lsp-the-last-piece-of-the-puzzle-for-mobile-wallets/11408) is useful context for future mobile onboarding.

## What still needs evidence

The [Kisumu workshop report](https://talk.nervos.org/t/ckb-builders-workshop-in-kisumu-37-people-showed-up-ready-to-learn-and-build/11012) documents a gap between reservations and attendance. It cannot establish unmet waitlist demand, reasons for absence or the effect of a deposit. The teammate's request for a clearer explanation is usability feedback. Keep both separate from adoption claims.

Ask an organiser to reconstruct their last full workshop. How many people were waiting when seats opened? How late could someone still travel? What did an unused seat cost? Would the host repeat the process if guests needed a funded wallet? Record the answer, date and permission to quote it in the [pilot worksheet](PILOT_KIT.md). Compare the expected value of extra arrivals against host time, support costs and guests lost during funding. Keep revenue independent of forfeitures.

## Submission gate

Confirm team names and roles, project novelty, summary, hosted URL, video, technical breakdown, market evidence, actual validation, acquisition channel, roadmap, private code access and any eligible AI allowance receipts. Have the team review and rewrite the pitch in its own voice. Record the submission receipt. The public CKBoost page remained on its loading screen during review. Confirm the final fields in the team account. No submission was made.
