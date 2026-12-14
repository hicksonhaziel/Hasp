import Link from 'next/link';
import {TicketArt} from '@/components/TicketArt';

export default function MissingPage(){
  return <main className="pass-notice">
    <div className="mx-auto max-w-48"><TicketArt mood="closed"/></div>
    <h1 className="pass-title">We can’t find that page</h1>
    <p>Check the link or open your saved tickets.</p>
    <Link className="pass-primary" href="/me">My tickets</Link>
    <Link className="pass-link" href="/#events">Explore events</Link>
  </main>;
}
