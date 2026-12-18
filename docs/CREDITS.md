# Third-Party Credits & Attributions

All third-party libraries, tools, and reference examples used in Hasp are attributed here:

- **Nervos Fiber Network (`fnn`)** (`nervosnetwork/fiber`, MIT): Core Fiber Network node binary and RPC/LSP runtime (`v0.11.0-rc2`).
- **`@nervosnetwork/fiber-js`** (MIT): Official Fiber WASM browser node and TypeScript SDK.
- **CKB Testnet (Pudge) scripts & RUSD UDT** (`nervosnetwork/fiber-scripts`): Testnet FundingLock, CommitmentLock, and RUSD UDT script parameters from `config/testnet/config.yml`.
- **Phosphor Icons** (`@phosphor-icons/react`, MIT): Duotone UI icon family paired with custom Hasp geometric SVGs.
- **jsQR** (`cozmo/jsQR`, Apache-2.0): Client-side decoding of camera frames for guest and staff scans.
- **Nodemailer** (`nodemailer`, MIT): SMTP email and `.ics` calendar invite transport.
- **Fontsource Fonts** (`@fontsource/alata`, `@fontsource/instrument-sans`, `@fontsource/red-hat-mono`, SIL OFL 1.1): Self-hosted brand typography (`5.3.0`) bundled cleanly for offline and COOP/COEP-isolated routes.
- **Framer Motion** (`framer-motion`, MIT): Fluid spring physics, shared layout transitions, and reduced-motion-safe React animations.
- **Vercel Web Analytics** (`@vercel/analytics`, MIT) counts site visits and pageviews. Hasp removes query strings, fragments and individual ticket IDs from pageview URLs.
- **Nervos CCC SDK** (`@ckb-ccc/core`, MIT): Official CKB JavaScript/TypeScript SDK used for Pudge testnet `HUSD` simulated stablecoin xUDT issuance per `docs.nervos.org/docs/dapp/create-token`.

- **sharp** (Apache-2.0, 0.35.5) and **libvips** (LGPL-2.1-or-later) handle uploaded image decoding, resizing and conversion to WebP.
- **Playwright** (Apache-2.0, 1.62.1) drives the optional Chrome door rehearsal from the external test runner.
- **Caddy** (Apache-2.0, 2.10.2 in the local rehearsal) provides the optional HTTPS reverse proxy.
- JoyID common 0.2.2 and CKB SDK 1.1.4 provide wallet authentication and credential verification. jose 6.1.3 verifies Google ID tokens against Google’s signing keys.
