# One bench, two guests

Patch Club Lagos is a fictional workshop with one kit. This local rehearsal uses a Hasp-operated payer on Fiber testnet. HUSD has no cash value. No invitation is sent.

With the local demo API and web server running, run `node infra/scripts/workshop.mjs`. The script prints the start time, invitation and host room. Supply that same ISO timestamp as the argument to reuse this event. A new timestamp creates another session. The script publishes the flyer and one available seat, without making a payment or resetting any data.

1. In the host browser choose **Organiser → Open as demo host**, then open the printed room link. Keep the invitation open in two separate guest browser profiles.
2. Ada reserves the bench and confirms with the demo payer. Check that the room shows one held deposit. Refresh the second invitation if needed. Tobi joins the waitlist with no payment.
3. Ada cancels more than one hour before the start. Show the cancellation receipt. Return to Tobi’s ticket for the offer. Confirm the seat with 2 HUSD.
4. In the host room use the scanner on Tobi’s ticket, or open the venue screen and scan its code from Tobi’s ticket. With one machine, copy the demo venue code and use manual entry. Wait for the release receipt.
5. Show one arrival from the waitlist in the host report. Explain that the payer kept the funds after the hold was cancelled. A missed check-in follows a separate settlement path. Never describe this rehearsal as customer adoption.

If interrupted, reopen the saved guest tickets and resolve any remaining holds before starting a new rehearsal. Never repeat a payment while its status is uncertain.
