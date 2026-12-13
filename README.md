# Hasp
**Lock your spot. Get it back when you show up.**

A free workshop fills up. One guest cancels early. Hasp cancels their conditional Fiber payment and promotes the next guest. The organiser can see whether the replacement actually arrives.

## What works locally
[December 13 results](docs/QA.md) cover a real Fiber testnet release, no-show settlement and [one-seat handoff](evidence/raw/seat-recovery.json). HUSD is a simulated testnet asset. The demo node is operated by Hasp. Native CKB was unavailable on the tested route. No public pilot or production deployment is claimed.

## Developer setup
Use Node 22 and pnpm 9.15.0. Configure local environment variables from `.env.example` and keep secrets outside version control. Supply PostgreSQL and three configured Fiber testnet nodes with a funded HUSD route. The compose file alone does not fund channels. Use the same hostname for web and API cookies. Set PUBLIC_WEB_URL to the browser origin and NEXT_PUBLIC_API_URL to the API origin before building. Configure SMTP for email sign-in.

```sh
pnpm install --frozen-lockfile
pnpm -r build
pnpm test
pnpm -r typecheck
pnpm --filter @hasp/api start
# In another terminal
pnpm --filter @hasp/web start
```

The API applies migrations at startup. Use a dedicated development database. For local synthetic scenarios only, start the API on loopback with ENABLE_DEV_ROUTES, ENABLE_SANDBOX_AUTH and ENABLE_SANDBOX set to true. Disable outbound mail and messaging. Never use these development authentication settings on shared deployments.

```sh
HASP_SCENARIO_ASSET=HUSD HASP_SCENARIO_FILE=e2e-dec13-husd.json node tests/e2e/walking-skeleton.mjs
node tests/e2e/seat-recovery.mjs
node tests/e2e/attendance.mjs
```

These scenarios create events and move testnet tokens. Older Phase 2 and 3 scripts need revalidation against the revised access rules. [Trust model](docs/TRUST_AND_TERMS.md) · [Release checks](docs/HARDENING_STATUS.md) · [Research and distribution](docs/MARKET_AND_GTM.md) · [Pilot worksheet](docs/PILOT_KIT.md) · [Fiber measurements](evidence/SPIKES.md) · [Credits](docs/CREDITS.md)
