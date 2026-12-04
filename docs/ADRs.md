# Architecture Decision Records (Phase 0 — Gate G0)

Date: 2026-12-04  
Status: Locked after Phase 0 Spikes (`S1`–`S3`, `S6`–`S8`, `S10`)

---

## ADR-1: Fiber Version and Node Topology
- **Decision:** Pin **`nervosnetwork/fiber` `v0.11.0-rc2`** (`commit b6f722f`) and **`@nervosnetwork/fiber-js@0.11.0-rc2`**. Run **Topology 2** (`Attendee ↔ Hasp Hub ↔ Organiser/Settlement node`) with `CHANNEL_V2_REQUIRED`.
- **Evidence:** `S1` proved 1-hop and 2-hop payments succeed reliably (`fee: 0x0` 1-hop, `0.1%` 2-hop). `S6` revealed Fiber's pathfinder (`graph.rs`) drops routes when `0.95^pending_count < 0.01` (~30 concurrent holds on a shared 2-hop path), whereas per-attendee channels (`attendee ↔ hub`) plus sharded `hub ↔ organiser` channels scale cleanly.
- **Consequence:** Every `new_invoice` call must pass `hash_algorithm: "sha256"` and `allow_mpp: false` explicitly (`fnn` defaults to `ckb_hash` otherwise).

## ADR-2: Hold-Duration Limits and Lock Modes
- **Decision:** Default to **Confirm-to-lock** (lock window opens **24–36h** before event start; `final_expiry_delta = eventEnd + grace + safetyMargin`, clamped to `[160 min, 7 days]`). Enable **"Lock at RSVP"** only for events within **7 days** of registration.
- **Evidence:** `S3` proved `new_invoice` accepts `9,600,000 ms` (160m) to `1,209,600,000 ms` (14d), while 2-hop `send_payment` with default `tlc_expiry_limit` succeeds up to **7 days (`168h`)** and fails at **14 days (`336h`)** once per-hop `4h` `tlc_expiry_delta` is added. Live `16h` and `36h` holds are running to verify automatic expiry refund.

## ADR-3: Wallet Paths (A / B / C) and Fallbacks
- **Decision:** Support all three attendee wallet paths:
  - **Path A:** Built-in browser WASM node (`@nervosnetwork/fiber-js@0.11.0-rc2`) with IndexedDB persistence + WSS connection to Hasp Hub (COOP/COEP headers scoped strictly to WASM routes).
  - **Path B:** Standard hold invoice string / QR payable from any external Fiber wallet (`S5`).
  - **Path C:** One-click Judge Sandbox funded attendee node (`hasp-fnn-attendee` / sandbox service) so judges never face cold-start faucet waits (`S10` measured ~70–90s channel confirmation).
- **Fallback:** If `S4` shows mobile WASM startup or Safari persistence issues, Path B + Path C become primary on mobile while keeping Path A opt-in.

## ADR-4: Organiser Settlement and Payout Architecture
- **Decision:** Use **Hasp-hosted Organiser/Settlement `fnn` node** connected to Hasp Hub (`S8` proved reverse `organiser → hub → attendee` payout succeeds for `0.1%` fee). Do **not** adopt Hosted LSP tenant mode for the hackathon MVP.
- **Evidence:** `docs/lsp.md` and `invoice.rs` show Hosted LSP tenants still trust the LSP with protocol keys and buffered upstream TLCs, require external channel signing flows, and forbid MPP—adding complexity without removing trust. Hasp keeps an explicit Postgres payout ledger (`payouts`) and clear trust disclosure (`DOC-02`), with Hosted LSP / organiser-owned nodes on the post-hackathon roadmap.

## ADR-5: Release Mechanism (`cancel_invoice` vs Refund Fallback)
- **Decision:** Use **`cancel_invoice` on `Received` hold invoices** as the primary release mechanism. Keep `ENG-07` (settle + refund-by-payment) disabled behind a feature flag for emergency recovery only (e.g., late manual override after a hold was already settled).
- **Evidence:** `S2` achieved **30/30 (100%)** exact, zero-fee balance restorations across 15× 1-hop (`p50=170.8ms`, `p95=201.5ms`) and 15× 2-hop (`p50=188.6ms`, `p95=333.7ms`) holds. `S7` proved `cancel_invoice` and `settle_invoice` both survive `SIGKILL` restarts, and revealed `get_invoice` transitions to `Paid` asynchronously (~100ms–1s) after `settle_invoice`.
