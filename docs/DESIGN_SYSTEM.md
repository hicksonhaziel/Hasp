# Hasp | A seat, a latch and a receipt

Start with the light landing page. Use the existing HaspMarkA and geometric illustrations. Alata carries the outcome, Instrument Sans explains the action, Red Hat Mono carries exact numbers, times and identifiers. Use Phosphor duotone and custom latch geometry. Source brand colours from apps/web/public/brand/palette.json and semantic variables in globals.css.

- Use a four-pixel spacing scale, generous margins, rounded surfaces and a quiet border. Reserve the spectrum for the ticket edge. Use the dark ink primary button for one next action. Aim for 44 px touch targets and visible focus.
- The room board repeats a latch per seat for small rooms. A tick means checked in, a closed lock means confirmed, a filled open latch is pending and a dashed outline is unallocated. Always show equivalent counts. Show the last refresh and keep vacancies separate from guests waiting.
- The receipt uses a perforated edge and a plain outcome. Only show a cancellation acknowledgement when observed. Keep hashes and network details behind disclosure. A waived ticket never implies a payment.
- Show the network, paying party, amount and deadline before locking. Use explicit pending, retry, expired, no-connection and help states. Never rely on colour or continuous motion for meaning.
- Animate an actual state change once. Respect reduced motion and keep accessible text in the document. Review the full flow at 360, 390, 768 and 1280 pixels and on a real phone.
