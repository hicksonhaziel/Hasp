# Private phone rehearsal

Keep the laptop awake, PostgreSQL, the three Fiber nodes and the tunnel online. Use sample names only. The production alias hosts a temporary test frontend. This is separate from the local recording event.

1. On the laptop open http://127.0.0.1:4178/ and scan the single-use QR using the phone camera. Keep the same browser open. The invitation grants access to one reservation for 12 hours. Reload the laptop page for another tester.
2. Choose a nickname and continue. Use demo funds for the first pass. Once the phone has a ticket, open the venue screen on the laptop and choose **Scan the venue code** in Hasp. Allow camera access. Confirm the receipt.
3. For a separate wallet run, use a new pairing in another browser. Choose **Use my Fiber wallet**. Only proceed if the wallet supports Fiber testnet hold invoices and the exact [HUSD asset](../packages/engine/src/udt.ts), and has a funded route. Match the 2 HUSD amount. Never use real funds or retry an uncertain payment. Retain the ticket until the hold is released. Record the phone model, browser, wallet version and outcome without recording private codes.

## Operator notes

The Next.js project root is apps/web. Build @hasp/ui before the web app. Set NEXT_PUBLIC_API_URL to same-origin and HASP_API_ORIGIN to the HTTPS origin returned by [srv.us](https://docs.srv.us/). The dedicated local key and tunnel number 1 determine the address. Ordinary reconnects keep the same URL. A replacement key requires updating the origin and rebuilding.

The [Linux user services](../infra/host/phone/) assume the repository lives in ~/Hasp. Install all five unit files under ~/.config/systemd/user and run systemctl --user daemon-reload. The API expects persistent keys in ~/.local/state/hasp-phone/env. The tunnel expects a dedicated Ed25519 tunnel_key and pinned known_hosts in that private directory. Never commit these files. After configuring the API and workshop below, enable the units with `systemctl --user enable --now hasp-phone-{api,gateway,tunnel}.service hasp-organiser-{api,gateway}.service`. Use a single API scheduler for this schema.

Check status with `systemctl --user status hasp-phone-{api,gateway,tunnel}`. Stop public access with `systemctl --user stop hasp-phone-tunnel`. Keep the laptop awake, signed in and connected with Docker running. This is a third-party TLS relay for synthetic testing only. A stable address does not guarantee uptime. The local QR interface remains private.

Run the API on 127.0.0.1:4180 with a dedicated local PostgreSQL schema, isolated persistent keys and local demo flags. Disable all external delivery. Keep its origin equal to the Vercel alias. Use a separate schema from the preview. Keep port 4180 private.

Run `HASP_PHONE=true node infra/scripts/workshop.mjs` with a future UTC start as the argument, saving the printed slug to ~/.local/state/hasp-phone/slug. Run `node infra/scripts/phone.mjs` with PUBLIC_WEB_URL set to the Vercel alias. The gateway requires qrencode. Follow the [organiser setup](SIGN_IN.md). Tunnel only 127.0.0.1:4182. This forwards paired workshop requests to the guest gateway on 4179. The separate 4178 interface is laptop-only. Never tunnel an unrestricted demo API or node RPC. The gateway keeps session bindings in memory. Finish open holds before stopping or restarting it. On interruption the operator must reconcile using the isolated API and its original keys.

The deployed Chrome rehearsal used a Hasp-operated testnet payer and manual venue code entry. It confirmed an RSVP, hold, check-in and receipt. This does not establish physical camera or independent wallet compatibility.

Run `node tests/e2e/wallet-invoice.mjs` after the local build. The test reads the invoice presented to the guest, decodes it on the payer node, checks the network, payment hash and amount, and asks Fiber for a dry route. The rehearsal found a route and closed the unpaid request. The payer is the existing local fnn node. A separate wallet app remains unverified.
