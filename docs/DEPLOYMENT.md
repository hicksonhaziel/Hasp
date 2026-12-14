# Hosted HUSD testnet rehearsal

## Prepare the environment

Use a dedicated PostgreSQL database, an encrypted backup and a private persistent volume for HASP_EVIDENCE_DIR. Keep raw traces out of public assets. Keep all three Fiber RPC services on a private network. Verify connectivity and HUSD liquidity with the operator before allowing registrations. Supply the corresponding FIBER_*_AUTH_TOKEN through the API secret store if a node requires it.

Use Node 22 and pnpm 9.15.0. Inject settings from the hosting provider, starting with the names in `.env.example`. Keep API secrets out of the web build.

- Set HASP_HOSTED=true and NODE_ENV=production for the API. Disable development routes, sandbox sign-in, sandbox payments and refund fallback. Run one API instance with its scheduler.
- Set HASP_PAYOUT_LIMIT_HUSD to the operator-approved whole HUSD limit. The rolling 24-hour budget covers each organisation across events and counts outstanding reservations even if older. Size workshop capacity and deposits accordingly. A full balance above the limit cannot be partially withdrawn. Sending a payout requires a sign-in within 15 minutes.
- With the supplied proxy, use one origin such as https://events.example.org for both PUBLIC_WEB_URL and NEXT_PUBLIC_API_URL. Omit trailing slashes. Set NEXT_PUBLIC_API_URL in the **web build environment** and the API environment. Rebuild after changing it.
- Generate independent, persistent values for HASP_PREIMAGE_KEY_HEX (32 random bytes as hex), HASP_SESSION_SECRET and HASP_CHECKIN_HMAC_SECRET (at least 32 characters each). Back up the matching key versions separately from the database. Preserve them through restarts and restores.
- Configure SMTP_URL and a verified SMTP_FROM. Leave Telegram disabled until the webhook secret and delivery are ready. Keep administrative access private. Verify the proxy, request limits, alert destination and log retention before sharing links.

## Build and start

Build in a clean workspace with development dependencies installed. Run the preflight with the API runtime environment before starting services.

```sh
pnpm install --frozen-lockfile
pnpm -r build
pnpm -r test
pnpm -r typecheck
NODE_ENV=production node infra/scripts/check-deployment.mjs
```

The check reports setting names only. It cannot establish network isolation, certificate validity, disk persistence or mail delivery. HASP_HOSTED=true repeats the checks before database migrations. Snapshot the database first. API startup applies pending migrations including 008 and 009.

Run `pnpm --filter @hasp/api start` and `pnpm --filter @hasp/web start` as separate services. Route HTTPS traffic to API port 4000 and web port 3000 by hostname. HOST defaults to loopback for the API. Use the appropriate private interface for container networking.

## Optional Linux host with one public address

The [service templates](../infra/host) assume systemd, Node 22 at /usr/bin/node and Caddy on the same machine. This is an optional deployment layout. No hosting account is required for local development.

1. Build a clean checkout at /srv/hasp using the final web origin. Use separate unprivileged system users named hasp-api and hasp-web with read access to the release. Keep credentials, raw traces and node state outside the checkout.
2. Put the API environment in /etc/hasp/api.env with root ownership and mode 0600. Use plain KEY=value assignments. The API unit forces loopback, hosted checks and /var/lib/hasp/evidence. Give only the API private access to PostgreSQL and the existing Fiber nodes. A remote host needs private connectivity to those nodes. Localhost on that host cannot reach the developer laptop.
3. Verify both units with `systemd-analyze verify infra/host/hasp-*.service`. Install them in /etc/systemd/system, reload systemd and enable hasp-api and hasp-web. Verify /health locally before opening traffic.
4. Use [Caddyfile](../infra/host/Caddyfile) on a dedicated host. Set HASP_DOMAIN in the Caddy service environment to the bare DNS name. Point its IPv4 record to the host. Validate before reload. Expose only the HTTPS service and its certificate challenge port to visitors. Keep management access private. The proxy blocks admin paths and forwards guest and host requests on the same origin. Enable HASP_LOOPBACK_PROXY only with the local proxy and loopback API.
5. Test sign-in and QR release with the final URL. A local proxy test verified certificate trust with a temporary local CA, organiser and status routing, and an unavailable admin overview. It did not exercise public DNS, public certificates, external mail or the installed service users.

## Release gates

1. Check API `/health`, cold start and restart. Verify that demo routes are disabled and the API accepts the intended browser origin.
2. Confirm email delivery, sign-in, cookie persistence, logout and role changes on the deployed site. Check a separate guest account and a physical phone camera.
3. Verify an independent HUSD testnet wallet can pay and receive a release before advertising self-service payments. The local rehearsal uses a Hasp-operated payer. Keep the public demo closed if the wallet path is unavailable.
4. Reconcile after check-in and no-show settlement. Record deployment and node versions, outstanding holds and payout status. Review [local evidence](QA.md) separately.

## Recovery

Pause new deposits on a mismatch. Keep release monitoring available. Preserve the original payment hashes, database and keys. Reconcile uncertain transfers before any retry. Review partially distributed batches and interrupted notification jobs manually. Restore into an isolated database with matching keys and compare against live node state before switching traffic. Never point two schedulers at different copies of the same obligations.

Use `HASP_RESTORE_CHECK=true node tests/e2e/api-recovery.mjs` on the local rehearsal stack. The older crash-recovery script stops shared nodes and must stay off the preview stack.
