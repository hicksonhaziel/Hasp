# Release checks

The [final demo](https://youtu.be/6YDOnkwzcDA) shows the hosted testnet flow on Android. [Evidence](../evidence/README.md) identifies which results came from a local rehearsal.

| Area | Checked | Still to establish |
|---|---|---|
| Hosted payment | Android QR scan and release of 2 SUSD, plus a separate Chrome check-in with 2 HUSD and a typed code | Independent wallet, camera permission recovery and another device family |
| Routes | Native CKB and SUSD paid and cancelled through the test nodes | RUSD inbound liquidity and a funded release |
| Identity | Hosted email accepted and reported delivered, origin and access checks | Unassisted guest onboarding across inbox providers |
| Roles | Local account separation and role changes, hosted anonymous denials | Repeat the full member matrix on the hosted deployment |
| Reliability | Duplicate checks, recovery scenarios and Railway identity verification | Volume exhaustion alerts, failure-domain separation, independent watchtower review |
| Security | Production dependency updates, redaction tests, scoped gateway and private RPC | Low-severity elliptic advisory, independent review and provider credential rotation |
| Pilot | Controlled replacement attendance recorded | A consented workshop and repeat host decision |

Run the [deployment checks](DEPLOYMENT.md) before inviting guests. Avoid mixed-asset payouts without separate accounting. Reconcile interrupted submissions and preserve existing invoice keys.

## Organisation access

| Current membership | Door check-in | Manage events, branding, roster reads and payments | Change team roles |
|---|---|---|---|
| Owner | Yes | Yes | Other people only |
| Administrator | Yes | Yes | No |
| Door staff | Yes | No | No |
| No membership | No | No | No |

Event-specific door passes are separate. A person can use their own attendee account regardless of team role. The organisation selected for each action determines access. Only managed organisations appear in the organiser switcher.

The API policy tests cover the table. The local account rehearsal uses four verified inbox identities in an isolated database with demo access disabled. It checks organisation lists, roster separation, door QR generation, payment summary reads, staff link creation, repeat saves and promotion and demotion during active sign-in. It neither sends money nor verifies a physical scan. Repeat with `PGOPTIONS='-c search_path=hasp_dec13_review' node tests/e2e/host-account.mjs` after building the API and migrating the isolated schema.
