# Submission review · December 17

[Official announcement and organiser updates](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371/1) · [Hosted product](https://www.hasp.lol/) · [Walkthrough](JUDGE_WALKTHROUGH.md)

The **Show Me the Use Case** deadline is Friday, December 18, 2026 at 23:59 UTC, which is Saturday, December 19 at 00:59 in Lagos. Submit through CKBoost. Registration and submission are separate steps. The organiser requires a new user-facing product, a hosted interface, a working demonstration on video and code access for reviewers. A private repository is permitted.

## What a reviewer can evaluate

| Criterion | Where to look | What to question |
|---|---|---|
| Completeness | [Hosted ticket lifecycle](../evidence/hosted-checkin-dec16.json) | Does the receipt agree with the invoice and payouts? |
| Flow and experience | [Public walkthrough](https://www.hasp.lol/trust) and [invitation screenshot](images/invite.png) | Can a guest see the rules before creating an account? |
| Fiber and CKB relevance | [Payment sequence](ARCHITECTURE.md) and [transaction register](../evidence/README.md) | Which operations need a channel and which reach CKB? |
| Engineering quality | [Transition rules](../packages/engine/src/state-machine.ts), [security review](SECURITY.md) and [CI](../.github/workflows/ci.yml) | What prevents duplicate actions or a browser claiming payment? |
| Ease of use | [Guest guide](https://www.hasp.lol/trust) | Can someone proceed without the built-in wallet or camera? |
| Market viability | [Target hosts and distribution](MARKET_AND_GTM.md) | Would a host repeat the process after accounting for support costs? |
| Documentation | [Runbook](LOCAL_SETUP.md) and [evidence verifier](../evidence/verify.mjs) | Can another person reproduce the checks without operator keys? |
| Practical benefit | [One-seat handoff](../evidence/seat-recovery-dec15.json) | Did the replacement actually arrive? |
| Further development | [Decision gates](ROADMAP.md) | Which results would change the product direction? |

The [Kisumu workshop report](https://talk.nervos.org/t/ckb-builders-workshop-in-kisumu-37-people-showed-up-ready-to-learn-and-build/11012) documents a registration gap. No Hasp deployment or waiting list was reported there. Treat this as problem research. The handoff is a controlled rehearsal. Report interviews or pilot results only with consent and distinguish them from team feedback.

## Quest 3 draft for Haze

Review against the December 11 email and the actual form before submitting. Replace open items with verified details. Use the [registration wallet and Quest 3 campaign](https://ckboost.netlify.app/campaign/0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450) with Pudge testnet CKB.

- [ ] **Pitch.** Free workshops can have a full registration list and empty benches. Hasp lets a guest reserve a seat with a Fiber testnet hold that releases at check-in or early cancellation. When a seat opens, the host can see whether a replacement actually arrives.
- [ ] **Working video.** Add the accessible recording URL after filming the [shot list](JUDGE_WALKTHROUGH.md#record-one-payment). Test playback without an account, enable captions and keep the receipt legible. State the payer, funding source, sign-in method and check-in method actually used.
- [ ] **Hosted interface and test steps.** Open [the walkthrough](https://www.hasp.lol/trust) signed out. Select check-in, cancellation and missed attendance. It explains the outcomes without creating a payment. Add a current invitation only after verifying it. For a guest run, sign in, reserve, choose a wallet, approve once and check in with the host. Compare the receipt to the receiver invoice.
- [ ] **Working, incomplete and next.** The December 16 hosted test reached a real HUSD release using pre-issued sessions, grant funding and typed entry. The landing animation and walkthrough illustrate the flow. No simulated transaction counts as payment evidence. For changes since Quest 2, confirm the prior submission date and include the applicable dated [QA checks](QA.md), [seat recovery](../evidence/seat-recovery-dec15.json) and [branch milestones](ROADMAP.md). Identify undeployed work. Physical scanning, external wallet testing and a host pilot are open.

**Audience and acquisition.** Start with recurring developer workshops with scarce kits and waitlists. The [market notes](MARKET_AND_GTM.md) compare a reported turnout gap, a deposit precedent and reminder alternatives. Ask community hosts for a past-event example, offer a voluntary dry run and compare signup completion and actual attendance against reminders. Ask whether the host would repeat it.

**Validation.** No outside host commitment is documented here. Keep organiser guidance separate from product feedback. Log unanswered outreach as pending, internal sign-ups as tests and consented interview findings as feedback. Record pilot intent only with a host, event and date. Do not publish private replies or attendee details.

**Team and access.** Confirm names, roles, original work and contributions. Give judges private read access to [the submission branch](https://github.com/hicksonhaziel/Hasp/tree/codex/quest3-rehearsal), verify access from a reviewer account and specify the reviewed commit. Explain the engine guard, guest keys and receiver authority in your own words. Verify logged-out public links, retain submission confirmation and support any AI tooling claim with records.

Video, reviewer access and submission are pending Haze’s confirmation.
