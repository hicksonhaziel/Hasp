import {describe, expect, it} from 'vitest';
import {canConfirmInvoice,supportsHaspWallet,confirmationDeadline,ticketStage} from '../src/lib/ticket';

describe('attendee pass',()=>{
  const guest={state:'REGISTERED',registration_status:'REGISTERED',event_status:'published',event_mode:'confirm_to_lock',checkin_id:null,deposit_waived:false,experiment_arm:null};
  it('distinguishes attendance from released holds',()=>{
    expect(ticketStage({...guest,state:'RELEASED'})).toBe('returned');
    expect(ticketStage({...guest,state:'RELEASED',checkin_id:'verified'})).toBe('attended');
    expect(ticketStage({...guest,state:'RELEASING',checkin_id:'verified'})).toBe('releasing');
  });
  it('shows a pass for a waived seat and waits for receipt of a paid lock',()=>{
    expect(ticketStage(guest)).toBe('reserved');
    expect(ticketStage({...guest,deposit_waived:true})).toBe('ready');
    expect(ticketStage({...guest,experiment_arm:'reminder_only'})).toBe('ready');
    expect(ticketStage({...guest,state:'LOCK_PENDING'})).toBe('pending');
    expect(ticketStage({...guest,state:'LOCKED'})).toBe('ready');
    expect(ticketStage({...guest,state:'LOCKED',event_status:'cancelled'})).toBe('closed');
  });
});

it('ends confirmation at the earliest offer, booking or invoice deadline',()=>{
  const end='2026-12-16T15:00:00Z',offer='2026-12-16T13:00:00Z',expiry='2026-12-16T12:30:00Z';
  const c={event_ends_at:end,claim_expires_at:offer};
  expect(confirmationDeadline(c)).toBe(Date.parse(offer));
  expect(confirmationDeadline(c,expiry)).toBe(Date.parse(expiry));
  expect(confirmationDeadline({...c,claim_expires_at:null})).toBe(Date.parse(end));
  expect(confirmationDeadline(c,'invalid')).toBeNaN();
});

it('only offers browser funding for supported positive deposits within grant limits',()=>{
  expect(supportsHaspWallet('HUSD','200000000')).toBe(true);
  expect(supportsHaspWallet('HUSD','1000000000')).toBe(false);
  expect(supportsHaspWallet('CKB','9900000000')).toBe(true);
  expect(supportsHaspWallet('CKB','9900000001')).toBe(false);
  expect(supportsHaspWallet('SUSD','0')).toBe(false);
  expect(supportsHaspWallet('UNKNOWN','1')).toBe(false);
});

it('blocks wallet approval at the deadline and when the expiry cannot be verified',()=>{
  const end='2026-12-18T14:00:00Z';
  const ticket={event_ends_at:end,claim_expires_at:null};
  const now=Date.parse(end)-1;
  expect(canConfirmInvoice(ticket,end,now)).toBe(true);
  expect(canConfirmInvoice(ticket,end,now+1)).toBe(false);
  expect(canConfirmInvoice(ticket,undefined,now)).toBe(false);
  expect(canConfirmInvoice(ticket,'invalid',now)).toBe(false);
  expect(canConfirmInvoice({...ticket,claim_expires_at:'invalid'},end,now)).toBe(false);
});
