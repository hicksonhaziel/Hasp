# Security review · December 17

Hasp is a testnet rehearsal. This is a maintainer review of the controls and remaining risks. No third party has audited the system. Use test data and never send mainnet funds.

## Who can do what?

| Boundary | Safeguard | Residual risk |
|---|---|---|
| Guest identity | Email code, server-verified Google identity or a signed JoyID challenge. The server checks ticket ownership. | A compromised mailbox, device or session can expose tickets. |
| Host and staff | Membership checks are scoped to the organisation. Door links have event-specific duties. | Someone who copies a valid staff link may use its permissions. Share privately and limit the shift. |
| Browser wallet | Passkey-derived key encryption, a local Web Lock and a pinned peer identity. Signing happens on the device. | Same-origin malicious code could act while the wallet is unlocked. A passkey and key export cannot restore lost channel state. |
| Public ingress | Gateway route allowlist, origin checks for writes, scoped cookies, bounded bodies and peer-only WebSocket upgrades. Most pages reject framing. | The service shares resources and some request limits across guests. Deployment headers do not constitute a full script policy. |
| Invoice resolution | The server encrypts preimages with AES-GCM. Amount, asset and invoice status are checked. Engine transitions and audit entries record the decision. | The operator has the decryption key and receiving node. A host's attendance decision is trusted. Neither party has a trustless proof of presence. |
| Test funding | Account ownership, connected peer, ticket eligibility, per-account timing and a total grant budget. | Multiple accounts can exhaust the budget. A persisted transaction hash can precede successful broadcast. Reconcile missing transactions before replacing funds. |
| Evidence | [RPC wrapper](../packages/fiber-client/src/client.ts) times calls, sanitizes structured fields and avoids raw upstream errors. Browser telemetry is advisory. | Raw traces can still contain identifiers. Review each field before publication. Never attach full traces or wallet backups to an issue. |

## Fiber-specific operating rules

1. **Keep RPC private.** Use the [Fiber project's guidance](https://github.com/nervosnetwork/fiber) and the exact pinned release when reviewing exposed methods. Railway binds node RPC to loopback. Only the peer handshake is forwarded to the hub. Keep credentials in the service secret store. Never put a Biscuit or signing key in a browser environment variable.
2. **Preserve current channel state.** Stop writers before moving nodes. Never restart the old identity after the destination signs. A historical key or database snapshot alone is insufficient. Treat a lost volume as an incident and consult the node recovery procedure.
3. **Plan for offline guests.** Read the [watchtower model](https://www.fiber.world/docs/concept/security/watchtower). Independent watchtower coverage has not been demonstrated for this deployment. Ask guests to keep the browser available and verify the final balance. Avoid promising instant offline recovery.
4. **Pause on uncertainty.** Check the receiving invoice by payment hash and compare it with the commitment history. Never treat a successful send request or a screenshot as settlement. A delayed cancellation is a reason to investigate before retrying.
5. **Isolate failures.** Live and paired rehearsal database roles are separate. The three hosted nodes still share one service and volume. Track disk, credit, liquidity and expiry headroom. No high-availability guarantee is made.

## Verification

~~~sh
pnpm audit --prod
pnpm --filter @hasp/api test
pnpm --filter @hasp/fiber-client test
node tests/e2e/hosted-boundary.mjs
~~~

The [public smoke test](../tests/e2e/hosted-boundary.mjs) checks service status, anonymous session caching, private profile denial, forbidden origins, disabled sandbox access, admin denial, framing protection and the hidden developer page. It creates no event or payment. It is deliberately separate from CI so an outage cannot be mistaken for a unit failure.

The December 17 production audit after updates reported one low-severity advisory in transitive [elliptic 6.6.1](https://github.com/advisories/GHSA-848j-6mx2-7j84). No patched release was listed. Track the CKB SDK dependency chain before any real-value deployment. The lockfile removes an unused optional Zod peer of abitype. The application validates with Zod 4. CI fails on high or critical production advisories. Dependency scanning does not establish exploitability or prove the absence of flaws.

## Reporting and response

Send a private report to the repository owner with the affected page, UTC time, expected behavior and redacted request ID. Exclude guest details, codes, cookies, staff links and key material. For suspected payment drift, stop accepting fresh deposits, maintain release monitoring, preserve current state and reconcile before resuming. Revoke affected sessions and provider secrets. Preserve access to existing encrypted invoices during any key migration.
