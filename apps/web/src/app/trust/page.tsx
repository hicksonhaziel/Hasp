'use client';

import {useState} from 'react';
import Link from 'next/link';
import {ArrowRight,Ticket} from '@phosphor-icons/react';
import {TicketArt} from '@/components/TicketArt';

const outcomes=[
  {choice:'I check in',mood:'celebrate',title:'Your seat is yours.',
    description:'When check-in is confirmed, Hasp asks Fiber to release the deposit. Open your ticket for the receipt.'},
  {choice:'I cancel',mood:'waiting',title:'Someone else gets a turn.',
    description:'Cancel before the cutoff on your ticket. Hasp requests a release and can offer your seat to the next guest. After the cutoff, ask your host what’s possible.'},
  {choice:'I miss it',mood:'closed',title:'The deposit may be collected.',
    description:'After the grace period, the host can collect the deposit under the event policy. Check the invitation to see who receives it. If you attended, tell the host right away.'},
] as const;

export default function DepositGuide(){
  const [selected,choose]=useState(0);
  const current=outcomes[selected]!;
  return <main className="host guide">
    <section className="guide-lead">
      <div className="host-stack">
        <p className="serial">Guest guide · Fiber testnet</p>
        <h1>Where does my deposit go?</h1>
        <p>Some hosts ask you to set aside a deposit for your seat. Your ticket shows the amount and the deadline. What happens next depends on your plans.</p>
        <div className="guide-choices" role="group" aria-label="What happens if…">
          {outcomes.map(({choice},i)=><button key={choice} aria-pressed={i===selected}
            onClick={()=>choose(i)}>{choice}</button>)}
        </div>
      </div>
      <div className="guide-stub" data-choice={selected}>
        <TicketArt mood={current.mood}/>
        <div className="pass-perf"/>
        <div aria-live="polite" aria-atomic="true">
          <div className="host-stack host-enter" key={selected}>
            <h2>{current.title}</h2><p>{current.description}</p>
          </div>
        </div>
      </div>
    </section>
    <section className="guide-questions">
      <h2>Before you confirm</h2>
      <details open><summary>Am I using real money?</summary>
        <p>Only use test funds here. The host chooses test CKB, HUSD, SUSD or RUSD. HUSD has no cash value. Some currencies may be unavailable if there’s no route or funding left.</p>
      </details>
      <details><summary>Do I need to create a wallet?</summary>
        <p>No. You can scan the invoice or copy it to a Fiber testnet wallet that supports the event currency. Signing in with a CKB wallet won’t pay the deposit. If you choose Hasp wallet, a passkey protects your keys on this device. First setup opens a payment channel and may take a few minutes.</p>
      </details>
      <details><summary>What should I keep safe?</summary>
        <p>Keep the same browser, site data and passkey until your payment is resolved. Leave the wallet tab open. An encrypted key download alone cannot recover an active channel. Never share a sign-in code or send anyone your keys.</p>
      </details>
      <details><summary>Who controls the deposit?</summary>
        <p>You approve the payment in your wallet. In a private demo with shared test funds, Hasp operates the payer. Hasp can release or collect the hold under the event’s rules. Read the cancellation cutoff and no-show policy first.</p>
      </details>
      <details><summary>Who sees my information?</summary>
        <p>Your host and authorised staff can see the guest information they need for check-in. Hasp stores your reservation, attendance and payment references. Channel funding is public on CKB testnet. Keep ticket codes private and use test details for rehearsals.</p>
      </details>
      <details><summary>My balance hasn’t changed. What now?</summary>
        <p>A release receipt means the cancellation was confirmed. Your wallet may take longer to show spendable funds. Network recovery can take days. Check the wallet you paid from for the final balance and fees. Don’t pay again while the outcome is unclear.</p>
      </details>
      <details><summary>What if the scanner doesn’t work?</summary>
        <p>Show your ticket to door staff and ask the host to confirm your arrival before the grace period ends. An offline scan still needs confirmation. Keep your ticket link and private code to yourself outside check-in.</p>
      </details>
      <div className="host-row host-space mt-5">
        <Link href="/me" className="ink"><Ticket weight="duotone"/>My tickets</Link>
        <Link href="/" className="bare">Explore events <ArrowRight weight="duotone"/></Link>
      </div>
    </section>
  </main>;
}
