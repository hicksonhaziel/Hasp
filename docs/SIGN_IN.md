# Accounts and sign-in

Guests can read the invitation and choose a ticket name before authentication. Google and email codes verify the account before a public RSVP. [Organisers](https://www.hasp.lol/organiser/login) can also sign in with JoyID. Roles come from organisation membership.

| Method | Setup | Verification |
|---|---|---|
| Email | Set the verified sender in `SMTP_FROM` and an authenticated, URL-encoded `SMTP_URL`. The hosted sender is hello@hasp.lol. | A six-digit code expires in ten minutes. The service stores a hash and redacts the notification body. The Railway Resend path uses HTTPS with the Resend SMTP credential. Local SMTP uses Nodemailer. |
| Google | Set the web application's `GOOGLE_CLIENT_ID`. Add the exact web origin including `https://www.hasp.lol` and any intended development origin in [Google Auth Platform](https://console.cloud.google.com/auth/clients). | The API checks the signed token, audience, issuer, expiry, verified email and nonce. Use an email code if the account is ineligible. No browser client secret is needed. |
| JoyID | Approve the one-time Hasp sign-in message. | The server verifies the challenge signature and credential. Connecting a wallet or signing a login message cannot pay an invoice. |

**Keep your existing dashboard.** If you already signed in by Google or email, choose Link CKB wallet from that account. Signing in first with an unknown wallet creates a separate identity. Linking does not grant membership or change payouts. The login credential and the testnet browser payment wallet are separate.

For a new Resend account without verified DNS, use the provider's test sender and restrict `RESEND_TEST_RECIPIENT` to the owner. The live domain already has a verified sender. A hosted code was accepted and marked delivered after the Railway migration. Check additional inbox providers separately.

After changing settings, verify sign-in, reload, logout, session expiration and organisation switching. Confirm an old challenge fails on replay. Keep session cookies, Google tokens, codes and staff links out of screenshots and support reports.

[Provider verification](../apps/api/src/identity.ts) · [Session handling](../apps/api/src/auth.ts) · [Delivery](../apps/api/src/mailer.ts)
