import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createPool } from '../../packages/db/dist/index.js';

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4000';
const DB_URL = process.env.DATABASE_URL ?? 'postgresql://hasp:hasp_dev@127.0.0.1:5433/hasp';

async function req(path, method = 'GET', body, headers = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

const pool = createPool(DB_URL);
const report = { ranAt: new Date().toISOString(), steps: {} };

try {
  // 1. Organiser auth + feature flags + org branding & RBAC member management
  const loginRes = await req('/api/auth/sandbox-login', 'POST', {});
  assert(loginRes.status === 200 && loginRes.data.sessionToken, 'Sandbox login failed');
  const hdrs = { 'x-hasp-session': loginRes.data.sessionToken };

  const flagsRes = await req('/api/admin/flags');
  assert(flagsRes.status === 200 && flagsRes.data.flags.length >= 6, 'Feature flags missing');
  report.steps.flagsAndStatus = 'PASS';

  // 2. Create split-policy + credit-enabled + waiver event
  const now = Date.now();
  const evRes = await req(
    '/api/events',
    'POST',
    {
      organisationName: 'Phase 3 Studio',
      title: 'Fiber Phase 3 Split & Attest Workshop',
      eventType: 'online',
      locationOrUrl: 'https://meet.hasp.local/room',
      startsAtIso: new Date(now + 2 * 3600_000).toISOString(),
      endsAtIso: new Date(now + 4 * 3600_000).toISOString(),
      capacity: 15,
      mode: 'confirm_to_lock',
      depositCkb: '2',
      graceMinutes: 15,
      forfeitPolicy: 'split',
      forfeitSplitJson: { organiserPct: 40, kickbackPct: 40, donationPct: 20 },
      donationDestination: 'ckb-public-goods-pool',
      waiverMinShows: 1,
      recurrenceRule: 'weekly',
      creditTowardBill: true,
      experimentEnabled: false,
    },
    hdrs,
  );
  assert(evRes.status === 201, `Create split event failed: ${JSON.stringify(evRes)}`);
  const ev = evRes.data.event;
  const slug = ev.slug;

  // Update org branding & add staff member
  const brandRes = await req(
    `/api/organisations/${ev.organisation_id}/branding`,
    'PATCH',
    { accentColor: '#C997FA', description: 'Phase 3 Pilot Guild' },
    hdrs,
  );
  assert(brandRes.status === 200 && brandRes.data.organisation.accent_color === '#C997FA', 'Branding failed');
  const memAdd = await req(
    `/api/organisations/${ev.organisation_id}/members`,
    'POST',
    { email: 'door-helper@example.com', role: 'checkin_staff' },
    hdrs,
  );
  assert(memAdd.status === 200, 'Add member failed');
  report.steps.orgBrandingAndMembers = 'PASS';

  // 3. Telegram bot webhook commands (/start -> /rsvp -> /lock -> /status)
  const tgStart = await req('/api/telegram/webhook', 'POST', {
    message: { chat: { id: 90101 }, from: { id: 90101, username: 'tg_alice', first_name: 'AliceTG' }, text: `/start ${slug}` },
  });
  assert(tgStart.status === 200 && tgStart.data.handled, 'TG /start failed');

  const tgRsvp = await req('/api/telegram/webhook', 'POST', {
    message: { chat: { id: 90101 }, from: { id: 90101, username: 'tg_alice', first_name: 'AliceTG' }, text: `/rsvp ${slug} alice-tg@example.com` },
  });
  assert(tgRsvp.status === 200 && tgRsvp.data.commitmentId, `TG /rsvp failed: ${JSON.stringify(tgRsvp)}`);
  const aliceCmtId = tgRsvp.data.commitmentId;

  const tgLock = await req('/api/telegram/webhook', 'POST', {
    message: { chat: { id: 90101 }, from: { id: 90101, username: 'tg_alice', first_name: 'AliceTG' }, text: '/lock' },
  });
  assert(tgLock.status === 200 && String(tgLock.data.replyText).includes('Hold invoice ready'), 'TG /lock failed');

  // Lock Alice & Bob on real Fiber testnet
  const payAlice = await req(`/api/commitments/${aliceCmtId}/sandbox-pay`, 'POST', {});
  assert(
    payAlice.status === 200 && (payAlice.data.status === 'Received' || payAlice.data.state === 'LOCKED'),
    `Alice lock failed: ${JSON.stringify(payAlice)}`,
  );

  const bobRsvp = await req(`/api/events/${slug}/rsvp`, 'POST', {
    name: 'Bob NoShow',
    email: `bob-noshow-${now}@example.com`,
  });
  const bobCmtId = bobRsvp.data.commitment.id;
  const payBob = await req(`/api/commitments/${bobCmtId}/sandbox-pay`, 'POST', {});
  assert(
    payBob.status === 200 && (payBob.data.status === 'Received' || payBob.data.state === 'LOCKED'),
    `Bob lock failed: ${JSON.stringify(payBob)}`,
  );
  report.steps.telegramAndRealLocks = 'PASS';

  // 4. Online code check-in + soft signal + appointment credit + real CKB tip attestation + reliability update
  const codeRes = await req(`/api/events/${slug}/online-code`, 'POST', { code: 'HASP-LIVE' }, hdrs);
  assert(codeRes.status === 200 && codeRes.data.online_checkin_code === 'HASP-LIVE', 'Reveal online code failed');

  await req(`/api/commitments/${aliceCmtId}/online-signal`, 'POST', { signal: 'join_click' });
  await req(`/api/commitments/${aliceCmtId}/online-signal`, 'POST', { signal: 'heartbeat' });

  // Apply credit toward 5 CKB appointment bill before release
  const creditRes = await req(`/api/commitments/${aliceCmtId}/apply-credit`, 'POST', { billTotalCkb: '5' }, hdrs);
  assert(creditRes.status === 200 && creditRes.data.creditAppliedRaw === '200000000', 'Apply credit failed');

  const onlineCheckin = await req(`/api/commitments/${aliceCmtId}/checkin`, 'POST', {
    method: 'online_code',
    onlineCode: 'hasp-live',
    softSignals: { heartbeat: true, timezone: 'UTC' },
  });
  assert(onlineCheckin.status === 200 && onlineCheckin.data.invoiceStatus === 'Cancelled', `Online checkin failed: ${JSON.stringify(onlineCheckin)}`);

  const cmtDetail = await req(`/api/commitments/${aliceCmtId}`);
  assert(cmtDetail.data.attestation?.attestation_digest?.startsWith('0x'), 'CKB attestation missing');
  assert(cmtDetail.data.attestation?.tip_block_number, 'CKB real testnet tip_block_number missing');
  report.steps.onlineCheckinCreditAndCkbAttestation = {
    status: 'PASS',
    tipBlockNumber: cmtDetail.data.attestation.tip_block_number,
    attestationDigest: cmtDetail.data.attestation.attestation_digest,
  };

  // 5. Reliability automatic waiver check on recurring clone
  const dashRes = await req('/api/attendees/dashboard?identifier=alice-tg@example.com');
  assert(dashRes.status === 200 && dashRes.data.reliability.showsCount >= 1, 'Reliability counter missing show');

  const cloneRes = await req(`/api/events/${slug}/clone`, 'POST', { shiftDays: 7, title: 'Next Week Workshop' }, hdrs);
  assert(cloneRes.status === 201 && cloneRes.data.slug, 'Clone event failed');

  const waivedRsvp = await req(`/api/events/${cloneRes.data.slug}/rsvp`, 'POST', {
    name: 'AliceTG',
    email: 'alice-tg@example.com',
  });
  assert(
    waivedRsvp.status === 201 && waivedRsvp.data.commitment.state === 'REGISTERED',
    `Expected auto-waiver to keep REGISTERED without deposit lock, got ${JSON.stringify(waivedRsvp)}`,
  );
  const waivedDetail = await req(`/api/commitments/${waivedRsvp.data.commitment.id}`);
  assert(waivedDetail.data.commitment.deposit_waived === true, 'deposit_waived flag should be true');
  report.steps.reliabilityAutoWaiver = 'PASS';

  // 6. Settle Bob NoShow -> run Split Policy Multi-Payout (40% org, 40% kickback to Alice, 20% donation)
  await pool.query(`UPDATE commitments SET grace_ends_at = NOW() - INTERVAL '5 minutes' WHERE id = $1`, [bobCmtId]);
  const settleRes = await req(`/api/events/${slug}/settle-noshows`, 'POST', { reason: 'Phase 3 split E2E' }, hdrs);
  assert(settleRes.status === 200 && settleRes.data.settledCount === 1, `Settle failed: ${JSON.stringify(settleRes)}`);

  const policyPayoutRes = await req(`/api/events/${slug}/policy-payout`, 'POST', {}, hdrs);
  assert(
    policyPayoutRes.status === 200 && policyPayoutRes.data.payoutsCreated.length === 3,
    `Split payout failed: ${JSON.stringify(policyPayoutRes)}`,
  );
  report.steps.splitPolicyMultiPayout = {
    status: 'PASS',
    payoutHashes: policyPayoutRes.data.payoutsCreated.map((p) => `${p.kind}:${p.fiberPaymentHash}`),
  };

  // 7. A/B Experiment Mode (50/50 split + control arm online check-in + uplift analytics)
  const expEv = await req(
    '/api/events',
    'POST',
    {
      organisationName: 'Pilot Labs',
      title: 'A/B Uplift Experiment Session',
      eventType: 'online',
      startsAtIso: new Date(now + 2 * 3600_000).toISOString(),
      endsAtIso: new Date(now + 4 * 3600_000).toISOString(),
      capacity: 40,
      mode: 'confirm_to_lock',
      depositCkb: '2',
      experimentEnabled: true,
    },
    hdrs,
  );
  const expSlug = expEv.data.event.slug;
  await req(`/api/events/${expSlug}/online-code`, 'POST', { code: 'AB-CODE' }, hdrs);

  const arms = new Set();
  let controlCmtId = null;
  for (let i = 0; i < 12; i++) {
    const r = await req(`/api/events/${expSlug}/rsvp`, 'POST', {
      name: `Pilot Guest ${i}`,
      email: `pilot-${i}-${now}@example.com`,
    });
    const d = await req(`/api/commitments/${r.data.commitment.id}`);
    arms.add(d.data.commitment.experiment_arm);
    if (d.data.commitment.experiment_arm === 'reminder_only' && !controlCmtId) {
      controlCmtId = r.data.commitment.id;
    }
  }
  assert(arms.has('deposit') && arms.has('reminder_only'), '50/50 experiment did not assign both arms');
  if (controlCmtId) {
    const ctrlCheckin = await req(`/api/commitments/${controlCmtId}/checkin`, 'POST', {
      method: 'online_code',
      onlineCode: 'AB-CODE',
    });
    assert(
      ctrlCheckin.status === 200 && ctrlCheckin.data.invoiceStatus === 'NoDeposit',
      `Control arm checkin failed: ${JSON.stringify(ctrlCheckin)}`,
    );
  }
  const expAnalytics = await req(`/api/events/${expSlug}/analytics`);
  assert(expAnalytics.status === 200 && expAnalytics.data.experimentComparison, 'Experiment comparison missing');
  report.steps.abExperimentUplift = 'PASS';

  // 8. Liquidity, Status, CSV export, Organiser Digest & Ops Alert
  const [liqRes, statusRes, csvRes, digestRes, alertRes] = await Promise.all([
    req('/api/admin/liquidity'),
    req('/api/status'),
    req(`/api/events/${slug}/export.csv`),
    req(`/api/events/${slug}/digest`, 'POST', { email: 'amara@example.com' }, hdrs),
    req('/api/admin/alerts', 'POST', { severity: 'INFO', message: 'Phase 3 E2E health check' }, hdrs),
  ]);
  assert(liqRes.status === 200 && liqRes.data.assessments.length > 0, 'Liquidity assessments missing');
  assert(statusRes.status === 200 && statusRes.data.status === 'operational', 'Status endpoint failed');
  assert(csvRes.status === 200 && String(csvRes.data).includes('AliceTG'), 'CSV export failed');
  assert(digestRes.status === 200 && digestRes.data.id, 'Post-event digest failed');
  assert(alertRes.status === 200 && alertRes.data.id, 'Ops alert failed');
  report.steps.opsStatusCsvDigestAlerts = 'PASS';

  // 9. Live Simulated Stablecoin (HUSD xUDT) End-to-End Flow on Pudge Testnet (`S9`)
  const husdEvRes = await req(
    '/api/events',
    'POST',
    {
      organisationName: 'Stablecoin Builders Guild',
      title: 'HUSD Stablecoin Commitment Check',
      eventType: 'meetup',
      locationOrUrl: 'Main Stage · Track B',
      startsAtIso: new Date(now + 2 * 3600_000).toISOString(),
      endsAtIso: new Date(now + 4 * 3600_000).toISOString(),
      capacity: 10,
      mode: 'confirm_to_lock',
      asset: 'HUSD',
      depositCkb: '5',
      graceMinutes: 10,
      forfeitPolicy: 'split',
      forfeitSplitJson: { organiserPct: 50, kickbackPct: 25, donationPct: 25 },
      donationDestination: 'husd-community-pool',
    },
    hdrs,
  );
  assert(husdEvRes.status === 201, `Create HUSD event failed: ${JSON.stringify(husdEvRes)}`);
  const husdSlug = husdEvRes.data.event.slug;

  const hRsvp1 = await req(`/api/events/${husdSlug}/rsvp`, 'POST', { name: 'HUSD Show Guest', email: 'husd-show@example.com' });
  const hRsvp2 = await req(`/api/events/${husdSlug}/rsvp`, 'POST', { name: 'HUSD Absent Guest', email: 'husd-absent@example.com' });
  assert(hRsvp1.status === 201 && hRsvp2.status === 201, 'HUSD RSVPs failed');
  const hCmt1 = hRsvp1.data.commitment.id;
  const hCmt2 = hRsvp2.data.commitment.id;

  const [hPay1, hPay2] = await Promise.all([
    req(`/api/commitments/${hCmt1}/sandbox-pay`, 'POST', {}),
    req(`/api/commitments/${hCmt2}/sandbox-pay`, 'POST', {}),
  ]);
  assert(hPay1.status === 200 && hPay1.data.status === 'Received', `HUSD pay1 failed: ${JSON.stringify(hPay1)}`);
  assert(hPay2.status === 200 && hPay2.data.status === 'Received', `HUSD pay2 failed: ${JSON.stringify(hPay2)}`);

  const hQr = await req(`/api/events/${husdSlug}/venue-qr`);
  const hCheck1 = await req(`/api/commitments/${hCmt1}/checkin`, 'POST', {
    method: 'venue_qr',
    venueToken: hQr.data.token,
  });
  assert(hCheck1.status === 200 && hCheck1.data.invoiceStatus === 'Cancelled', `HUSD check-in release failed: ${JSON.stringify(hCheck1)}`);

  await pool.query(`UPDATE commitments SET grace_ends_at = NOW() - INTERVAL '2 minutes' WHERE id = $1`, [hCmt2]);
  const hForfeit2 = await req(`/api/commitments/${hCmt2}/forfeit`, 'POST', { reason: 'HUSD no-show settlement' }, hdrs);
  assert(hForfeit2.status === 200 && hForfeit2.data.invoiceStatus === 'Paid', `HUSD forfeit failed: ${JSON.stringify(hForfeit2)}`);

  const hSplitPay = await req(`/api/events/${husdSlug}/policy-payout`, 'POST', {}, hdrs);
  assert(hSplitPay.status === 200 && hSplitPay.data.payoutsCreated.length === 3, `HUSD 3-way split payout failed: ${JSON.stringify(hSplitPay)}`);

  report.steps.husdLiveStablecoinE2E = {
    status: 'PASS',
    asset: 'HUSD',
    depositRaw: '500000000',
    payoutHashes: hSplitPay.data.payoutsCreated.map((p) => `${p.kind}:${p.fiberPaymentHash}`),
  };

  await mkdir(resolve(process.cwd(), 'evidence/raw'), { recursive: true });
  await writeFile(resolve(process.cwd(), 'evidence/raw/e2e-phase3.json'), JSON.stringify(report, null, 2));
  console.log('Phase 3 Real-Testnet E2E PASSED:', JSON.stringify(report, null, 2));
} finally {
  await pool.end();
}
