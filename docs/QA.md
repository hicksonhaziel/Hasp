# December 13 verification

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
| Still open | External SMTP and wallet onboarding, staff and organisation permission matrix, independent physical phone, Safari, camera permissions, accessibility audit, load, full historical suites, deployment, live pilot and deployed reconciliation sign-off. |

No public adoption, guaranteed latency or financial incentive effect is established by this run.

## Attendee redesign · December 13

Use a separate local schema, a demo event, the configured testnet nodes and delivery disabled. Keep the raw logs local. The links above point to reproducible scenarios.

- Two Chrome walkthroughs used nickname entry, Hasp-funded HUSD, the host display, manual venue code and the released receipt. The second also recovered the ticket from My tickets. The page now returns to the top after a state change.
- Checked the directory, My tickets, sign-in, widget, reservation and released receipt at 360, 390, 768 and 1280 CSS pixels. No horizontal document overflow observed. The final widget, sign-in, event and receipt pass used reduced motion.
- With demo authentication disabled, a local SMTP inbox received the sign-in code. Verified the account cookie, reservation, owned ticket, dashboard, preference update, seat cancellation and logout.
- Run `HASP_CHECKIN=staff node tests/e2e/seat-recovery.mjs` against the isolated API to check staff handoff. The real HUSD batch released the replacement ticket and the host report counted one recovered guest. Failed items remain in memory until retry or tab closure. No physical camera was involved.
- The route inventory test checks classification only. It does not establish authorisation across two organisations or deployed cookie behaviour.
- In Chrome, created a real wallet payment request, left it unpaid, selected Hasp test funds and cancelled early. The expanded receipt showed the host and release timeline. This did not exercise an independent wallet.
