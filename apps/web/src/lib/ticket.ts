export type Ticket = {
  id:string; state:string; registration_status:string; waitlist_position:number|null; claim_expires_at:string|null; lock_window_opens_at?:string; lock_window_closes_at?:string;
  demoPayment:boolean; localDemo:boolean; event_mode:string; forfeit_policy:string; attendee_name:string;
  deposit_waived:boolean; experiment_arm:string|null; hasOnlineCode:boolean; checkin_id:string|null;
  cover_image_url:string|null;organisation_name:string; event_slug:string; event_title:string; event_status:string; event_starts_at:string; event_ends_at:string;
  location_or_url:string; grace_ends_at:string; cancel_cutoff_at:string; deposit_amount_shannons:string;
  asset:string; release_latency_ms:number|null; refund_fallback_used:boolean;
};

export type TicketData = {
  commitment:Ticket;
  personalCheckinToken:string;
  invoice:{ final_expiry_at?:string; payment_hash:string; invoice_address:string; fiber_status:string; amount_raw:string; asset:string }|null;
  auditLog:{to_state:string;occurred_at:string}[];
  attestation:{attestation_digest:string; tip_block_number:string|null}|null;
};

export function ticketStage(c: Pick<Ticket,'state'|'event_status'|'event_mode'|'deposit_waived'|'experiment_arm'|'checkin_id'|'registration_status'>) {
  const free = c.event_mode==='baseline_off' || c.deposit_waived || c.experiment_arm==='reminder_only';
  if (c.state==='RELEASED') return c.checkin_id ? 'attended':'returned';
  if (['CHECKED_IN','CANCELLED_EARLY','RELEASING'].includes(c.state)) return 'releasing';
  if (['FORFEITED','PAID_OUT'].includes(c.state)) return 'collected';
  if (c.state==='EXPIRED') return 'expired';
  if (c.state==='DISPUTED') return 'review';
  if (c.event_status==='cancelled' || c.registration_status==='CANCELLED' || c.state==='LOCK_TIMEOUT') return 'closed';
  if (c.state==='WAITLISTED') return 'queue';
  if (c.state==='LOCKED' || (free && c.state==='REGISTERED')) return 'ready';
  if (c.state==='REGISTERED') return 'reserved';
  if (c.state==='INVITED_TO_LOCK') return 'confirm';
  if (c.state==='LOCK_PENDING') return 'pending';
  if (c.state==='LOCK_FAILED') return 'failed';
  return 'resolving';
}

export const ticketHeadings:Record<ReturnType<typeof ticketStage>,string> = {
  attended:'You made it!', returned:'Deposit released', releasing:'Releasing your deposit',
  collected:'Deposit collected', expired:'The hold expired', review:'Under review',
  closed:'Reservation closed', queue:'You’re on the waitlist', ready:'You’re on the list!',
  reserved:'Seat reserved', confirm:'Confirm your seat', pending:'Waiting for payment',
  failed:'Payment didn’t go through', resolving:'Checking the outcome',
};

// The payment window can close before the Fiber hold expires.
export function confirmationDeadline(c:Pick<Ticket,'claim_expires_at'|'lock_window_closes_at'|'event_ends_at'>,expiry?:string){
  return Math.min(...[c.claim_expires_at,c.lock_window_closes_at,c.event_ends_at,expiry]
    .filter((value):value is string=>!!value).map(value=>Date.parse(value)));
}

// An invalid timestamp makes both ordinary deadline comparisons false.
export function canConfirmInvoice(c:Pick<Ticket,'claim_expires_at'|'lock_window_closes_at'|'event_ends_at'>,expiry?:string,now=Date.now()){
  if(!expiry || !c.event_ends_at)return false;
  const deadline=confirmationDeadline(c,expiry);
  return Number.isFinite(deadline) && now<deadline;
}

// Keep invitation guidance aligned with the wallet button and browser funding limits.
export function supportsHaspWallet(asset:string,raw:string){
  const amount=BigInt(raw);
  return ['HUSD','SUSD','CKB','RUSD'].includes(asset) && amount>0n &&
    amount<=(asset==='CKB'?9900000000n:999000000n);
}
