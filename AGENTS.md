# AGENTS.md — Hasp Engineering Rules

Every contributor and coding agent working in this repository must follow these rules:

1. **Never mock payments.** Money-path code runs against real Fiber testnet nodes. Unit tests may use a fake adapter for pure state-machine verification, but integration and E2E suites must hit real `fnn` testnet nodes.
2. **Every Fiber RPC call is wrapped, timed, and logged** into `evidence/` (method, sanitized request, response, durationMs, nodeVersion). This feeds the public Fiber Field Report. **Never log preimages, secret keys, or auth tokens.**
3. **State changes only through the engine.** The UI and API never write commitment state directly; all transitions go through `packages/engine`.
4. **Idempotency everywhere.** Every state transition and RPC retry must be safe to repeat.
5. **Small PRs / commits**, each linked to a feature ID or Phase task, with tests and a brief risk note.
6. **Definition of Done:** acceptance criteria met, unit and integration tests pass, E2E scenario passes on testnet, no secrets in code, docs updated, mobile viewport checked, error states present.
7. **Secrets** only through environment variables and a secret store. `.env.example` is committed; `.env` is never committed.
8. **Dependency discipline:** pinned versions, lockfile committed, no unvetted packages. Attribute any third-party code in `docs/CREDITS.md`.
9. **Copy and claims:** any statistic in the UI or docs must come from the verified claims register.
10. **When unsure about Fiber behaviour: test it and record it**, do not guess.
11. **Design system, fonts, and icons:** use our brand palette (`apps/web/public/brand/palette.json`: `#D4EAFF`, `#C5E4FF`, `#C9D5FF`, `#D7B2FF`, `#C997FA`; mark `#D4ECFF`/`#9EB3F7`/`#D99BFF`; dark `#11131A`/`#171A21`, light `#F6F9FF`) and assets in `apps/web/public/` (`HaspMarkA` `locked`/`released`). Typography must use **`Schibsted Grotesk`** (UI/display, optional **`Bricolage Grotesque`** for hero titles) and **`Martian Mono`** (amounts/hashes/timers) — **never** Inter, Roboto, Poppins, Space Grotesk, or JetBrains Mono. Icons must use **`@phosphor-icons/react` (`weight="duotone"`)** plus custom Hasp geometric SVGs — **never** `lucide-react`, Heroicons, or Tabler Icons.
