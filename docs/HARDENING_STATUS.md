# Release checks · December 13
This tracks the December 6 brief against the current build. Partial means code has changed and acceptance work remains. This is not approval for a public pilot.

| Brief items | Current decision and proof required |
|---|---|
| S-01–06 | Partial. Session and membership gates, event-bound door credentials, batch association and verified actors. Exercise every role across two organisations. Verify guest ticket ownership end to end outside local demo mode. Keep staff data minimal. |
| S-07–10 | Partial. Admin gates, session-derived account lookup, explicit demo flag and event designation. Check all entry points, payout destinations, retry execution and reset isolation with fresh data. |
| S-11–16 | Partial. Configured web origin, body limit, private responses, single-session logout and reduced timeline. HttpOnly cookies and write-origin checks implemented. Finish deployed cookie verification, trusted proxy configuration, rate limits, sanitised diagnostics and role matrix. The API test suite now checks the OpenAPI route inventory against [access groups](../apps/api/test/routes.test.ts). Membership checks still require runtime testing across organisations. |
| S-17–18 | Browser wallet and development screens stay out of the shared journey. Before activation prove encrypted storage, protected backup, restore, expiry and device loss recovery. |
| S-19–25 | Verify spreadsheet-safe exports and finish escaped mail, trusted redirects, bounded schemas, fresh authorisation and caps for payouts, operational alerts, private RPC deployment and secret-store review. Telegram requires a configured webhook secret. Preview sign-in limited to explicitly enabled local development. |
| Identity | Account lookup now uses verified email. Use a single-use email code with short expiry, limited attempts, resend cooldown and throttled delivery. Verify external SMTP, cross-device sign-in, logout, ticket ownership and a clean inbox flow. Email codes and HttpOnly cookies are implemented. Local SMTP happy path passed. Local development links remain gated. External delivery is unverified. |
| Wallet | HUSD route verified on the funded node. Confirm independent wallet compatibility separately. Defer automatic funding until account and daily caps, recovery, readiness and retries work. |
| U-01–14 | Keep the existing light brand. Prioritise reusable seat, receipt and state components. Inspect all public surfaces and mobile widths. Do not spend the sprint replacing every inline style or rebuilding removed admin pages. |

## Verification log
- The December 13 local test used an isolated PostgreSQL schema, disabled message delivery and three real fnn nodes. Native CKB failed to route. HUSD reached RELEASED and FORFEITED. [Scenario](../tests/e2e/walking-skeleton.mjs).
- Release still needs the complete role matrix, browser checks, repeat runs, reconciliation and pilot gates above. Historical scenario passes do not cover the revised authorisation rules.

- A verified account created two organisations and reused one for a second event. The publisher serialises concurrent retries by account and request ID. The payout action pauses for mixed-asset histories. Separate asset ledgers and independent owner, administrator and door staff acceptance checks are outstanding.
