export type Guest={
  attendee_name:string;attendee_email:string|null;telegram_handle:string|null;attended:boolean;
  registration_status:string;commitment_state:string;commitment_id:string;grace_ends_at:string;
  waitlist_position:number|null;deposit_waived:boolean;experiment_arm:string|null;
};
export function guestStatus(g:Guest,mode:string){
  if(g.attended)return 'Checked in';
  if(g.registration_status==='CANCELLED')return 'Cancelled';
  if(g.commitment_state==='REGISTERED'&&(g.deposit_waived||g.experiment_arm==='reminder_only'||mode==='baseline_off'))return 'No deposit';
  const names:Record<string,string>={
    REGISTERED:'Reserved',WAITLISTED:'Waiting',LOCKED:'Deposit held',INVITED_TO_LOCK:'Needs confirmation',
    LOCK_PENDING:'Payment pending',LOCK_FAILED:'Payment failed',LOCK_TIMEOUT:'Timed out',CANCELLED_EARLY:'Cancelled',
    EXPIRED:'Expired',RELEASING:'Releasing',RELEASED:'Released',DISPUTED:'Under review',NO_SHOW:'Missed check-in',
    SETTLING:'Collecting',FORFEITED:'Collected',PAID_OUT:'Paid out',
  };
  return names[g.commitment_state]??'Processing';
}
