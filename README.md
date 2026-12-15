# Hasp
**Lock your spot. Get it back when you show up.**

A free workshop fills up. One guest cancels early. Hasp cancels their conditional Fiber payment and promotes the next guest. The organiser can see whether the replacement actually arrives.

[Hosted test site](https://hasp-workshops.vercel.app/) · [Judging guide and limits](docs/JUDGING_REVIEW.md) · [Walk through the one-seat workshop](docs/JUDGE_WALKTHROUGH.md) · [Run the verification checks](docs/QA.md)

## What works locally
[Local test results](docs/QA.md) cover a real Fiber testnet release, no-show settlement and [one-seat handoff](tests/e2e/seat-recovery.mjs). HUSD is a simulated testnet asset. The demo node is operated by Hasp. Native CKB was unavailable on the tested route. No public pilot or production deployment is claimed.

## Developer setup
Use Node 22 and pnpm 9.15.0. Configure local environment variables from `.env.example` and keep secrets outside version control. Supply PostgreSQL and three configured Fiber testnet nodes with a funded HUSD route. The compose file alone does not fund channels. Use the same hostname for web and API cookies. Set PUBLIC_WEB_URL to the browser origin and NEXT_PUBLIC_API_URL to the API origin before building. See [sign-in setup](docs/SIGN_IN.md) for Google and SMTP. The web service expects browser settings in the web environment. Keep API credentials server-side.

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

These scenarios create events and move testnet tokens. Phase 2 and 3 passed with current account roles on the local HUSD stack. After building, run `node tests/e2e/phase2-full.mjs` and `node tests/e2e/phase3-full.mjs` sequentially. Each uses a fresh local schema.

[Hosted deployment and recovery](docs/DEPLOYMENT.md) · [Trust model](docs/TRUST_AND_TERMS.md) · [Release checks](docs/HARDENING_STATUS.md) · [Research and distribution](docs/MARKET_AND_GTM.md) · [Pilot worksheet](docs/PILOT_KIT.md) · [Fiber measurements](evidence/SPIKES.md) · [Credits](docs/CREDITS.md)
