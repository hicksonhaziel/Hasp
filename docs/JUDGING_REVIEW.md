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

## Before submitting

- Confirm the original project history, team name, members, contributions and private GitHub access for judges. Test access from the intended reviewer account.
- Submit in [CKBoost Quest 3](https://ckboost.netlify.app/campaign/0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450) with the registration wallet and Pudge testnet CKB. Add the 2–3 sentence pitch, accessible video, hosted interface and testing instructions, and what works now versus what comes next. Cover audience, alternatives, acquisition, technical implementation, roadmap and significant changes or testing since Quest 2. Check the public links in a logged-out browser. A hosted interface plus a video of the actual Fiber flow is acceptable; label the public guide as a walkthrough. Include an eligible AI tooling claim only with supporting records.
- Show actual payment activity. Disclose test assets, any operator-controlled payer, pre-issued test sessions, virtual devices and restricted operations. A landing animation is explanatory artwork.
- Review the AI-assisted documentation and code as a team. The organiser asks builders to explain their own decisions and test setup instructions. Check the final form, submit ahead of the cutoff and retain confirmation.

The repository does not establish that a video, reviewer invitation or CKBoost submission has been delivered.
