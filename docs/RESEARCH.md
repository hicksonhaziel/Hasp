# Phase 0 Research Notes (`A-06` / `D12`)

> Historical protocol notes. The hosted LSP described below was researched. Hasp deploys standalone nodes. See [current architecture](ARCHITECTURE.md).

**Date:** 2026-12-04  
**Target Fiber Release Checked:** `nervosnetwork/fiber` `v0.11.0-rc2` (published `2026-12-02T05:23:42Z`), latest stable `v0.10.1` (`2026-11-13`).  
**Target WASM SDK:** `@nervosnetwork/fiber-js@0.11.0-rc2` (published on npm alongside `v0.11.0-rc1`, `v0.10.1`, etc.).

## 1. Key Findings from `v0.11.0-rc2` Source & Release Notes

1. **V2 Channels Only (`CHANNEL_V2`):**
   - V1 channels and V1 wire messages are removed in `v0.11.0-rc2`.
   - `CHANNEL_V2` is required during `Init` handshake; V2 traffic remains wire-compatible with `v0.10.x` peers that support V2.
2. **Hosted LSP (`docs/lsp.md`):**
   - Runs one public trampoline node (`T`) alongside isolated `HostedTenantActor` runtimes in one process/store (`$BASE_DIR/lsp/tenants/<tenant-id>`).
   - Tenants are registered via `lsp_register_tenant` with a `RootSigner`-signed `TenantRegistryPayload` and receive a 30-day Biscuit token.
   - `TENANT_SCOPED_METHODS` includes `new_invoice`, `send_payment`, `get_invoice`, `get_payment`, `cancel_invoice`, `settle_invoice`, `list_channels`, external funding/signing methods, and tenant watchtower/subscription methods.
   - **Critical hold-invoice rule (`invoice.rs`):** Hosted tenants must supply `payment_hash` or `payment_preimage` from the client (`require_client_payment_lock = true`), and hosted tenant invoices **do not support MPP** (`allow_mpp == Some(true)` returns an error).
   - **Trust note in `docs/lsp.md`:** Even with external channel signing, the LSP holds the tenant's Fiber protocol identity key and upstream TLC during buffered delivery; it is not trustless.
3. **Hold Invoice Expiry Constants (`crates/fiber-lib/src/fiber/config.rs`):**
   - `DEFAULT_TLC_EXPIRY_DELTA = 4 * 60 * 60 * 1000` (4 hours, in ms).
   - `MAX_PAYMENT_TLC_EXPIRY_LIMIT = 14 * 24 * 60 * 60 * 1000` (14 days, in ms).
   - `MIN_TLC_EXPIRY_DELTA`: `DEFAULT_COMMITMENT_DELAY_EPOCHS * MILLI_SECONDS_PER_EPOCH * 2 / 3` (`1 * 2000 * 2 / 3` ms in config source; wait — note `MILLI_SECONDS_PER_EPOCH` is `2 * 1000` or check `fiber_types::DEFAULT_FINAL_TLC_EXPIRY_DELTA` at runtime in Spike S3!).
   - **Rule 10:** Do not rely solely on source constants—verify actual accepted/rejected `final_expiry_delta` values and `cancel_invoice` behaviour on `Received` holds in live Spikes S2 and S3.
4. **Browser WASM & WSS (`docs/fiber-node-wss.md` & `fiber-js`):**
   - Browsers cannot connect to raw TCP P2P (`8228`). The hub node needs a TLS reverse proxy (Nginx stream/HTTP or Caddy) converting `wss://` to TCP `8228`, plus `announced_addrs` containing the `/wss` multiaddr.
   - `fiber-js` WASM multi-threading uses `SharedArrayBuffer`, requiring `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on routes hosting the WASM node (keep scoped to wallet/node routes so external wallet pop-ups are not broken).
5. **Testnet Network Config (`config/testnet/config.yml`):**
   - `chain: testnet` (`Fibt` invoice currency).
   - `ckb.rpc_url`: `https://testnet.ckbapp.dev/`
   - Testnet `bootnode_addrs`:
     - `/ip4/54.179.226.154/tcp/8228/p2p/Qmes1EBD4yNo9Ywkfe6eRw9tG1nVNGLDmMud1xJMsoYFKy`
     - `/ip4/16.163.7.105/tcp/8228/p2p/QmdyQWjPtbK4NWWsvy8s69NGJaQULwgeQDT5ZpNDrTNaeV`
   - Testnet `RUSD` UDT script: `code_hash: 0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a`, `args: 0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b`.
