# Feature inventory and priorities · December 18

The hosted check-in establishes that a browser can lock and release a deposit. The next question is whether the confirmation step helps a host fill a room at an acceptable cost to guests.

## What guests and hosts can use

| Area | Working evidence | Partial or unverified |
|---|---|---|
| Guest entry | Public [walkthrough](https://www.hasp.lol/trust) without login. Local email sign-in, free ticket, cancellation and typed check-in. | The filmed event has ended. Verify current invitations and funding before sharing a live link. |
| Guest payment | [Android demo](https://youtu.be/6YDOnkwzcDA?t=49) with a 2 SUSD hold and venue QR scan. [Chrome test](../evidence/hosted-checkin-dec16.json) with 2 HUSD and manual entry. [Early release](../evidence/browser-wallet-dec16.json) tested separately. | Independent wallet compatibility, camera permissions on other devices and recovery across devices remain open. |
| Host operations | Local publication, retry, staff permissions, branding, waitlist mail and ticket recovery. [Replacement arrival](../evidence/seat-recovery-dec15.json) measured separately. | An offer or confirmed seat alone cannot count as a recovered arrival. Door staffing and repeat use need field observation. |
| Fiber controls | Receiver verifies hold, cancellation and settlement. [Recorded node tests](../evidence/README.md) cover HUSD, CKB and SUSD with different payers. Engine guards expiry. | RUSD lacks a funded proof. New settlement timing passed engine tests only. The operator controls resolution and the host supplies attendance. |
| Service readiness | Public status and private RPC boundary, redacted evidence and reconciliation tools. | Status cannot prove route balance. Recovery, independent review, operator response and availability under load remain open. |
| Pilot validation | [Public workshop reports](MARKET_AND_GTM.md) give a reason to investigate empty seats. | No confirmed outside pilot in the evidence. Team rehearsals establish usability under controlled conditions only. |

## Priorities in order

**First pilot.** Recruit a host with a real waitlist. Check funding and available channel liquidity before publishing the invitation. Track where guests need help and compare turnout against a similar workshop with reminders alone.

| Next decision | Work | Evidence needed to proceed |
|---|---|---|
| P1 · Can guests complete it without coaching? | Observe physical phone scans, passkey setup, interrupted funding and a separate Fiber wallet. Record unsupported combinations. | A guest can identify the amount, deadline and final wallet status. Document failures as well as successes. |
| P1 · Does a host recover a usable seat? | Run a consented workshop with a real waiting list and a reminder-only comparison. Separate invitations, accepted offers and actual arrivals. | Host confirms what changed, what support cost and whether they would repeat it. |
| P1 · Can the service survive an outage? | Separate failure domains, rehearse current-state recovery, evaluate monitoring and watchtower coverage, review browser key recovery and funding retries. | Independent security review, documented operational ownership and recovery tests without duplicate signing. |
| P2 · Which currencies should be offered? | Verify inbound liquidity before publication, test a funded RUSD path and explain unavailable routes. | A repeatable hold and release per advertised wallet and asset, including a failed-route recovery. |
| P3 · Is a paid plan justified? | Test recurring host tools and staff reporting against actual host budgets. | Repeat usage and willingness to pay for coordination, independent of guest forfeitures. |

Keep participation optional during the pilot. If the funding step excludes guests or creates more empty seats, try reminder-only confirmation. A real-value rollout requires separate security, custody, privacy and dispute review. There is no committed mainnet date.

[Host interviews](PILOT_KIT.md) · [Distribution plan](MARKET_AND_GTM.md) · [Release checks](HARDENING_STATUS.md)
