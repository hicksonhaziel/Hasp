import Link from 'next/link';
import { ArrowRight, CheckCircle } from '@phosphor-icons/react';
import { dateLabel } from './PassLayout';
import type { TicketData } from '@/lib/ticket';

export function GuestReceipt({data,amount}:{data:TicketData;amount:string}) {
  const {commitment:c,invoice,auditLog,attestation} = data;
  const cancelled = invoice?.fiber_status==='Cancelled' && !c.refund_fallback_used;
  const attended = Boolean(c.checkin_id);
  const history = [
    ['LOCKED','Deposit locked'],['CHECKED_IN','Checked in'],['CANCELLED_EARLY','Reservation cancelled'],
    ['RELEASED',invoice?'Deposit released':'Attendance recorded'],
  ].flatMap(([state,label])=>{
    const entry = auditLog.find(x=>x.to_state===state);
    return entry ? [{label,at:entry.occurred_at}] : [];
  });
  return <>
    <p>{attended ? 'Thanks for coming, '+c.attendee_name.split(' ')[0]+'.' : c.event_status==='cancelled' ? 'The host cancelled this event.' : 'Your seat is no longer reserved.'}</p>
    <div className="pass-result">
      <CheckCircle weight="duotone" size={27}/>
      <span>{cancelled ? 'Deposit released' : invoice?'Release processed':'No deposit needed'}</span>
      {invoice && <b>{amount}</b>}
    </div>
    <p>{cancelled ? 'The host collected nothing. The hold has ended.' : invoice?'Check the paying wallet for the final balance.':'No payment was taken.'}</p>
    <details className="mt-3">
      <summary>View receipt</summary>
      <p className="pass-muted mb-2">Hosted by {c.organisation_name}</p>
      {history.map(item=><div key={item.label} className="pass-history"><span>{item.label}</span><time>{dateLabel(item.at)}</time></div>)}
      {invoice && <><p className="pass-muted mt-4">Fiber testnet · {invoice.fiber_status}</p>
        <p className="pass-muted">Balance availability and fees depend on the paying wallet.</p>
        <details><summary>Payment reference</summary><code className="text-xs">{invoice.payment_hash}</code></details>
      </>}
      {attestation && attended && <details><summary>Attendance reference</summary>
        <p>Saved off-chain by Hasp.</p><code className="text-xs">{attestation.attestation_digest}</code>
      </details>}
    </details>
    <Link className="pass-primary mt-5" href="/#events">Find another event <ArrowRight weight="duotone"/></Link>
  </>;
}
