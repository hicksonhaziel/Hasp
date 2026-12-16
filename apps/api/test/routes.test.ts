import { expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildServer } from '../src/server.js';

// Review checklist for route additions. This inventory is independent of the
// pre-handler and does not exercise the database-backed access decisions.
const access = {
  public: [
    'GET /health','GET /api/artwork/{digest}','GET /api/events','GET /api/events/{slug}','GET /api/events/{slug}/calendar.ics',
    'GET /api/status','GET /api/telegram/status',
  ],
  signIn: ['POST /api/auth/identity/challenge','POST /api/auth/identity/complete','POST /api/auth/code','POST /api/auth/code/verify','GET /api/auth/session','POST /api/auth/logout'],
  development: ['GET /openapi.json','POST /api/auth/magic-link','POST /api/auth/verify','POST /api/auth/sandbox-login'],
  account: ['GET /api/profile','PUT /api/profile','GET /api/attendees/dashboard','PUT /api/attendees/preferences','GET /api/organisations','POST /api/events'],
  guestOrLocalDemo: [
    'POST /api/events/{slug}/rsvp','GET /api/commitments/{id}',
    ...['wallet','lock-invoice','sync','cancel-early','drop-seat','attestation','online-signal'].map(action=>'POST /api/commitments/{id}/'+action),
  ],
  guestOnDemoEvent: ['POST /api/commitments/{id}/sandbox-pay'],
  guestOrDoorByMethod: ['POST /api/commitments/{id}/checkin'],
  doorPass: ['GET /api/staff/resolve'],
  doorOrManager: ['GET /api/events/{slug}/venue-qr','POST /api/events/{slug}/checkin-batch'],
  organisationOwner: ['POST /api/organisations/{id}/members'],
  organisationManager: [
    'PATCH /api/events/{slug}/flyer',
    'GET /api/organiser/payouts','POST /api/organiser/payouts','PATCH /api/organisations/{id}/branding',
    'GET /api/organisations/{id}/members',
    ...['forgive','forfeit','apply-credit'].map(action=>'POST /api/commitments/{id}/'+action),
    ...['attendees','analytics','export.csv'].map(action=>'GET /api/events/{slug}/'+action),
    ...['staff-links','reminders','settle-noshows','cancel','online-code','policy-payout','clone','digest']
      .map(action=>'POST /api/events/{slug}/'+action),
  ],
  administrator: [
    'GET /api/notifications/preview','POST /api/sandbox/reset',
    ...['overview','liquidity','flags','alerts'].map(action=>'GET /api/admin/'+action),
    ...['reconcile','kill-switch','jobs/{id}/retry','flags','alerts'].map(action=>'POST /api/admin/'+action),
  ],
  telegram: ['POST /api/telegram/webhook'],
};

it('assigns each documented route to one access group', async ()=>{
  const {app}=await buildServer({
    config:{...loadConfig(),devRoutes:true,enableSandboxAuth:false},
    pool:null as never, hubNode:null as never, organiserNode:null as never, attendeeSandboxNode:null as never,
  });
  try {
    await app.ready();
    const paths=app.swagger().paths ?? {};
    const operations=Object.entries(paths).flatMap(([path,methods])=>
      Object.keys(methods ?? {}).filter(method=>/^(get|post|put|patch|delete|trace|head|options)$/.test(method))
        .map(method=>method.toUpperCase()+' '+path));
    expect(operations.sort()).toEqual(Object.values(access).flat().sort());
  } finally {
    await app.close();
  }
});
