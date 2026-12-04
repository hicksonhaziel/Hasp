# Phase 0 Spike Results (`S1`–`S10`)

Every row is populated strictly from real `fnn` testnet runs and raw JSONL evidence logs under `evidence/raw/`.

| ID | Question | Method | Result | Numbers | Decision |
|---|---|---|---|---|---|
| S1 | Target Fiber version, channel open, 1-hop & 2-hop payment, `allow_mpp: false` | Pending | Pending | - | - |
| S2 | `cancel_invoice` on `Received` hold (30x, 1-hop & 2-hop), latency & fee | Pending | Pending | - | - |
| S3 | Hold-duration limits (16h..14d), per-hop defaults, 16h & 36h expiry refund | Probed `new_invoice` on `fnn v0.11.0-rc2` (`commit b6f722f`); live expiry test awaiting node funding | `new_invoice` bounds verified (partial) | Min `final_expiry_delta`: `9,600,000 ms` (160m / 2h40m, despite doc claiming 16h). Max: `1,209,600,000 ms` (14d). `node_info.tlc_expiry_delta = 0xdbba00` (4h). 4h–14d accepted at `new_invoice` | Test `send_payment` `tlc_expiry_limit` and run 16h/36h expiry once funded |
| S4 | Browser WASM node (`fiber-js`), WSS hub connection, passkey, reload persistence | Pending | Pending | - | - |
| S5 | External Fiber wallet paying Hasp hold invoice | Pending | Pending | - | - |
| S6 | Concurrent holds capacity (ramp to 100–125 TLCs) | Pending | Pending | - | - |
| S7 | Restart & reconnect survival (`kill -9` mid-hold) | Pending | Pending | - | - |
| S8 | Organiser settlement & payout architecture / Hosted LSP feasibility | Pending | Pending | - | - |
| S9 | RUSD (UDT) hold invoice parity with CKB | Pending | Pending | - | - |
| S10 | First-time onboarding cost (time, CKB cells, confirmations) | Pending | Pending | - | - |
