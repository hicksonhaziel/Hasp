# Hasp | A seat, a latch and a receipt

Start with the light landing page. Use the existing HaspMarkA and geometric illustrations. Alata carries the outcome, Instrument Sans explains the action, Red Hat Mono carries exact numbers, times and identifiers. Use Phosphor duotone and custom latch geometry. Source brand colours from apps/web/public/brand/palette.json and semantic variables in globals.css.

- Use a four-pixel spacing scale, generous margins, rounded surfaces and a quiet border. Use solid periwinkle for reservations, sky for admission, lilac for checked-in receipts and muted paper for closed seats. Use the shared transparent HaspWordmark. Keep the edge perforated and the background flat, without gradients. Use the dark ink primary button for one next action. Aim for 44 px touch targets and visible focus.
- The live room groups illustrated chairs by state for up to 120 seats. Ticks mark arrivals, lilac marks held deposits, blue marks reservations and white marks open seats. These counts do not assign physical places. Always show equivalent counts. Show the last refresh and keep vacancies separate from guests waiting.
- The receipt uses a perforated edge and a plain outcome. Only show a cancellation acknowledgement when observed. Keep hashes and network details behind disclosure. A waived ticket never implies a payment.
- Show the network, paying party, amount and deadline before locking. Use explicit pending, retry, expired, no-connection and help states. Never rely on colour or continuous motion for meaning.
- The original TicketArt illustration runs through the invitation, ticket and receipt. The face, tilt and paper colour change with the ticket state. Animate each change once. Respect reduced motion and keep accessible text in the document. Review the full flow at 360, 390, 768 and 1280 pixels and on a real phone.


## Host surfaces

Use the same wordmark on the account screen, venue display and printed report. The host megaphone and running guest ticket are original geometric SVGs. Use solid paper colours, restrained entrance motion and text equivalents. Show the organisation selector next to host identity. Use a compact guest preview above the mobile editor and a larger side preview on desktop. Separate publishing from review. The door screen displays a rotating code without the guest list. Keep names out of printed reports unless the host selects them.

### Event artwork and identity

Keep the complete flyer visible inside the ticket illustration area, including the edges of portrait posters. Let guests open the full image. Keep the title, time and host readable as text independently of the artwork. Use the default Hasp illustration when there is no upload.

Personal photos belong to Edit profile. Keep public logos in Team → Organisation profile so hosts choose their public identity explicitly.

## Focus and navigation

The footer belongs to discovery and the Trust guide. Keep it off sign-in, live operations, scanner views and guest tickets. Leave the ticket as the primary action surface. The guest should be able to find the amount, next step and deadline without opening technical details.
