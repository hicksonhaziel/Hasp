import Link from 'next/link';
import {ArrowUpRight, LockOpen} from '@phosphor-icons/react';
import {HaspWordmark} from './HaspWordmark';

export function SiteFooter(){
  return <footer className="site-foot">
    <div className="foot-inner">
      <div className="foot-brand"><HaspWordmark/>
        <p>For the person on the waitlist, too.</p>
      </div>
      <nav aria-label="Guest resources">
        <strong>Attend</strong>
        <Link href="/#events">Find an event</Link>
        <Link href="/me">My tickets</Link>
        <Link href="/trust">Deposits &amp; privacy</Link>
      </nav>
      <nav aria-label="Host resources">
        <strong>Organise</strong>
        <Link href="/organiser/new">Create an event</Link>
        <Link href="/organiser">Dashboard</Link>
        <Link href="https://www.fiber.world/docs/concept/payments/hold-invoice">Fiber guide <ArrowUpRight weight="duotone" aria-hidden/></Link>
      </nav>
    </div>
    <div className="foot-note"><LockOpen weight="duotone" size={20} aria-hidden/>
      <span>CKB testnet · Only use test funds</span>
      <span>
        © {new Date().getFullYear()} Hasp. All rights reserved. Built by{' '}
        <a href="https://github.com/JesseJohn7" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Jesse</a>
        {' '}and{' '}
        <a href="https://github.com/hicksonhaziel" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Hickson</a>.
      </span>
    </div>
  </footer>;
}
