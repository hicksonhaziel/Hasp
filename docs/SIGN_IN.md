# Organiser sign-in for the laptop test site

Open [organiser sign-in](https://hasp-workshops.vercel.app/organiser/login) in a browser that allows popups. Use test accounts. The laptop and third-party TLS relay are part of the trust boundary. Keep real funds and sensitive guest information off this site.

## Resend codes

The laptop uses a sending-only key in the private organiser environment. Use `SMTP_URL=smtps://resend:API_KEY@smtp.resend.com:465`. With `SMTP_FROM="Hasp <onboarding@resend.dev>"`, set `RESEND_TEST_RECIPIENT` to the Resend account email. Codes to other addresses are blocked. Visitors can use Google at RSVP or when opening My Tickets.

After verifying a sending domain in Resend, change `SMTP_FROM` to a sender on that domain and remove `RESEND_TEST_RECIPIENT`. Restart the organiser API. No frontend rebuild is required. Request a fresh code from a second test inbox and confirm delivery and sign-in.

## Guided setup for Gmail

Run `python3 infra/scripts/setup-organiser.py` in the repository on the configured laptop. Enter a Google Web client ID and a personal Gmail sender. Press Enter at either prompt to leave that provider unchanged. Use a dedicated test Gmail account with [2-Step Verification](https://myaccount.google.com/signinoptions/two-step-verification) and generate a [Google app password](https://myaccount.google.com/apppasswords) named Hasp. Paste it only at the hidden password prompt.

The helper checks SMTP authentication without sending mail, saves private settings and restarts only the organiser API behind Vercel. An SMTP failure leaves both settings unchanged. Verify each provider in the live browser. Localhost uses separate development settings.

## Provider setup

Edit `~/.local/state/hasp-phone/organiser.env` on the laptop. Keep this file private with mode 600. Restart with `systemctl --user restart hasp-organiser-api` after changes. Refresh sign-in. The frontend reads availability from the API at runtime.

* Set `GOOGLE_CLIENT_ID` to a Web application OAuth client ID from [Google Auth Platform](https://console.cloud.google.com/auth/clients). Authorize the JavaScript origins `https://hasp-workshops.vercel.app`, `http://localhost` and `http://localhost:3000`. Add testers if the OAuth app is in testing. No client secret is needed. The API checks the signed token, audience, issuer, expiry and one-time nonce. Use Gmail or a verified Workspace account. Other addresses require an email code.
* Set `SMTP_URL` to the provider's authenticated SMTP URL, such as `smtps://USER:PASSWORD@HOST:465`, with URL-encoded credentials. Set `SMTP_FROM` to an approved sender. A six-digit code expires after ten minutes. Requesting another replaces the previous code. Verify actual delivery before inviting others.
* JoyID requires no Hasp client key. Approve only the Hasp sign-in message. A wallet-first login creates a separate account. To keep existing events, sign in by email or Google first and choose **Link CKB wallet** in your organiser profile. Linking requires a recent session and cannot move a wallet from another account. It never changes roles or payout details. The wallet identity uses JoyID mainnet credentials. Event payments remain on Fiber testnet.

Local development on port 4000 reads the project environment separately. Never copy the public test site's session or payment keys into development.

## Operator checklist

For a new installation create PostgreSQL schema `hasp_organiser_live` in the local Hasp database. Store independent random 32-byte hex values for `HASP_SESSION_SECRET`, `HASP_CHECKIN_HMAC_SECRET` and `HASP_PREIMAGE_KEY_HEX` in `~/.local/state/hasp-phone/host-keys` with mode 600. Preserve the keys and schema across restarts. Build the API before enabling the [phone services](PHONE_TEST.md).

Port 4182 accepts selected routes for the organiser API on 4181 and the paired workshop gateway on 4179. Admin, sandbox login and payout writes remain blocked. Keep both underlying APIs loopback-only. The deployed test accounts are separate from the development and phone databases.

Run `node tests/e2e/organiser-gateway.mjs` with the services up. For each configured provider, sign in, refresh, then sign out and check that the dashboard requests sign-in again. Verify that a linked wallet returns to the same organisation. Never paste credentials or session cookies into a report.
