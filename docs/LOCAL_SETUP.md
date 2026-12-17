# Local setup

Use a clean clone, Node 22, pnpm 9.15.0, Docker Compose and PostgreSQL 16. The repository root is the working directory. Do not reuse the retired directories from the Railway migration. Never copy live keys or channel databases into a development environment.

## Build and inspect

~~~sh
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test
node evidence/verify.mjs
~~~

CI runs a production dependency audit and the offline evidence check. Unit tests can run without a funded channel. To check public chain records, add `--chain` to the last command.

## Create a local environment

~~~sh
node scripts/init-local.mjs
docker compose --env-file .env -f infra/docker-compose.yml up -d --wait postgres
~~~

The initializer creates a private root `.env` from the example. It generates independent preimage, session, check-in and node secrets, and writes the same random database password to `POSTGRES_PASSWORD` and `DATABASE_URL`. The explicit `--env-file` lets Compose see the root settings.

**Existing installation?** The initializer leaves your file unchanged. Check that the database credentials match the existing PostgreSQL volume. Keep all keys stable across restarts. For a fresh manual setup, generate a separate value for each missing secret with `openssl rand -hex 32`. Check the database name and address before starting the API, which applies migrations automatically.

Set `PUBLIC_WEB_URL=http://localhost:3000` and use the default web API origin `http://localhost:4000`. The browser reads public settings at build time. Set overrides in the web build environment. Keep credentials out of `NEXT_PUBLIC_*`. Configure [email or Google](SIGN_IN.md) for a regular account.

~~~sh
pnpm --filter @hasp/api start
# In a second terminal
pnpm --filter @hasp/web start
~~~

Use [the app](http://localhost:3000) and [API status](http://localhost:4000/api/status). Use the same hostname for cookies. A degraded node check is expected before the payment services are available.

## Isolated PostgreSQL

For a fresh checkout on Linux with an existing Hasp Compose installation, leave its volumes and containers alone. With the initializer defaults, a free port 5433 and Bash, substitute this disposable database for the Compose PostgreSQL command. It disappears when stopped.

~~~bash
docker run -d --rm --name hasp-quest-db --env-file <(grep '^POSTGRES_PASSWORD=' .env) \
  -e POSTGRES_USER=hasp -e POSTGRES_DB=hasp -p 127.0.0.1:5433:5432 postgres:16-alpine
docker exec hasp-quest-db pg_isready -U hasp
~~~

Wait for “accepting connections” before starting the API. Use this only for payment-free testing. After stopping both apps, run `docker stop hasp-quest-db`. For a local mail catcher, set `SMTP_URL` to its loopback SMTP address, use a local sender and synthetic addresses ending in `@example.test`. The delivery filter blocks `@example.invalid`.

## Add real testnet payments

1. Set a private `FIBER_SECRET_KEY_PASSWORD` in the Compose environment before first launch. Use only a new test installation. Check that the ports and network in [Compose](../infra/docker-compose.yml) are free.
2. Run `docker compose --env-file .env -f infra/docker-compose.yml up -d fnn-hub fnn-organiser fnn-attendee`. The [configuration files](../infra/configs) select testnet. Only P2P traffic should cross a host boundary. Keep RPC private.
3. Fund new node addresses with test CKB for fees and capacity. Supply HUSD matching the [issuer script](../packages/engine/src/udt.ts) for the HUSD route. A new issuer key cannot mint the existing issuer's token. Check both channel directions and confirm ChannelReady before booking. A clean install cannot reproduce the hosted liquidity automatically.
4. For a separate browser deployment, configure the HTTPS gateway origin and update both the hub public key and peer ID in [the wallet client](../apps/web/src/lib/hasp-wallet.ts). Verify the pinned identity against your hub. The included identity belongs to the hosted rehearsal. Do not send local test traffic to that hub.
5. For local synthetic onboarding only, set `ENABLE_DEV_ROUTES`, `ENABLE_SANDBOX_AUTH` and `ENABLE_SANDBOX` to true on loopback, with outbound notifications off. Use an isolated test database and the [QA scenarios](QA.md). The sandbox payer moves actual testnet tokens.

When testing ends, resolve outstanding holds and stop the local services gracefully. Keep the latest channel data together with its signing keys. Do not delete or roll back an active node to reset a test.
