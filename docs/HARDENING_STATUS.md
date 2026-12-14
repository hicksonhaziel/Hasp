# Release checks · December 14
This tracks the December 6 brief against the current build. Partial means code has changed and acceptance work remains. This is not approval for a public pilot.

| Brief items | Current decision and proof required |
|---|---|
| S-01–06 | Partial. Session and membership gates, event-bound door credentials, batch association and verified actors. Local role checks are recorded below. Verify guest ticket ownership end to end outside local demo mode. Keep staff data minimal. |
| S-07–10 | Partial. Admin gates, session-derived account lookup, explicit demo flag and event designation. Check all entry points, payout destinations, retry execution and reset isolation with fresh data. |
| S-11–16 | Partial. Configured web origin, body limit, private responses, single-session logout and reduced timeline. HttpOnly cookies and write-origin checks implemented. Finish deployed cookie verification, trusted proxy configuration, rate limits, sanitised diagnostics and role matrix. The API test suite now checks the OpenAPI route inventory against [access groups](../apps/api/test/routes.test.ts). Repeat the local membership checks on the deployment before rollout. |
| S-17–18 | Browser wallet and development screens stay out of the shared journey. Before activation prove encrypted storage, protected backup, restore, expiry and device loss recovery. |
| S-19–25 | Verify spreadsheet-safe exports and finish escaped mail, trusted redirects, bounded schemas, deployed payout limits, operational alerts, private RPC deployment and secret-store review. Telegram requires a configured webhook secret. Preview sign-in limited to explicitly enabled local development. |
| Identity | Account lookup now uses verified email. Use a single-use email code with short expiry, limited attempts, resend cooldown and throttled delivery. Verify external SMTP, cross-device sign-in, logout, ticket ownership and a clean inbox flow. Email codes and HttpOnly cookies are implemented. Local SMTP happy path passed. Local development links remain gated. External delivery is unverified. |
| Wallet | HUSD route verified on the funded node. Confirm independent wallet compatibility separately. Defer automatic funding until account and daily caps, recovery, readiness and retries work. |
| U-01–14 | Keep the existing light brand. Prioritise reusable seat, receipt and state components. Inspect all public surfaces and mobile widths. Do not spend the sprint replacing every inline style or rebuilding removed admin pages. |

## Verification log
- The December 13 local test used an isolated PostgreSQL schema, disabled message delivery and three real fnn nodes. Native CKB failed to route. HUSD reached RELEASED and FORFEITED. [Scenario](../tests/e2e/walking-skeleton.mjs).
- December 14 local checks passed with the revised roles. Three HUSD cycles, Phase 2 and 3, API recovery, reconciliation, local database restore, job retries and the offline virtual camera flow are recorded in [QA](QA.md). Payout reservations protect against repeat submissions. Review interrupted batches manually. Local payout checks require recent sign-in and enforce a configured rolling limit. Deployed role checks, independent wallets, real phones, mail delivery and pilot validation remain open. See the [deployment checklist](DEPLOYMENT.md).

- A verified account created two organisations and reused one for a second event. The publisher serialises concurrent retries by account and request ID. The payout action pauses for mixed-asset histories. Separate asset ledgers remain outstanding.

### D13-03c · Organisation access

| Current membership | Door check-in | Manage events, branding, roster reads and payments | Change team roles |
|---|---|---|---|
| Owner | Yes | Yes | Other people only |
| Administrator | Yes | Yes | No |
| Door staff | Yes | No | No |
| No membership | No | No | No |

Event-specific door passes are separate. A person can use their own attendee account regardless of team role. The organisation selected for each action determines access. Only managed organisations appear in the organiser switcher.

The API policy tests cover the table. The local account rehearsal uses four verified inbox identities in an isolated database with demo access disabled. It checks organisation lists, roster separation, door QR generation, payment summary reads, staff link creation, repeat saves and promotion and demotion during active sign-in. It neither sends money nor verifies a physical scan. Repeat with `PGOPTIONS='-c search_path=hasp_dec13_review' node tests/e2e/host-account.mjs` after building the API and migrating the isolated schema.
