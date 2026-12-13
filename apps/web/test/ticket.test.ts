import {describe, expect, it} from 'vitest';
import {ticketStage} from '../src/lib/ticket';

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
