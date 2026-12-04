# Hasp

> **Lock your spot. Get it back when you show up.**
> Refundable commitment deposits for events, programmes, and appointments built on Nervos Fiber Network hold invoices.

## Repository Structure

```text
hasp/
  AGENTS.md              # Engineering & Fiber testing rules
  README.md
  docs/                  # Research, ADRs, trust model, field report, runbooks
  apps/web/              # Next.js PWA (attendee, organiser, admin)
  apps/api/              # API + worker + scheduler
  packages/engine/       # Pure commitment state machine & Fiber adapter
  packages/fiber-client/ # Typed JSON-RPC client for fnn with evidence logging
  packages/ui/           # Design tokens & shared components
  infra/                 # Docker Compose, fnn node configs, Caddy, scripts
  evidence/              # Raw timing logs & spike reports for the Field Report
  tests/e2e/             # End-to-end scenario and Playwright suites
```

## Quick Start (Phase 0 Testnet Spikes)

See `infra/` and `evidence/SPIKES.md` for running the 3-node Fiber testnet harness (`fnn` `v0.11.0-rc2`).
