# Hasp wallet · Fiber testnet

RSVP with a verified account on a public HUSD workshop. Stay on the canonical www.hasp.lol origin. The ticket loads as a new document so it can use cross-origin isolation without interfering with Google sign-in on the event page. Approve wallet creation separately from the deposit.

* The browser creates separate Fiber and CKB keys, encrypts them with AES-GCM using a key derived locally from the WebAuthn PRF extension and HKDF-SHA256 and stores the envelope locally. New wallets require a PRF-capable passkey. Existing wallets keep their original passphrase until their owner opts into re-encryption. QR and invoice payments never require a Hasp wallet. The encrypted key download excludes live Fiber channel state. Keep the original browser data. Never restore an old database as a live channel or use private browsing for a deposit.
* A Web Lock serializes access to the local Fiber node. The HTTPS tunnel accepts WebSocket upgrades at its root for the P2P port only. The browser checks the hub public key. A hub identity or tunnel change requires updating the pinned multiaddress.
* The API checks ticket ownership, HUSD eligibility, the connected peer, the rolling 24-hour account limit and the operator grant budget. A grant covers one asset per account per rolling day. Each supplies 600 test CKB for channel setup and, for token channels, 10 units of the event token. HUSD is minted. SUSD and RUSD require existing issuer reserves. Native CKB uses a 250 CKB channel. Set HASP_WALLET_GRANTS on the live API only. Unset disables new grants. The issuer key stays server-side. A recorded hash with no confirmed transaction requires operator reconciliation before any replacement funding.
* First use opens an independent public HUSD channel. The wallet and external QR use the same organiser hold invoice. The browser asks for the current hub to organiser outpoint, fee and expiry delta. Fiber 0.11.0-rc2 requires the invoice routing feature for hop hints. The organiser invoice status and engine determine the ticket status. Browser telemetry is self-reported and cannot change commitment state.
* Leave the tab online through resolution. If interrupted, return on this device and unlock. An offline browser may see an older balance until its node reconnects. This is testnet software. Do not use it to store real assets.

The paired rehearsal keeps its own API and test payer. No browser grant is made for paired demo tickets. External Fiber payment remains available separately.

## Hosted database cutover

Use a fresh Hasp project with verified TLS and a session connection. Stop both Hasp APIs before running infra/scripts/copy-to-supabase.mjs with HASP_SUPABASE_URL in the secret environment. The script keeps a private local backup, copies only the two Hasp application schemas and checks row counts inside the restore transaction. It refuses existing schemas. Provision separate database logins with ownership of their respective schema and tables, set each search path and verify current_schema() for both through the pooler. Change the private service environment files, then restart both APIs. Check a ticket, event artwork and authentication before stopping hasp-postgres. Never route production traffic to both databases at once.

## Deposit currencies

The browser wallet selects its channel from the event asset. External wallets can use the same invoice independently. RUSD needs both reserve tokens and an incoming organiser channel. A layer-one token balance must first be made spendable in a channel with an available route to the organiser. RUSD invoice support alone does not provide that route. The organiser needs inbound RUSD liquidity.

SUSD uses eight decimals and the Pudge xUDT script from the [Sapa USD token registry](https://susd.truthixify.dev/api/token.json). The [faucet](https://susd.truthixify.dev/) issues on-chain cells. The [liquidity hub](https://susd.truthixify.dev/hub) describes the public peer requirements. Currency badges are Hasp illustrations.

Hosts can leave the seat limit blank. The API stores NULL, admits each valid registration without a capacity check, and suppresses waitlist counts. A positive seat limit keeps the existing queue and promotion rules.
