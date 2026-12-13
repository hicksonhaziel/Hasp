import {expect,it} from 'vitest';
import {guestStatus,type Guest} from '../src/lib/guest';
it('uses linked arrivals instead of inferring them from a released deposit',()=>{
 const row={commitment_state:'RELEASED',attended:false} as Guest;
 expect(guestStatus(row,'lock_at_rsvp')).toBe('Released');
 expect(guestStatus({...row,attended:true},'lock_at_rsvp')).toBe('Checked in');
 expect(guestStatus({...row,registration_status:'CANCELLED'},'lock_at_rsvp')).toBe('Cancelled');
});
it('distinguishes guests who can enter without a deposit',()=>{
 const row={commitment_state:'REGISTERED'} as Guest;
 expect(guestStatus(row,'baseline_off')).toBe('No deposit');
 expect(guestStatus(row,'lock_at_rsvp')).toBe('Reserved');
 expect(guestStatus({...row,deposit_waived:true},'lock_at_rsvp')).toBe('No deposit');
});
