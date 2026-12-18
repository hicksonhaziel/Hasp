# Hasp · Submission guide

[Watch the final demo](https://youtu.be/6YDOnkwzcDA) · [Try the product](https://www.hasp.lol/) · [Repeat the check-in](JUDGE_WALKTHROUGH.md) · [Review the public code](https://github.com/hicksonhaziel/Hasp)

The [hackathon judging criteria](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371/1) cover the guest experience, technical implementation and potential for adoption. Start with the Android recording, then compare the evidence from each test below.

## What a reviewer can evaluate

| Criterion | Where to look | What to question |
|---|---|---|
| Completeness | [Android hold](https://youtu.be/6YDOnkwzcDA?t=49) and [release receipt](https://youtu.be/6YDOnkwzcDA?t=90) | Does the receipt agree with the invoice and payouts? |
| Flow and experience | [Public walkthrough](https://www.hasp.lol/trust) and [invitation screenshot](images/invite.png) | Can a guest see the rules before creating an account? |
| Fiber and CKB relevance | [Payment sequence](ARCHITECTURE.md) and [transaction register](../evidence/README.md) | Which operations need a channel and which reach CKB? |
| Engineering quality | [Transition rules](../packages/engine/src/state-machine.ts), [security review](SECURITY.md) and [CI](../.github/workflows/ci.yml) | What prevents duplicate actions or a browser claiming payment? |
| Ease of use | [Guest guide](https://www.hasp.lol/trust) | Can someone proceed without the built-in wallet or camera? |
| Market viability | [Target hosts and distribution](MARKET_AND_GTM.md) | Would a host repeat the process after accounting for support costs? |
| Documentation | [Runbook](LOCAL_SETUP.md) and [evidence verifier](../evidence/verify.mjs) | Can another person reproduce the checks without operator keys? |
| Practical benefit | [One-seat handoff](../evidence/seat-recovery-dec15.json) | Did the replacement actually arrive? |
| Further development | [Decision gates](ROADMAP.md) | Which results would change the product direction? |

## What we learned

The Android guest locked 2 SUSD and checked in by scanning the venue QR. The [December 16 browser test](../evidence/hosted-checkin-dec16.json) used 2 HUSD and manual entry. The [evidence register](../evidence/README.md) separates these results from the waitlist and no-show tests.

Hickson and Jesse spoke with organisers after experiencing surplus food at an event. Organisers expressed interest. The [Kisumu workshop report](https://talk.nervos.org/t/ckb-builders-workshop-in-kisumu-37-people-showed-up-ready-to-learn-and-build/11012) provides another example of a turnout gap. Neither the conversations nor the team’s rehearsals establish an attendance improvement or willingness to pay.

[At 2:06](https://youtu.be/6YDOnkwzcDA?t=126), the team outlines a pilot with recurring CKB and campus workshops. The [pilot worksheet](PILOT_KIT.md) tracks how many guests complete booking, whether replacements attend and whether the host would use Hasp again. A subscription for staff tools and reporting remains a proposal.
