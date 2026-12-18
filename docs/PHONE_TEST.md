# Physical phone and external wallet checklist

The public path uses [www.hasp.lol](https://www.hasp.lol/) over HTTPS. No laptop tunnel or pairing code is required for a public invitation. Use separate guest and host browser profiles and test details. The private phone rehearsal is a different, isolated service.

## Guest phone

1. Open a current invitation as a signed-out guest. Confirm name entry, sign-in and a return to the same reservation. Check the flyer, amount, policy and deadline at a narrow width.
2. Choose a supported passkey device in a normal browser profile. Check that cancelling the prompt leaves the external invoice available. Keep the same origin and device for the channel.
3. Confirm a funded testnet deposit once. Record time spent on wallet setup separately from time waiting for the hold. Refresh the ticket and check the host sees the same state.
4. Display the host venue QR on a second device. Test camera permission, refusal and manual entry. Wait for a confirmed release. Check that another scan cannot count a second arrival.
5. Keep the wallet online until the balance reconciles. Check for a routing fee. Close the test event after resolving deposits.

## Independent payer

Use a separate Fiber testnet wallet with matching xUDT support, sufficient liquidity and a route. Record wallet version, network, token script, browser and outcome. Test QR on another device and copy or share on the same device. A successful handoff only opens the request. Verify Received, Cancelled and the payer's recovered balance. Stop if the result is uncertain.

## Evidence boundary

The [Android demo](https://youtu.be/6YDOnkwzcDA?t=70) shows the guest scanning the venue QR and releasing a 2 SUSD hold. The [Chrome rehearsal](../evidence/hosted-checkin-dec16.json) used a virtual authenticator and typed code for 2 HUSD. The [staff scanner test](../tests/e2e/door-browser.mjs) used a virtual camera to read a guest ticket.

Repeat permission refusal and recovery on other devices. Independent wallet compatibility remains unverified. Never publish an active QR, session cookie or email address.
