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
        <p>Hasp runs on a test network. HUSD is a test asset with no cash value. When you choose demo funds, Hasp provides them and controls the paying account. You spend nothing.</p>
      </details>
      <details><summary>Who controls the deposit?</summary>
        <p>If you use your own compatible Fiber wallet, you approve the payment there. Hasp can release or collect the hold under the event’s rules. Read the cancellation cutoff and no-show policy first.</p>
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
