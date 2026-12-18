# Verification history

## December 18 · Android check-in

The [final demo](https://youtu.be/6YDOnkwzcDA) shows a team-run check-in on CKB testnet. The guest approved 2 SUSD in Hasp’s browser wallet and scanned the host’s rotating venue QR with an Android phone. The [receipt and live room](https://youtu.be/6YDOnkwzcDA?t=83) show a release, one arrival and 0 SUSD collected.

This covers one guest device. Earlier entries describe what was verified on their respective dates. The staff scanner, other device families and third-party wallets need separate checks.

## December 18 · Laptop and wallet checks

The production build, workspace type checks, 70 tests and isolated host account suite passed. The production dependency audit reported one low advisory. The evidence verifier checked five earlier chain transactions. These checks used a fresh PostgreSQL container and a loopback mail inbox.

- **Wallet.** Chrome 150 created and reopened an encrypted vault with a virtual CTAP2 passkey and PRF. Unit tests checked the device preference, cancelled unlock, mismatched credential, unsupported PRF and invalid invoice deadlines. The browser controls which providers it offers. No personal passkey or funded wallet was used.
- **Check-in.** Separate host and guest profiles completed free admission at 390 × 844 and 1366 × 768. The mobile run used **Copy venue code** on the authenticated host screen. The desktop run disabled the clipboard API in the test browser and exercised manual selection. Both entered the code through the guest form, rejected an invalid code, accepted the current code and blocked a duplicate. The live room counted one arrival in each event. No camera was used.
- **Limits.** A missing route left the HUSD reservation awaiting confirmation. The free receipt proves attendance only. For the separate hosted HUSD hold and release, see the [December 16 run](../evidence/hosted-checkin-dec16.json).

## December 17 · Quest 3 branch rehearsal

**Read-only hosted check.** Fresh Chrome at 390 × 844 showed no upcoming events. The synth invitation was over. The API reported operational, the invitation had no pairing requirement and the walkthrough opened without sign-in. No public reservation or payment was attempted.

**Isolated checkout.** Node 22, pnpm 9.15, frozen install and a disposable PostgreSQL 16 container on loopback. Existing Compose names were occupied. The empty event list loaded and status was degraded without nodes. Production build, type checks and 66 workspace tests passed. Production audit reported one low advisory. Both evidence checks passed, including five historical chain references. These checks do not replay a payment.

**Mobile UI.** Separate Chrome profiles used local email codes captured in memory. Host publication, free RSVP without a wallet, typed venue code, a no-payment receipt, duplicate rejection (400) and a separate early free cancellation passed. The free completion uses the internal RELEASED state without an invoice. The free cancellation closed as LOCK_TIMEOUT. Delayed confirmation showed the same opening time on invitation and ticket. Empty and closed screens reached the interactive guide. Tested screens fit the 390 px viewport. The local inbox suite also covered host roles, publication retry, waitlist promotion, ticket recovery and logout. A delayed deposit ticket stayed REGISTERED with no check-in row. A free pass produced one row after two attempts.

**Payment boundary.** A local 2 HUSD RSVP reached INVITED_TO_LOCK. Choosing Hasp wallet showed the missing-route error before wallet funding. A separate Chrome virtual CTAP2 PRF authenticator created and unlocked the actual wallet vault. No physical camera, funded browser channel, third-party payer, paid cancellation, settlement or fresh Fiber release was verified. The previous laptop nodes are retired. Starting them risks reusing active channel state.

### Repeat on dedicated funded testnet nodes

Use [new identities and isolated services](LOCAL_SETUP.md#add-real-testnet-payments). Keep SMTP and external notifications off. For the scripted payer, stop the regular local API first and start a loopback-only API from the repository root.

~~~sh
ENABLE_DEV_ROUTES=true ENABLE_SANDBOX_AUTH=true ENABLE_SANDBOX=true \
  HASP_EVIDENCE_DIR="$PWD/evidence/quest3-$(date +%s)" pnpm --filter @hasp/api start
~~~

In another shell confirm `curl -f http://127.0.0.1:4000/health` and the funded HUSD route. Each walking run includes **both** release and a separate no-show settlement using the operator payer. Stop at any uncertain result. Do not repeat an unresolved payment.

~~~sh
HASP_SCENARIO_ASSET=HUSD HASP_SCENARIO_FILE="quest3-$(date +%s).json" node tests/e2e/walking-skeleton.mjs
node tests/e2e/seat-recovery.mjs
~~~

Compare engine actions to the wrapped receiver RPC log by payment hash. Expect Received then Cancelled for check-in and early cancellation, Received then Paid for a confirmed forfeit. Verify no duplicate arrival or extra payout. Run again with new seats only after reconciliation. Keep raw logs private. The short no-show scenario exercises the minimum hold. Separately rehearse an event longer than that minimum before relying on the new settlement window.

For a **browser wallet** rehearsal, restart with sandbox flags off. Set `NEXT_PUBLIC_FIBER_HOST` to the dedicated WSS hostname before building the web app and replace both hub pins as described in [local setup](LOCAL_SETUP.md#add-real-testnet-payments). Configure the API grant budget with `HASP_WALLET_GRANTS` and supply `HASP_UDT_ISSUER_KEY` only through the operator secret store for the matching test issuer. Use separate verified accounts. Follow the [payment walkthrough](JUDGE_WALKTHROUGH.md#repeat-the-payment-on-testnet). Use the same guest profile for a second seat to reuse the channel. Label any grant and distinguish the passkey payer from the scripted payer.

## December 17 · Current deployment

The [evidence register](../evidence/README.md) supersedes older availability notes. Railway hosts the API and three nodes. PostgreSQL runs on Supabase. The December 16 browser rehearsal on www.hasp.lol reached a confirmed HUSD release, and separate node tests verified CKB and SUSD. Resend reported a delivered sign-in email. The laptop stack is retired.

On December 17 the hosted boundary script passed all eight checks. A local production web build at 375 × 812 showed no horizontal overflow on the landing, Trust and ticket index routes. The footer appeared on the first two only. The Trust outcome selector responded to a change. That run did not exercise a physical camera or independent wallet.

~~~sh
node tests/e2e/hosted-boundary.mjs
node evidence/verify.mjs --chain
~~~

## Historical local verification · December 13

The entries below describe conditions at the time of each test. Run old local commands only in a dedicated environment with new node identities. Never restart an earlier copy of the hosted channels.

Development resumed from the December 6 code. A separate PostgreSQL schema isolated test registrations. SMTP, Telegram delivery and external alerts were disabled. The local scenarios use synthetic guests and the existing funded HUSD route on real fnn nodes.

| Check | Observation |
|---|---|
| Native CKB | Payment failed to route. Channel inspection showed no ready native organiser channel. No replacement channel opened. |
| HUSD | [Core scenario](../tests/e2e/walking-skeleton.mjs) reached RELEASED and FORFEITED. Release duration is the API's cancellation acknowledgement. |
| Last seat | [Seat rehearsal](../tests/e2e/seat-recovery.mjs) recorded one cancellation, one promotion, two cancelled holds, one linked check-in, one recovered attendee and no remaining lock in that event. The attendance denominator includes both registered guests. |
| Chrome | Production web build with local test API, reduced motion, 360, 390, 768 and 1280 px. Event, released ticket, host room and login had no document overflow. Inspected mobile receipt, room and event. These checks preceded minor display copy refinements. |
| Sign-in | A local SMTP test inbox received a code. The normal verification endpoint issued an HttpOnly cookie. Notification text was redacted. No external email was delivered. |
| Attendance | [Scenario](../tests/e2e/attendance.mjs) exercised both assigned arms, a cancelled lock, abandonment and a reminder-only arrival. A guest earned a waiver on a cloned event with the same organisation and received none from a different organisation. |
| Reconciliation | The unpaid CKB invoice from the failed attempt was cancelled and synchronised to LOCK_TIMEOUT. The isolated reconciliation covered 12 HUSD commitments across repeated rehearsals, with nine releases, three forfeits, no mismatches and no remaining locked payments. Two simulated waitlist notices referenced HUSD. |
| Build | Workspace tests and type checks passed. Production web build passed. API compiled and its tests passed again after scoping waivers. |
| Still open | External SMTP and wallet onboarding, deployed staff and organisation role checks, independent physical phone, Safari, camera permissions, accessibility audit, load, full historical suites, deployment, live pilot and deployed reconciliation sign-off. |

No public adoption, guaranteed latency or financial incentive effect is established by this run.

## Attendee redesign · December 13

Use a separate local schema, a demo event, the configured testnet nodes and delivery disabled. Keep the raw logs local. The links above point to reproducible scenarios.

- Two Chrome walkthroughs used nickname entry, Hasp-funded HUSD, the host display, manual venue code and the released receipt. The second also recovered the ticket from My tickets. The page now returns to the top after a state change.
- Checked the directory, My tickets, sign-in, widget, reservation and released receipt at 360, 390, 768 and 1280 CSS pixels. No horizontal document overflow observed. The final widget, sign-in, event and receipt pass used reduced motion.
- With demo authentication disabled, a local SMTP inbox received the sign-in code. Verified the account cookie, reservation, owned ticket, dashboard, preference update, seat cancellation and logout.
- Run `HASP_CHECKIN=staff node tests/e2e/seat-recovery.mjs` against the isolated API to check staff handoff. The real HUSD batch released the replacement ticket and the host report counted one recovered guest. Failed items remain in memory until retry or tab closure. No physical camera was involved.
- The route inventory test checks classification only. It does not establish authorisation across two organisations or deployed cookie behaviour.
- In Chrome, created a real wallet payment request, left it unpaid, selected Hasp test funds and cancelled early. The expanded receipt showed the host and release timeline. This did not exercise an independent wallet.

## Host journey · December 13

- With the API and DB packages built, run `PGOPTIONS='-c search_path=hasp_test_host' node tests/e2e/host-account.mjs` from the repository root against a migrated, isolated test schema. The scenario uses an ephemeral loopback SMTP inbox and synthetic accounts. It creates test records. It requires no public email delivery.
- The account check verified name creation, code verification, a session cookie, simultaneous retries returning one publication, reuse of the original organisation and a second organisation with its own roster. Account ticket lookup, preference updates, cancellation and logout also passed.
- In local Chrome, the demo host created a workshop in an existing organisation. Another tab reserved a seat with a nickname and confirmed a HUSD hold on the testnet payer. The room showed a held seat. The host verified the demo arrival manually with a reason. The guest receipt showed release and the room counted the arrival.
- Browser widths checked were 320, 360, 390, 768 and 1280 CSS pixels for account creation, dashboard, all editor steps, the room tabs, print report and venue screen. Verified staff link generation, QR copy and hidden print controls. No physical device or independent payer was involved.
- Keep separate acceptance checks for physical camera permission, real wallet payment and balance observation, delivery to an external inbox, and role changes on the deployed service. See the [local organisation checks](HARDENING_STATUS.md).

### ORG-05 and ATT-04 · 13 December

Apply migration 007 before serving profile or artwork requests. The local account rehearsal in `tests/e2e/host-account.mjs` passed with loopback email, including personal photo changes, a public organisation logo, flyer replacement, duplication and removal. External delivery remains unverified.

- In Chrome, open Edit profile on the organiser dashboard and My tickets. Save a photo and name, reload and remove the photo. Demo profiles stay in this browser. Signed-in accounts share their personal profile across both views. Use Team → Organisation profile for public branding.
- In New event → Details, choose a JPG, PNG or WebP up to 10 MB. Reload the draft. In the live room, replace the flyer and open the public event and an issued ticket again. Remove the flyer and check that the default illustration returns.
- The local demo rehearsal covered draft recovery, published flyer changes and an existing ticket. Public page widths checked were 320, 360, 390, 768 and 1280 CSS pixels. This rehearsal did not exercise the camera.

Removing a public image clears its reference. Unreferenced artwork still occupies database storage. Account for shared references from duplicated events before purging unused images.

### D13-03c · Team screen

Open the dashboard and select Team. The signed-in member has a “you” label. Owners can edit another person's role with the pencil beside their name. Check the selected email before saving. Admins see the roster and organisation settings. Role changes do not send invitations. The local owner view and role descriptions were checked in Chrome at 320, 390, 768 and 1280 CSS pixels.

### D13-03c · Sign-in continuity

The host account rehearsal now waits through the normal code resend cooldown. Two sign-ins for one synthetic guest recovered the same ticket. Signing out on the first left the second active and able to drop the seat. Both signed out independently. The test checks the HTTPS cookie attributes in API responses. It uses local SMTP and an example origin, so deployment and physical browser checks remain open.

### D13-06b · Waitlist email

The account rehearsal fills one seat, registers a second synthetic guest, then releases the unpaid seat from a second sign-in. The local SMTP receiver checks that the waiting guest receives a confirmation and a promotion with their own ticket URL, the HUSD amount and a claim deadline. No payment occurs in this rehearsal.

For external acceptance, repeat with consenting test recipients on the HTTPS deployment. Confirm delivery in the recipient inbox, follow the ticket link on another device and compare the amount and deadline with the invitation. Record the result without storing email addresses, sign-in codes or ticket links.

### D14-02 · Queue recovery

Build the engine and API, then run `node tests/e2e/queue.mjs` from the repository root with local PostgreSQL and the three Fiber testnet nodes. Each run creates a separate hasp_test_queue schema and leaves it for inspection. Two simultaneous drops plus a retry and an incoming RSVP kept queue priority. The next ticket moved to first place. Moving one claim deadline into the past cancelled a real unpaid HUSD invoice before the next offer. Cancelling the workshop twice closed the remaining queue without further offers. This exercise does not pay an invoice.

### REC-02 · Waitlist outcomes

Run `HASP_CHECKIN=staff node tests/e2e/seat-recovery.mjs` against a dedicated testnet demo API. In the local run, replaying the first paid cancellation kept one offer. The offer counted zero confirmations and zero arrivals. The replacement's HUSD hold produced one confirmation. Only the staff batch check-in produced an arrival. Both holds were cancelled and no deposits remained locked for this workshop. Confirmations count people who secured a seat, including automatic confirmations where no deposit applies.

### D14-04b · Door shift and guest guide

In Chrome at 320, 390, 768 and 1280 CSS pixels, open a staff link created in the demo live room, paste it into the staff entrance and use the keyboard to open the scanner. With reduced motion enabled, verify the camera-denied message, manual entry, invalid input, offline and online actions, then end the shift and reload. Confirm the entrance returns. Offline scans live in the open tab until sent. Closing or reloading loses unsent scans. The staff link itself remains valid until expiry.

Open /trust and use the keyboard to switch between check-in, cancellation and a missed event. The controls and the staff screens passed the local width checks. These local checks did not cover staff scanning on a physical phone or delivery on a deployed network.

Queue positions are relative to guests still waiting. Filtering the roster to one name preserves the guest's full queue position. Closing the event excludes people who never received a place from the registration count. The queue rehearsal checks the guest ticket, filtered roster and final report together.

### D14-05 · Local production rehearsal

Build the API and web app in a separate checkout or build directory so the live development server keeps its own Next.js cache. From that checkout, run the following with a local PostgreSQL database and configured testnet nodes.

```sh
NEXT_PUBLIC_API_URL=http://localhost:4141 pnpm --filter @hasp/web build
HASP_BROWSER_WINDOW=true node tests/e2e/local-production.mjs
```

Ports 3141 and 4141 must be free. The script starts both production processes on loopback and restarts them with the same new database schema. The optional browser window pauses the script for inspection. Open http://localhost:3141 in a fresh browser, then visit /organiser. Press Enter in the terminal to close the rehearsal servers. The isolated database schema remains for inspection.

Cold start and restart passed. Chrome at 360 CSS pixels showed an empty event directory, redirected the organiser dashboard to sign-in, displayed the disabled-email notice and offered no demo login. The development pages returned 404. This exercise used local HTTP. Public TLS, deployed cookies, protected infrastructure, external mail and recovery with payments in progress remain open.

### D14-04b · QR to receipt

After the local production check has stopped, use the same web build and ports. This separate test explicitly enables a loopback-only demo API, creates a fresh PostgreSQL schema and uses the real HUSD testnet route. It needs Chrome and a test runner providing Playwright 1.62.1 on the Node module path. From the repository root, run `node tests/e2e/door-browser.mjs`. Set HASP_WEB_BUILD_DIR to the built apps/web directory if it is elsewhere.

Two local runs passed in Chrome. A guest reserved at 390 CSS pixels and locked 2 HUSD. The staff browser at 360 pixels received the rendered ticket as a virtual camera stream. The real QR decoder read the pass while offline. The count stayed at zero until reconnection and manual sync. The guest received a release receipt, one check-in was recorded and the event had no remaining hold. This covers browser behaviour and the real testnet release. Physical cameras, mobile browser permissions and wallet balance restoration need separate checks.

The live room retained its prior counts during a Chrome connection loss, displayed the stale-data warning and cleared it after reconnection. Results fit at 320 CSS pixels. The queue test also covered a free workshop. Its replacement went straight to a confirmed reservation with no invoice or claim deadline and zero check-ins.

## December 14 · D15-02 real-node reliability

Run `node tests/e2e/repeat-payments.mjs` after building the workspace with the local HUSD route funded. This creates a fresh PostgreSQL schema and sends testnet payments. Three consecutive runs completed. Each run released one hold after check-in and settled one no-show after grace. Reconciliation checked two, four and then six commitments with no drift and no unresolved holds. The measured cancellation acknowledgements were 5, 4 and 6 ms. These are local node responses, not wallet restoration times or a production service guarantee. Keep raw traces local.

### D15-02 · Active holds and restore

`HASP_RESTORE_CHECK=true node tests/e2e/api-recovery.mjs` starts an isolated API child, locks three HUSD testnet deposits and terminates just that process. All three remained locked on restart. Three simultaneous check-ins returned cancelled invoices, with three arrivals and zero drift. The optional Docker PostgreSQL check uses pg_dump and restores only the synthetic schema under a new name. Events, registrations, commitments, invoices, check-ins and audit rows matched. This tests API restart and a local snapshot. It does not establish node crash recovery, offsite recovery or a larger capacity.

### D15-02 · Missing block reference

Migration 008 labels attendance digests without a tip as OFFCHAIN_ONLY, including earlier records lacking either field. The queue scenario exercised an unavailable CKB endpoint and confirmed that the guest still checked in, without a block number or transaction. A tip reference does not publish attendance on-chain.

### D15-02 · Phase 2 and Phase 3

The updated scripts run only against new isolated schemas and local HUSD nodes. Phase 2 passed promotions, staff check-in, forgiveness, settlement, test payout, three-hold event cancellation, pause and demo reset. Phase 3 passed the online, credit, waiver, split payout, experiment, liquidity, CSV, digest and alert paths with external delivery disabled. The first CKB reference was unavailable. A run with CKB_TESTNET_RPC_URL set to https://testnet.ckb.dev/ returned a live block reference. The reports reconciled six and four commitments respectively without drift. Telegram delivery and real recipient wallets were not tested. Test split payments route back to the sandbox node.

### D15-02 · Route and timeout checks

`node tests/e2e/routing.mjs` compares a 2 HUSD route with a request exceeding the payer's combined local HUSD liquidity. Fiber dry-run found the former and declined the latter. Both invoices stayed open until deliberately cancelled. A separate unpaid invoice reached Expired naturally. No test payment was sent in this route diagnostic.

### D15-02 · Settlement reservations

Migration 009 records source commitments and a batch identifier before payment. For host collections the payment request must match the complete balance, network and original asset. The organisation balance excludes event policies distributed separately. Only explicitly local demo events can use generated test recipients. The account must still hold an owner or admin membership when reserving funds.

An unresolved transfer is held for reconciliation by payment hash. The scheduler checks submitted payouts without resending. A wholly failed batch may release its reservation. A partially sent batch or interruption before submission needs manual review. Keep the original invoice and evidence and do not create a replacement transfer while its status is unknown. Separate real recipient delivery is still unverified.

### D15-02 · Scheduled work
After building the API, run `node tests/e2e/retry-jobs.mjs` on the local stack. Two retry requests and two workers produced one reconciliation for one failed job. The Phase 2 test also runs two scheduler ticks two hours before the event. Each confirmed guest received one simulated three-hour reminder, with none for the waitlist. External delivery remains unverified. Investigate interrupted RUNNING jobs against the delivery log before retrying. Resolve active deposits through the engine before a demo reset.

### D14-05b · Public service checks
The production startup rehearsal checks that /health returns just a boolean and /api/status returns a single service state. Database access and hub and organiser reachability are checked. Concurrent probes share a result for five seconds. These endpoints do not guarantee a payable route. Raw provider error bodies are excluded from RPC evidence.

### D14-05b · Payout checks
Run `node tests/e2e/payout-session.mjs` for the 15-minute sign-in gate and `HASP_PAYOUT_LIMIT_HUSD=10 node tests/e2e/phase2-full.mjs` for the local payment rehearsal. The older session retained account access but both payout routes required a new sign-in. The funded run reconciled six commitments without drift or outstanding holds. The budget test covers the exact limit, one base unit over, an unset value and an incorrect asset. The 10 HUSD value is a local fixture only.

### D14-05b · Judging rehearsal
The original one-seat rehearsal tested a waitlist handoff using a Hasp-operated test payer. The [final demo](https://youtu.be/6YDOnkwzcDA?t=108) illustrates its results separately from the Android guest’s payment. See the [review guide](JUDGING_REVIEW.md) for the public code, test instructions and scope of each result.

### D15-03 · Workshop guest and host paths
Chrome on loopback displayed the public flyer, host room, report and venue screen at 390 px. The guest flow also opened and closed the flyer before reserving. A separate rehearsal routed the dev web app to an isolated API and real Fiber nodes, with a virtual camera. The guest locked 2 HUSD, staff scanned offline, and reconnecting confirmed one arrival, a released receipt and zero remaining holds. The local Patch Club invitation was left empty. Public HTTPS, a physical scan and an independent paying wallet still need separate verification.

### December 15 · Hosted interface and seat handoff

- The [aggregate handoff record](../evidence/seat-recovery-dec15.json) came from an isolated database and the local Fiber testnet nodes. Run the command below from the root after the API build. It uses the real HUSD route and releases both holds. The scheduler and payment services share the same node configuration. Run this separately from a live recording.
- The [wallet handoff check](../tests/e2e/wallet-invoice.mjs) compared the invoice with the booking, decoded the amount, network and payment hash on the payer, checked a dry route and closed the unpaid request. This did not exercise a third-party wallet.
- Reviewed light and dark host screens, a narrow event editor, the private workshop and ticket sign-in. The isolated RSVP check entered a ticket name, opened the Google step and returned to edit without losing the name. On Vercel the theme persisted into the invitation and across reload, and switched back with reduced motion. Automated checks stopped before Google account selection.
- The owner reported successful sign-in. Resend recorded delivery to the owner inbox. Organisers and attendees can request codes with the configured owner email while the test sender is active. Event notices to other addresses remain local. Domain delivery, physical phone acceptance, staff permissions on the hosted release and independent wallet import remain separate checks.

```sh
node --input-type=module <<'JS'
import {rehearse} from './tests/e2e/rehearsal.mjs';
await rehearse(async () => { await import('./tests/e2e/seat-recovery.mjs'); });
JS
```
