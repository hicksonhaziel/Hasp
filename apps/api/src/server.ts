import {fundBrowser} from './browser-funding.js';
import {JsonlEvidenceSink} from '@hasp/fiber-client';
import {dirname,join} from 'node:path';
import {providers,challengeFor,clientId,consume,googleIdentity,joyIdentity,finishIdentity} from './identity.js';
import { permits } from './organisation-access.js';
import { imageLimit, picture, storeArtwork } from './artwork.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import { seedDemoData, type DbPool } from '@hasp/db';
import {
  getUdtScriptForAsset,
  assignExperimentArm,
  hashReliabilitySubject,
  isDepositWaivedForAttendee,
  parseAssetAmount,
  validateEventCommitmentSettings,
} from '@hasp/engine';
import { ckbToShannons, type FiberClient } from '@hasp/fiber-client';
import { z } from 'zod';
import {
  hashSecretToken,
  createStaffCheckinLink,
  loginSandboxDemoOrganiser,
  sendEmailCode,
  requestMagicLink,
  resolveSessionFromHeader,
  resolveStaffCheckinToken,
  SlidingWindowRateLimiter,
  verifyMagicLinkToken,
} from './auth.js';
import { createOrGetCkbAttestation } from './ckb-attestation.js';
import { CommitmentService } from './commitment-service.js';
import type { ApiConfig } from './config.js';
import { createMailTransporter, generateIcsEvent, testSender, deliveryAllowed } from './mailer.js';
import {
  executeOrganiserPayout,
  getEventAnalytics,
  getKillSwitch,
  getOrganisationPayoutSummary,
  runReconciliation,
  setKillSwitch,
  snapshotNodesAndChannels,
} from './operations-service.js';
import {
  applyAppointmentCredit,
  cloneOrRecurEvent,
  executePolicySettlementPayouts,
  exportEventAttendeesCsv,
  getAttendeeDashboard,
  getExperimentComparison,
  getLiquidityReport,
  isFeatureFlagEnabled,
  listFeatureFlags,
  sendPostEventDigest,
  setFeatureFlag,
  updateAttendeePreferences,
} from './phase3-service.js';
import { handleTelegramWebhookUpdate, recordAndDispatchOpsAlert } from './telegram-bot.js';

const CreateEventSchema = z.object({
  organisationId: z.string().uuid().optional(),
  requestId: z.string().uuid().optional(),
  organisationName: z.string().trim().min(1).max(120).default('Hasp Community'),
  title: z.string().trim().min(1).max(160),
  description: z.string().max(2000).default(''),
  eventType: z
    .enum(['in_person', 'online', 'cohort', 'meetup', 'workshop', 'appointment', 'series'])
    .default('in_person'),
  locationOrUrl: z.string().max(400).default(''),
  timezone: z.string().max(64).default('UTC'),
  startsAtIso: z.string().datetime(),
  endsAtIso: z.string().datetime(),
  capacity: z.number().int().positive().max(10_000).nullable().default(null),
  mode: z
    .enum(['confirm_to_lock', 'lock_at_rsvp', 'per_session', 'soft_gating', 'baseline_off'])
    .default('confirm_to_lock'),
  depositCkb: z.union([z.number().nonnegative(), z.string()]).default('2'),
  asset: z.enum(['CKB', 'HUSD', 'SUSD', 'RUSD']).default('CKB'),
  lockWindowHours: z.number().int().min(1).max(168).default(36),
  graceMinutes: z.number().int().min(0).max(240).default(30),
  cancelCutoffHours: z.number().int().min(0).max(168).default(2),
  forfeitPolicy: z.enum(['organiser', 'kickback', 'donation', 'split']).default('organiser'),
  forfeitSplitJson: z
    .object({
      organiserPct: z.number().int().min(0).max(100),
      kickbackPct: z.number().int().min(0).max(100),
      donationPct: z.number().int().min(0).max(100),
    })
    .optional(),
  donationDestination: z.string().max(240).optional(),
  waiverMinShows: z.number().int().min(1).max(100).nullable().optional(),
  recurrenceRule: z.enum(['none', 'weekly', 'biweekly', 'monthly']).default('none'),
  shardChannelCount: z.number().int().min(1).max(16).default(1),
  creditTowardBill: z.boolean().default(false),
  experimentEnabled: z.boolean().default(false),
});

const RsvpSchema = z.object({
  name: z.string().trim().min(1).max(120),
  requestId: z.string().uuid().optional(),
  email: z.string().email().optional(),
  telegramHandle: z.string().min(2).max(64).optional(),
});

const CheckinSchema = z.object({
  method: z.enum(['venue_qr', 'staff_scan', 'manual_override', 'online_code']).default('manual_override'),
  venueToken: z.string().optional(),
  personalToken: z.string().optional(),
  onlineCode: z.string().optional(),
  overrideReason: z.string().optional(),
  staffId: z.string().default('organiser-console'),
  softSignals: z.record(z.string(),z.unknown()).optional(),
});

const ForfeitSchema = z.object({
  reason: z.string().optional(),
  actorId: z.string().default('organiser-console'),
});

const ForgiveSchema = z.object({
  reason: z.string().min(3),
  actorId: z.string().default('organiser-console'),
});

const MagicLinkSchema = z.object({
  email: z.string().email().refine(email=>!/@(?:wallet\.invalid|hasp\.local)$/i.test(email)),
});

const VerifyTokenSchema = z.object({
  token: z.string().min(8),
});

const PayoutSchema = z.object({
  organisationId: z.string().uuid().optional(),
  eventId: z.string().uuid().optional(),
  destinationInvoice: z.string().trim().min(1).max(8192).optional(),
  sandboxPayout: z.boolean().default(false),
  amountCkb: z.string().max(40).optional(),
});

const KillSwitchSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().max(240).default(''),
});

export interface ServerDeps {
  pool: DbPool;
  hubNode: FiberClient;
  organiserNode: FiberClient;
  attendeeSandboxNode: FiberClient;
  config: ApiConfig;
}

export async function buildServer(deps: ServerDeps): Promise<{
  app: FastifyInstance;
  service: CommitmentService;
  rateLimiter: SlidingWindowRateLimiter;
}> {
  const app = Fastify({
    logger: false, bodyLimit: 256 * 1024,
    trustProxy: process.env.HASP_LOOPBACK_PROXY === 'true' ? ['127.0.0.1', '::1'] : false,
  });
  await app.register(cors, { credentials: true, origin: new URL(deps.config.publicWebUrl).origin });
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Hasp Commitment API',
        version: '0.2.0',
        description:
          'Refundable attendance commitment deposits built on Nervos Fiber Network hold invoices.',
      },
    },
  });

  const mailer = createMailTransporter(deps.config);
  const service = new CommitmentService(
    deps.pool,
    deps.organiserNode,
    deps.attendeeSandboxNode,
    deps.config,
    mailer,
    deps.hubNode,
  );
  const rateLimiter = new SlidingWindowRateLimiter();

  function enforceRateLimit(
    req: FastifyRequest,
    reply: FastifyReply,
    bucket: string,
    limit: number,
    windowMs = 60_000,
  ): boolean {
    const res = rateLimiter.check(`${bucket}:${req.ip}`, limit, windowMs);
    if (!res.allowed) {
      reply.header('Retry-After', String(res.retryAfterSeconds));
      void reply.status(429).send({
        error: `Too many requests; retry in ${res.retryAfterSeconds}s`,
      });
      return false;
    }
    return true;
  }

  async function requireAccount(
    req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<{ actorId: string; userId: string } | null> {
    const staffTokenHeader = req.headers['x-hasp-staff-token'] as string | undefined;
    if (staffTokenHeader) {
      void reply.status(403).send({
        error: 'Check-in staff role cannot perform financial settlements, payouts, or cancellations.',
      });
      return null;
    }

    const sessionHeader =
      (req.headers['x-hasp-session'] as string | undefined) ?? req.headers.authorization;
    if (sessionHeader) {
      const user = await resolveSessionFromHeader({
        pool: deps.pool,
        config: deps.config,
        headerToken: sessionHeader,
      });
      if (!user) {
        void reply.status(401).send({ error: 'Invalid or expired organiser session' });
        return null;
      }
      return { actorId: user.email, userId: user.id };
    }
    void reply.status(401).send({ error: 'Sign in to manage this event' });
    return null;
  }

  const trustedOrigins=new Set([new URL(deps.config.publicWebUrl).origin,
    ...(process.env.HASP_EXTRA_ORIGINS||'').split(',').filter(o=>o.startsWith('https://')&&new URL(o).origin===o)]);
  const actors = new WeakMap<FastifyRequest, string>();
  app.addHook('preHandler', async (req, reply) => {
    const path = req.routeOptions.url ?? '';
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff');
    if (req.headers.origin && !trustedOrigins.has(req.headers.origin) && !['GET','HEAD','OPTIONS'].includes(req.method)) {
      return reply.code(403).send({ error: 'Unexpected request origin' });
    }
    const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('hasp_session='));
    if (cookie) req.headers['x-hasp-session'] = cookie.slice('hasp_session='.length);
    if (['/api/auth/magic-link','/api/auth/verify'].includes(path) && !deps.config.enableSandboxAuth) return reply.code(404).send();
    if (path === '/openapi.json' && !deps.config.devRoutes) return reply.code(404).send();
    if (path.startsWith('/api/commitments/:id') &&
        !['forgive','forfeit','apply-credit'].includes(path.split('/').at(-1) ?? '') &&
        !(path.endsWith('/checkin') && ['staff_scan','manual_override'].includes((req.body as {method?:string})?.method ?? ''))) {
      const user = await resolveSessionFromHeader({pool: deps.pool, config: deps.config, headerToken: req.headers['x-hasp-session'] as string | undefined});
      if (!user && !deps.config.enableSandboxAuth) return reply.code(401).send({ error: 'Sign in with your RSVP email' });
      const own = await deps.pool.query(
        `SELECT 1 FROM commitments c JOIN registrations r ON r.id=c.registration_id
         JOIN events e ON e.id=r.event_id WHERE c.id=$1 AND (LOWER(r.attendee_email)=$2 OR (e.is_demo AND $3))`,
        [(req.params as {id:string}).id, user?.email.toLowerCase() ?? null, deps.config.enableSandboxAuth && deps.config.enableSandbox]);
      if (!own.rowCount) return reply.code(403).send({ error: 'Use your RSVP account' });
    }
    if (path === '/api/telegram/webhook' && (!deps.config.webhookSecret ||
        req.headers['x-telegram-bot-api-secret-token'] !== deps.config.webhookSecret)) {
      return reply.code(403).send({ error: 'Webhook unavailable' });
    }
    if (path.startsWith('/api/admin/') || path === '/api/notifications/preview' || path === '/api/sandbox/reset') {
      if (path === '/api/sandbox/reset' && !deps.config.enableSandbox) return reply.code(404).send();
      if (!deps.config.adminKey || req.headers['x-hasp-admin-key'] !== deps.config.adminKey) {
        return reply.code(403).send({ error: 'Administrator access required' });
      }
      return;
    }
    const params = req.params as { id?: string; slug?: string };
    const method = (req.body as { method?: string } | undefined)?.method;
    const staffCheckin = path === '/api/commitments/:id/checkin' && !['venue_qr','online_code'].includes(method ?? '');
    const door = staffCheckin || ['/api/events/:slug/venue-qr','/api/events/:slug/checkin-batch'].includes(path);
    const eventRoute = path.startsWith('/api/events/:slug/') && !path.endsWith('/rsvp') && !path.endsWith('/calendar.ics');
    const commitmentRoute = staffCheckin || ['/api/commitments/:id/forgive','/api/commitments/:id/forfeit','/api/commitments/:id/apply-credit'].includes(path);
    const orgRoute = path.startsWith('/api/organisations/:id/');
    const payout = path === '/api/organiser/payouts';
    if (!eventRoute && !commitmentRoute && !orgRoute && !payout) return;
    const staffToken = req.headers['x-hasp-staff-token'] as string | undefined;
    if (staffToken && !door) return reply.code(403).send({ error: 'Organiser access required' });
    const sending = req.method === 'POST' && (payout || path.endsWith('/policy-payout'));
    const user = staffToken ? null : await resolveSessionFromHeader({
      recentForPayment: sending,
      pool: deps.pool, config: deps.config, headerToken: (req.headers['x-hasp-session'] as string | undefined) ?? req.headers.authorization,
    });
    if (!staffToken && !user) return reply.code(401).send({
      error: sending ? 'Sign out and sign in again to confirm this payment.' : 'Sign in first',
    });
    const event = eventRoute ? (await deps.pool.query('SELECT id, organisation_id FROM events WHERE slug=$1', [params.slug])).rows[0]
      : commitmentRoute ? (await deps.pool.query(
        'SELECT e.id,e.organisation_id FROM events e JOIN registrations r ON r.event_id=e.id JOIN commitments c ON c.registration_id=r.id WHERE c.id=$1', [params.id])).rows[0]
      : null;
    if (staffToken) {
      const staff = await resolveStaffCheckinToken({ pool: deps.pool, config: deps.config, staffToken });
      if (!staff || staff.eventId !== event?.id) return reply.code(403).send({ error: 'Staff pass unavailable for this event' });
      actors.set(req, staff.label);
      return;
    }
    const payoutBody = req.body as { organisationId?: string; eventId?: string } | undefined;
    const org = payout ? (req.method === 'GET' ? (req.query as { orgId?: string }).orgId : payoutBody?.organisationId)
      : orgRoute ? params.id : event?.organisation_id;
    if (!org || !user) return reply.code(403).send({ error: 'Select your organisation' });
    const member = (await deps.pool.query('SELECT role FROM memberships WHERE user_id=$1 AND organisation_id=$2', [user.id,org])).rows[0];
    const assignRoles = path === '/api/organisations/:id/members' && req.method === 'POST';
    if (!permits(member?.role, assignRoles ? 'assignRoles' : door ? 'door' : 'manage')) return reply.code(403).send({ error: 'Access denied' });
    if (payout && payoutBody?.eventId && !(await deps.pool.query('SELECT id FROM events WHERE id=$1 AND organisation_id=$2',[payoutBody.eventId,org])).rowCount) {
      return reply.code(403).send({ error: 'Select an event in your organisation' });
    }
    actors.set(req, user.id);
  });

  app.get('/openapi.json', async () => app.swagger());

  // Share concurrent probes. Public reads must not write topology snapshots.
  let probe: Promise<boolean> | undefined;
  function nodesReachable() {
    if (!probe) {
      probe = Promise.all([deps.hubNode.nodeInfo(), deps.organiserNode.nodeInfo()])
        .then(([hub, organiser]) => Boolean(hub.version && organiser.version))
        .catch(() => false)
        .finally(() => { setTimeout(() => { probe = undefined; }, 5000).unref(); });
    }
    return probe;
  }
  app.get('/health', async (_req, reply) => {
    const ok = await deps.pool.query('SELECT 1').then(nodesReachable).catch(() => false);
    return reply.code(ok ? 200 : 503).send({ ok });
  });

  // --- P2-01: Magic link auth, session & scoped check-in staff role ---
  const cookieFlags = 'Path=/; HttpOnly; SameSite=Lax' + (deps.config.publicWebUrl.startsWith('https:') ? '; Secure' : '');
  const providerRequest=z.object({provider:providers,link:z.boolean().default(false),proof:z.unknown().optional()});
  for(const action of ['challenge','complete']){
    app.post('/api/auth/identity/'+action,async(req,reply)=>{
      if(!enforceRateLimit(req,reply,'identity-'+action,60,600000))return;
      const parsed=providerRequest.safeParse(req.body);
      if(!parsed.success)return reply.code(400).send({error:'Choose a sign-in method.'});
      const {provider,link,proof}=parsed.data;
      if(provider==='google'&&(!clientId()||link))return reply.code(400).send({error:'Google sign-in is unavailable.'});
      const secret=deps.config.authSessionSecret;
      const origin=req.headers.origin||deps.config.publicWebUrl;
      const key='hasp_'+provider;
      const user=link?await resolveSessionFromHeader({pool:deps.pool,config:deps.config,recentForPayment:true,
        headerToken:req.headers['x-hasp-session'] as string|undefined}):null;
      if(link&&!user)return reply.code(401).send({error:'Sign in again before linking a wallet.'});
      if(action==='challenge'){
        const result=await challengeFor(deps.pool,secret,provider,origin,user?.id);
        reply.header('Set-Cookie',key+'='+result.cookie+'; '+cookieFlags+'; Max-Age=300');
        return {challenge:result.challenge};
      }
      try{
        const cookie=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(key+'='))?.slice(key.length+1);
        if(!cookie)throw Error();
        const nonce=await consume(deps.pool,secret,provider,origin,cookie,user?.id);
        const identity=provider==='google'?await googleIdentity(z.string().max(10000).parse(proof),nonce):await joyIdentity(proof,nonce);
        const auth=await finishIdentity(deps.pool,identity,secret,user?.id);
        if(!auth)return {linked:true};
        reply.header('Set-Cookie', 'hasp_session='+auth.sessionToken+'; '+cookieFlags+'; Max-Age=604800');
        return {user:auth.user};
      }catch{
        return reply.code(401).send({error:link?'Could not link this wallet. Check whether it belongs to another account.':'Could not verify sign-in. Please try again.'});
      }
    });
  }
  const emailTestOnly = testSender(deps.config.smtpFrom);
  app.post('/api/auth/code', async (req, reply) => {
    const parsed = MagicLinkSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Enter a valid email' });
    const email = parsed.data.email.trim().toLowerCase();
    if (!deliveryAllowed(deps.config.smtpFrom,email)) {
      return reply.code(403).send({error:'Email sign-in is unavailable for this address. Please continue with Google.'});
    }
    if (!enforceRateLimit(req, reply, 'send-code', 10, 3600_000)) return;
    if (!rateLimiter.check('cooldown:' + email, 1, 30_000).allowed ||
        !rateLimiter.check('send:' + email, 3, 600_000).allowed) {
      return reply.code(429).send({ error: 'Please wait before requesting another code.' });
    }
    try {
      await sendEmailCode(deps.pool, deps.config, mailer, email);
      return { sent: true };
    } catch {
      return reply.code(503).send({ error: 'Email delivery is unavailable. Try again later.' });
    }
  });

  app.post('/api/auth/code/verify', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'verify-code', 30, 600_000)) return;
    const parsed = MagicLinkSchema.extend({ displayName:z.string().trim().min(1).max(80).optional(), code: z.string().regex(/^\d{6}$/) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Enter the six digits from your email' });
    try {
      const { sessionToken, user } = await verifyMagicLinkToken({
        pool: deps.pool, config: deps.config, rawToken: parsed.data.code, displayName:parsed.data.displayName, email: parsed.data.email.trim().toLowerCase(),
      });
      reply.header('Set-Cookie', `hasp_session=${sessionToken}; ${cookieFlags}; Max-Age=604800`);
      return { user };
    } catch {
      return reply.code(401).send({ error: 'Code incorrect or expired. Request another if needed.' });
    }
  });

  app.post('/api/auth/magic-link', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'magic-link', 10, 60_000)) return;
    const parsed = MagicLinkSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    const res = await requestMagicLink({
      pool: deps.pool,
      config: deps.config,
      mailer,
      email: parsed.data.email,
    });
    return res;
  });

  app.post('/api/auth/verify', async (req, reply) => {
    const parsed = VerifyTokenSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    try {
      return await verifyMagicLinkToken({
        pool: deps.pool,
        config: deps.config,
        rawToken: parsed.data.token,
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/auth/sandbox-login', async (_req, reply) => {
    if (!deps.config.enableSandboxAuth) {
      return reply.status(403).send({ error: 'Sandbox auth disabled' });
    }
    const auth = await loginSandboxDemoOrganiser({ pool: deps.pool, config: deps.config });
    reply.header('Set-Cookie', `hasp_session=${auth.sessionToken}; ${cookieFlags}`);
    return auth;
  });

  app.get('/api/artwork/:digest',async(req,reply)=>{
    const {digest}=req.params as {digest:string};
    if(!/^[a-f0-9]{64}$/.test(digest))return reply.code(404).send();
    const result=await deps.pool.query(
      `SELECT webp FROM public_artwork WHERE digest=$1 AND
       (EXISTS(SELECT 1 FROM events WHERE cover_image_url=$2) OR
        EXISTS(SELECT 1 FROM organisations WHERE logo_url=$2))`,[digest,'/api/artwork/'+digest]);
    if(!result.rowCount)return reply.code(404).send();
    return reply.header('Cross-Origin-Resource-Policy','cross-origin').type('image/webp').send(result.rows[0].webp);
  });

  app.get('/api/profile',async(req,reply)=>{
    const user=await resolveSessionFromHeader({pool:deps.pool,config:deps.config,headerToken:req.headers['x-hasp-session'] as string|undefined});
    if(!user)return reply.code(401).send({error:'Sign in to edit your profile.'});
    const row=(await deps.pool.query('SELECT profile_photo FROM users WHERE id=$1',[user.id])).rows[0];
    return {displayName:user.displayName,photo:row.profile_photo?'data:image/webp;base64,'+row.profile_photo.toString('base64'):null};
  });
  app.put('/api/profile',imageLimit,async(req,reply)=>{
    const user=await resolveSessionFromHeader({pool:deps.pool,config:deps.config,headerToken:req.headers['x-hasp-session'] as string|undefined});
    if(!user)return reply.code(401).send({error:'Sign in to edit your profile.'});
    if(!enforceRateLimit(req,reply,'profile',30))return;
    const body=z.object({displayName:z.string().trim().min(1).max(80),photo:z.string().nullable().optional()}).safeParse(req.body);
    if(!body.success)return reply.code(400).send({error:'Enter a name of up to 80 characters.'});
    const photo=await picture(body.data.photo,'photo');
    await deps.pool.query(`UPDATE users SET display_name=$2,
      profile_photo=CASE WHEN $3 THEN $4 ELSE profile_photo END, updated_at=NOW() WHERE id=$1`,
      [user.id,body.data.displayName,photo!==undefined,photo??null]);
    return {saved:true};
  });

  app.get('/api/auth/session', async (req) => {
    const headerToken =
      (req.headers['x-hasp-session'] as string | undefined) ?? req.headers.authorization;
    const user = await resolveSessionFromHeader({
      pool: deps.pool,
      config: deps.config,
      headerToken,
    });
    const walletLinked=user?!!(await deps.pool.query("SELECT 1 FROM account_identities WHERE user_id=$1 AND provider='joyid'",[user.id])).rowCount:false;
    return { authenticated: Boolean(user), user, walletLinked, googleClientId:clientId(), emailTestOnly, emailConfigured: Boolean(mailer) && (!emailTestOnly || !!process.env.RESEND_TEST_RECIPIENT?.trim()), localDemo: deps.config.enableSandboxAuth && deps.config.enableSandbox };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    reply.header('Set-Cookie', `hasp_session=; ${cookieFlags}; Max-Age=0`);
    const headerToken =
      (req.headers['x-hasp-session'] as string | undefined) ?? req.headers.authorization;
    if (headerToken) {
      const user = await resolveSessionFromHeader({
        pool: deps.pool,
        config: deps.config,
        headerToken,
      });
      if (user) {
        await deps.pool.query('DELETE FROM user_sessions WHERE user_id = $1 AND token_hash = $2', [user.id, hashSecretToken(headerToken.replace(/^Bearer\s+/i, '').trim(), deps.config.authSessionSecret)]);
      }
    }
    return { loggedOut: true };
  });

  app.get('/api/staff/resolve', async (req, reply) => {
    const token =
      (req.headers['x-hasp-staff-token'] as string | undefined) ??
      ((req.query as { token?: string }).token ?? '');
    const resolved = await resolveStaffCheckinToken({
      pool: deps.pool,
      config: deps.config,
      staffToken: token,
    });
    if (!resolved) return reply.status(404).send({ error: 'Invalid or expired staff check-in link' });
    const ev = await deps.pool.query<{ slug: string; title: string }>(
      'SELECT slug, title FROM events WHERE id = $1',
      [resolved.eventId],
    );
    if (!ev.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    return { ...resolved, eventSlug: ev.rows[0].slug, eventTitle: ev.rows[0].title };
  });

  // --- P2-02 & P2-03: Events, creation validation, public directory & ICS ---
  app.get('/api/events', async () => {
    const res = await deps.pool.query(
      `SELECT e.*, o.name AS organisation_name, o.slug AS organisation_slug,
              COUNT(r.id) FILTER (WHERE r.status IN ('REGISTERED','PROMOTED')) AS registered_count,
              COUNT(r.id) FILTER (WHERE r.status = 'WAITLISTED') AS waitlisted_count
       FROM events e
       JOIN organisations o ON o.id = e.organisation_id
       LEFT JOIN registrations r ON r.event_id = e.id
       GROUP BY e.id, o.name, o.slug
       ORDER BY e.starts_at ASC`,
    );
    return { events: res.rows.map(({ online_checkin_code, ...event }) => event) };
  });

  app.post('/api/events', imageLimit, async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;

    const parsed = CreateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const body = parsed.data;
    const startsAt = new Date(body.startsAtIso);
    const endsAt = new Date(body.endsAtIso);
    const depositShannons =
      body.asset === 'CKB' ? ckbToShannons(body.depositCkb) : parseAssetAmount(body.depositCkb, body.asset);

    if (body.forfeitPolicy === 'split') {
      const sp = body.forfeitSplitJson;
      if (!sp || sp.organiserPct + sp.kickbackPct + sp.donationPct !== 100) {
        return reply.status(400).send({
          error: 'Split percentages must be provided and sum to 100%.',
        });
      }
    }

    const validation = validateEventCommitmentSettings({
      startsAtMs: startsAt.getTime(),
      endsAtMs: endsAt.getTime(),
      nowMs: Date.now(),
      mode: body.mode,
      depositShannons,
      lockWindowHours: body.lockWindowHours,
      graceMinutes: body.graceMinutes,
      cancelCutoffHours: body.cancelCutoffHours,
      maxProvenHoldMs: deps.config.provenMaxHoldDeltaMs,
      safetyMarginMs: deps.config.safetyMarginMs,
    });
    if (!validation.valid) {
      return reply.status(400).send({ error: validation.errors.join(' ') });
    }

    const flyer=(req.body as {flyer?:string}).flyer;
    if(flyer&&!enforceRateLimit(req,reply,'artwork',30))return;
    const artwork=await picture(flyer,'flyer');
    // Scope publish retries to the same account, even on a second API process.
    const hash = createHash('sha256').update(access.userId + ':' + (body.requestId ?? randomUUID())).digest('hex');
    const eventId = [hash.slice(0,8), hash.slice(8,12), '8'+hash.slice(13,16), 'a'+hash.slice(17,20), hash.slice(20,32)].join('-');
    const client = await deps.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [eventId]);
      const previous = await client.query('SELECT * FROM events WHERE id=$1',[eventId]);
      const target = previous.rows[0]?.organisation_id ?? body.organisationId;
      if (target) {
        const manager = await client.query(
          "SELECT 1 FROM memberships WHERE user_id=$1 AND organisation_id=$2 AND role IN ('owner','admin') FOR SHARE",
          [access.userId,target]);
        if (!manager.rowCount) {
          await client.query('ROLLBACK');
          return reply.code(403).send({error:'Choose an organisation you manage.'});
        }
      }
      if (previous.rowCount) {
        await client.query('COMMIT');
        return {event:previous.rows[0],warnings:validation.warnings};
      }
      const orgId = body.organisationId ?? randomUUID();
      if (!body.organisationId) {
        const orgSlug = `${body.organisationName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${orgId.slice(0, 6)}`;
        await client.query(
          `INSERT INTO organisations (id, slug, name, accent_color) VALUES ($1, $2, $3, '#9EB3F7')`,
          [orgId, orgSlug, body.organisationName],
        );

        await client.query("INSERT INTO memberships (id,organisation_id,user_id,role) VALUES ($1,$2,$3,'owner')", [randomUUID(),orgId,access.userId]);

      }
      const slug = `${body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${eventId.slice(0, 6)}`;

      await client.query(
        `INSERT INTO events
         (id, organisation_id, slug, title, description, event_type, location_or_url, timezone, starts_at, ends_at, capacity, mode, deposit_amount_shannons, asset, lock_window_hours, grace_minutes, cancel_cutoff_hours, forfeit_policy, forfeit_split_json, donation_destination, waiver_min_shows, recurrence_rule, shard_channel_count, credit_toward_bill, experiment_enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19::jsonb, $20, $21, $22, $23, $24, $25)`,
        [
          eventId,
          orgId,
          slug,
          body.title,
          body.description,
          body.eventType,
          body.locationOrUrl,
          body.timezone,
          startsAt,
          endsAt,
          body.capacity,
          body.mode,
          depositShannons.toString(),
          body.asset,
          body.lockWindowHours,
          body.graceMinutes,
          body.cancelCutoffHours,
          body.forfeitPolicy,
          JSON.stringify(body.forfeitSplitJson ?? {}),
          body.donationDestination ?? '',
          body.waiverMinShows ?? null,
          body.recurrenceRule,
          body.shardChannelCount,
          body.creditTowardBill,
          body.experimentEnabled,
        ],
      );

      if (deps.config.enableSandbox && deps.config.enableSandboxAuth && (req.body as { demo?: boolean }).demo === true) {
        await client.query('UPDATE events SET is_demo=TRUE WHERE id=$1', [eventId]);
      }
      if(artwork)await client.query('UPDATE events SET cover_image_url=$2 WHERE id=$1',[eventId,await storeArtwork(client,artwork)]);
      const created = await client.query('SELECT * FROM events WHERE id = $1', [eventId]);
      await client.query('COMMIT');
      return reply.status(201).send({event:created.rows[0],warnings:validation.warnings});
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  app.patch('/api/events/:slug/flyer',imageLimit,async(req,reply)=>{
    if(!enforceRateLimit(req,reply,'artwork',30))return;
    const {slug}=req.params as {slug:string};
    const flyer=await picture((req.body as {flyer?:unknown})?.flyer,'flyer');
    if(flyer===undefined)return reply.code(400).send({error:'Choose a flyer or remove the current one.'});
    const url=await storeArtwork(deps.pool,flyer);
    const changed=await deps.pool.query('UPDATE events SET cover_image_url=$2,updated_at=NOW() WHERE slug=$1 RETURNING id',[slug,url]);
    if(!changed.rowCount)return reply.code(404).send({error:'Event unavailable.'});
    return {cover_image_url:url};
  });

  app.get('/api/events/:slug', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query(
      `SELECT e.*, o.name AS organisation_name, o.logo_url AS organisation_logo, o.description AS organisation_description
       FROM events e
       JOIN organisations o ON o.id = e.organisation_id
       WHERE e.slug = $1`,
      [slug],
    );
    const event = evRes.rows[0];
    if (!event) return reply.status(404).send({ error: 'Event not found' });

    const countsRes = await deps.pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('REGISTERED','PROMOTED'))::int AS registered_count,
         COUNT(*) FILTER (WHERE status = 'WAITLISTED')::int AS waitlisted_count
       FROM registrations WHERE event_id = $1`,
      [event.id],
    );
    delete event.online_checkin_code;
    return {
      event, counts: countsRes.rows[0],
      localDemo: Boolean(event.is_demo && deps.config.enableSandboxAuth && deps.config.enableSandbox),
    };
  });

  app.get('/api/events/:slug/calendar.ics', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{
      id: string;
      slug: string;
      title: string;
      description: string;
      location_or_url: string;
      starts_at: Date;
      ends_at: Date;
    }>('SELECT * FROM events WHERE slug = $1', [slug]);
    const ev = evRes.rows[0];
    if (!ev) return reply.status(404).send({ error: 'Event not found' });

    const ics = generateIcsEvent({
      uid: ev.id,
      title: ev.title,
      description: ev.description,
      location: ev.location_or_url || 'Online',
      startsAt: ev.starts_at,
      endsAt: ev.ends_at,
      url: `${deps.config.publicWebUrl}/events/${ev.slug}`,
    });
    reply.header('Content-Type', 'text/calendar; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${ev.slug}.ics"`);
    return ics;
  });

  app.post('/api/events/:slug/rsvp', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'rsvp', 30, 60_000)) return;
    const { slug } = req.params as { slug: string };
    const parsed = RsvpSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const localDemo = deps.config.enableSandboxAuth && deps.config.enableSandbox &&
      (await deps.pool.query('SELECT 1 FROM events WHERE slug=$1 AND is_demo', [slug])).rowCount;
    if (!localDemo) {
      const user = await resolveSessionFromHeader({pool: deps.pool, config: deps.config, headerToken: req.headers['x-hasp-session'] as string | undefined});
      if (!user || user.email.toLowerCase() !== parsed.data.email?.toLowerCase()) {
        return reply.code(401).send({ error: 'Sign in with your RSVP email before reserving a seat.' });
      }
      parsed.data.email = user.email;
    }
    if (!localDemo && !parsed.data.email && !parsed.data.telegramHandle) {
      return reply.status(400).send({ error: 'Either email or telegramHandle is required' });
    }

    const client = await deps.pool.connect();
    let commitmentId: string;
    let registrationStatus: 'REGISTERED' | 'WAITLISTED';
    let shouldInviteImmediately = false;

    try {
      await client.query('BEGIN');
      const evRes = await client.query<{
        id: string;
        status: string;
        capacity: number|null;
        starts_at: Date;
        ends_at: Date;
        lock_window_hours: number;
        grace_minutes: number;
        cancel_cutoff_hours: number;
        mode: string;
        experiment_enabled: boolean;
        experiment_deposit_ratio: string;
        organisation_id: string;
        is_demo: boolean;
        waiver_min_shows: number | null;
      }>('SELECT * FROM events WHERE slug = $1 FOR UPDATE', [slug]);
      const ev = evRes.rows[0];
      if (!ev) {
        await client.query('ROLLBACK');
        return reply.status(404).send({ error: 'Event not found' });
      }
      if (ev.status !== 'published' || ev.ends_at.getTime() <= Date.now()) {
        await client.query('ROLLBACK');
        return reply.status(400).send({ error: 'This event is no longer accepting reservations.' });
      }

      // The event row lock serialises double taps and retries for the same reservation.
      if (parsed.data.requestId || parsed.data.email) {
        const prior = await client.query(
          `SELECT r.status AS registration_status, c.id, c.state FROM registrations r
           JOIN commitments c ON c.registration_id=r.id
           WHERE r.event_id=$1 AND ((r.request_id=$2 AND LOWER(r.attendee_email) IS NOT DISTINCT FROM $3)
             OR ($3 IS NOT NULL AND LOWER(r.attendee_email)=$3 AND r.status <> 'CANCELLED'))
           ORDER BY r.created_at DESC LIMIT 1`,
          [ev.id, parsed.data.requestId ?? null, parsed.data.email?.toLowerCase() ?? null],
        );
        if (prior.rows[0]) {
          await client.query('COMMIT');
          const { registration_status, ...commitment } = prior.rows[0];
          return { registrationStatus: registration_status, commitment };
        }
      }
      // Keep the queue ahead of new RSVPs while a vacancy awaits promotion.
      const inventory = await client.query<{ active: number; last_position: number | null }>(
        `SELECT COUNT(*) FILTER (WHERE status IN ('REGISTERED','PROMOTED'))::int AS active,
                MAX(COALESCE(waitlist_position,0)) FILTER (WHERE status='WAITLISTED') AS last_position
         FROM registrations WHERE event_id=$1`,
        [ev.id],
      );
      const { active, last_position } = inventory.rows[0]!;
      const isFull = ev.capacity!==null && (active >= ev.capacity || last_position !== null);
      registrationStatus = isFull ? 'WAITLISTED' : 'REGISTERED';
      const waitlistPos = isFull ? (last_position ?? 0) + 1 : null;

      const ident = parsed.data.email?.trim().toLowerCase() || parsed.data.telegramHandle?.trim().toLowerCase() || '';
      const expFlagEnabled = await isFeatureFlagEnabled(deps.pool, 'experiment_mode', true).catch(() => true);
      const experimentArm =
        !isFull && ev.experiment_enabled && expFlagEnabled
          ? assignExperimentArm({
              seedKey: `${ev.id}:${ident}`,
              depositRatio: Number(ev.experiment_deposit_ratio ?? 0.5),
            })
          : null;

      let depositWaived = false;
      let waiverReason: string | null = null;
      const waiverEnabled = await isFeatureFlagEnabled(deps.pool, 'reliability_waivers', true).catch(() => true);
      if (waiverEnabled && ev.waiver_min_shows && parsed.data.email && !isFull) {
        const rel = await client.query<{ shows_count: number; noshows_count: number; opted_out: boolean }>(
          `SELECT COUNT(DISTINCT e.id) FILTER (WHERE ch.id IS NOT NULL)::int AS shows_count,
                  COUNT(DISTINCT e.id) FILTER (WHERE c.state IN ('FORFEITED','PAID_OUT'))::int AS noshows_count,
                  COALESCE((SELECT opted_out FROM reliability WHERE subject_hash=$1), FALSE) AS opted_out
           FROM registrations r
           JOIN events e ON e.id=r.event_id
           JOIN commitments c ON c.registration_id=r.id
           LEFT JOIN checkins ch ON ch.id=c.checkin_id AND ch.commitment_id=c.id
           WHERE e.organisation_id=$2 AND e.is_demo=$3 AND e.id<>$4
             AND LOWER(r.attendee_email)=$5 AND e.status <> 'cancelled'`,
          [hashReliabilitySubject(ident),ev.organisation_id,ev.is_demo,ev.id,ident],
        );
        if (rel.rows[0]) {
          const check = isDepositWaivedForAttendee({
            showsCount: rel.rows[0].shows_count,
            noshowsCount: rel.rows[0].noshows_count,
            optedOut: rel.rows[0].opted_out,
            waiverMinShows: ev.waiver_min_shows,
          });
          depositWaived = check.waived;
          waiverReason = check.reason ?? null;
        }
      }

      const regId = randomUUID();
      const nonce = randomBytes(16).toString('hex');
      await client.query(
        `INSERT INTO registrations (id, event_id, attendee_name, attendee_email, telegram_handle, status, waitlist_position, checkin_secret_nonce, experiment_arm, deposit_waived, waiver_reason, request_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          regId,
          ev.id,
          parsed.data.name,
          parsed.data.email ?? null,
          parsed.data.telegramHandle ?? null,
          registrationStatus,
          waitlistPos,
          nonce,
          experimentArm,
          depositWaived,
          waiverReason,
          parsed.data.requestId ?? null,
        ],
      );

      if (experimentArm) {
        await client.query(
          `INSERT INTO experiments (id, event_id, registration_id, arm) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
          [randomUUID(), ev.id, regId, experimentArm],
        );
      }

      commitmentId = randomUUID();
      const graceEndsAt = new Date(ev.ends_at.getTime() + ev.grace_minutes * 60_000);
      const cancelCutoffAt = new Date(ev.starts_at.getTime() - ev.cancel_cutoff_hours * 3600_000);
      const lockWindowClosesAt = ev.ends_at;
      const initialState = isFull ? 'WAITLISTED' : 'REGISTERED';

      await client.query(
        `INSERT INTO commitments
         (id, registration_id, state, event_starts_at, event_ends_at, grace_ends_at, cancel_cutoff_at, lock_window_closes_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          commitmentId,
          regId,
          initialState,
          ev.starts_at,
          ev.ends_at,
          graceEndsAt,
          cancelCutoffAt,
          lockWindowClosesAt,
        ],
      );

      await client.query('COMMIT');

      const lockWindowOpensAtMs = ev.starts_at.getTime() - ev.lock_window_hours * 3600_000;
      shouldInviteImmediately =
        !isFull &&
        ev.mode !== 'baseline_off' &&
        experimentArm !== 'reminder_only' &&
        !depositWaived &&
        (ev.mode === 'lock_at_rsvp' || Date.now() >= lockWindowOpensAtMs);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    if (shouldInviteImmediately) {
      await service.applyTransition(commitmentId, {
        action: 'INVITE_TO_LOCK',
        idempotencyKey: `rsvp-invite:${commitmentId}`,
        actor: { kind: 'system', id: 'rsvp-flow' },
        nowMs: Date.now(),
      });
    }

    await service
      .notifyCommitmentLifecycle(
        commitmentId,
        registrationStatus === 'WAITLISTED' ? 'waitlist_joined' : 'rsvp_confirmation',
      )
      .catch(() => undefined);

    const cmt = await deps.pool.query('SELECT * FROM commitments WHERE id = $1', [commitmentId]);
    return reply.status(201).send({
      registrationStatus,
      commitment: cmt.rows[0],
    });
  });

  app.get('/api/events/:slug/attendees', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const { q, state } = req.query as { q?: string; state?: string };
    const evRes = await deps.pool.query(
      'SELECT id, organisation_id, title, status, grace_minutes, starts_at, ends_at, online_checkin_code FROM events WHERE slug = $1',
      [slug],
    );
    const ev = evRes.rows[0];
    if (!ev) return reply.status(404).send({ error: 'Event not found' });

    const conds: string[] = ['r.event_id = $1'];
    const params: unknown[] = [ev.id];
    if (state && state !== 'ALL') {
      params.push(state);
      conds.push(`c.state = $${params.length}`);
    }
    if (q?.trim()) {
      params.push(`%${q.trim().toLowerCase()}%`);
      conds.push(
        `(LOWER(r.attendee_name) LIKE $${params.length} OR LOWER(COALESCE(r.attendee_email,'')) LIKE $${params.length})`,
      );
    }

    const rows = await deps.pool.query(
      `SELECT r.id AS registration_id, r.attendee_name, r.attendee_email, r.telegram_handle,
              r.status AS registration_status, queue.place AS waitlist_position, r.claim_expires_at,
              c.id AS commitment_id, c.state AS commitment_state, c.payment_hash,
              r.deposit_waived, r.experiment_arm,
              EXISTS (SELECT 1 FROM checkins ch WHERE ch.id=c.checkin_id AND ch.commitment_id=c.id) AS attended,
              c.grace_ends_at, c.invoice_expires_at, c.release_latency_ms, c.updated_at
       FROM registrations r
       JOIN commitments c ON c.registration_id = r.id
       LEFT JOIN (
         SELECT id, (ROW_NUMBER() OVER (ORDER BY waitlist_position,created_at,id))::int AS place
         FROM registrations WHERE event_id=$1 AND status='WAITLISTED'
       ) queue ON queue.id=r.id
       WHERE ${conds.join(' AND ')}
       ORDER BY r.created_at ASC
       LIMIT 500`,
      params,
    );
    return { event: ev, attendees: rows.rows };
  });

  app.get('/api/events/:slug/venue-qr', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    return service.generateVenueQrToken(evRes.rows[0].id);
  });

  app.post('/api/events/:slug/staff-links', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const label = ((req.body as { label?: string } | undefined)?.label ?? 'Door Staff').slice(0, 64);
    return createStaffCheckinLink({
      pool: deps.pool,
      config: deps.config,
      eventId: evRes.rows[0].id,
      label,
    });
  });

  app.post('/api/events/:slug/reminders', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    return service.sendBulkReminders(evRes.rows[0].id);
  });

  app.post('/api/events/:slug/checkin-batch', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });

    const body = req.body as {
      items?: Array<{
        commitmentId?: string;
        personalToken?: string;
        method?: 'staff_scan' | 'manual_override';
        overrideReason?: string;
      }>;
    };
    if(!Array.isArray(body?.items)||!body.items.length||body.items.length>500||
       body.items.some(i=>!i||typeof i!=='object'||(i.personalToken!==undefined&&typeof i.personalToken!=='string'))){
      return reply.code(400).send({error:'Send between 1 and 500 ticket scans.'});
    }
    const results = [];
    for (const item of body.items) {
      let cmtId = item.commitmentId;
      if (!cmtId && item.personalToken?.startsWith('hasp1.')) {
        cmtId = item.personalToken.split('.')[1];
      }
      if (!cmtId) {
        results.push({ ok: false, error: 'Missing commitmentId/token' });
        continue;
      }
      try {
        const linked = await deps.pool.query('SELECT 1 FROM commitments c JOIN registrations r ON r.id=c.registration_id WHERE c.id=$1 AND r.event_id=$2', [cmtId,evRes.rows[0].id]);
        if (!linked.rowCount) throw new Error('Ticket does not belong to this event');
        const res = await service.checkInAndRelease({
          commitmentId: cmtId,
          method: item.method ?? (item.personalToken ? 'staff_scan' : 'manual_override'),
          personalToken: item.personalToken,
          overrideReason: item.overrideReason,
          actor: { kind: 'staff', id: actors.get(req)! },
        });
        results.push({ ok: true, ...res });
      } catch (err) {
        results.push({
          ok: false,
          commitmentId: cmtId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return { processed: results.length, results };
  });

  app.post('/api/events/:slug/settle-noshows', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const reason = (req.body as { reason?: string } | undefined)?.reason;
    return service.batchSettleNoShows(
      evRes.rows[0].id,
      { kind: 'organiser', id: access.actorId },
      reason,
    );
  });

  app.post('/api/events/:slug/cancel', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const reason = (req.body as { reason?: string } | undefined)?.reason;
    return service.cancelEventAndReleaseAll(
      evRes.rows[0].id,
      { kind: 'organiser', id: access.actorId },
      reason,
    );
  });

  app.get('/api/events/:slug/analytics', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string; organisation_id: string }>(
      'SELECT id, organisation_id FROM events WHERE slug = $1',
      [slug],
    );
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const [analytics, payouts, experimentComparison] = await Promise.all([
      getEventAnalytics(deps.pool, evRes.rows[0].id),
      getOrganisationPayoutSummary(deps.pool, evRes.rows[0].organisation_id),
      getExperimentComparison(deps.pool, evRes.rows[0].id),
    ]);
    return { analytics, payouts, experimentComparison };
  });

  // --- Commitments lifecycle & attendee endpoints ---
  const browserEvidence=new JsonlEvidenceSink(join(dirname(deps.config.evidenceFilePath),'browser-rpc.jsonl'));
  app.post('/api/commitments/:id/wallet', async(req,reply)=>{
    const user=await resolveSessionFromHeader({pool:deps.pool,config:deps.config,headerToken:req.headers['x-hasp-session'] as string|undefined});
    if(!user)return reply.code(401).send({error:'Sign in to use your wallet.'});
    if(!rateLimiter.check('wallet:'+user.id,100,60000).allowed)return reply.code(429).send({error:'Wait a minute.'});
    if((req.body as {route?:boolean})?.route===true){
      const asset=(await deps.pool.query(`SELECT e.asset FROM commitments c JOIN registrations r ON r.id=c.registration_id
        JOIN events e ON e.id=r.event_id WHERE c.id=$1`,[(req.params as {id:string}).id])).rows[0]?.asset;
      if(!asset)return reply.code(404).send({error:'Missing ticket'});
      const script=getUdtScriptForAsset(asset);
      const [hub,organiser]=await Promise.all([deps.hubNode.nodeInfo(),deps.organiserNode.nodeInfo()]);
      const channels=await deps.hubNode.listChannels({pubkey:organiser.pubkey});
      const path=channels.channels.find(c=>c.enabled&&c.pubkey===organiser.pubkey&&
        c.funding_udt_type_script?.args===script?.args&&c.funding_udt_type_script?.code_hash===script?.code_hash&&
        c.funding_udt_type_script?.hash_type===script?.hash_type&&
        (typeof c.state==='string'?c.state:c.state.state_name)==='ChannelReady');
      if(!path?.channel_outpoint)return reply.code(503).send({error:'No active '+asset+' route.'});
      return {asset,script:script??null,pubkey:hub.pubkey,channel_outpoint:path.channel_outpoint,
        fee_rate:path.tlc_fee_proportional_millionths,tlc_expiry_delta:path.tlc_expiry_delta};
    }
    const evidence=z.object({
      method:z.enum(['node_info','list_peers','connect_peer','open_channel','list_channels','send_payment','get_payment']),
      durationMs:z.number().int().min(0).max(3600000),ok:z.boolean(),
      nodeVersion:z.string().regex(/^[0-9.]{1,12}(-rc[0-9]+)?$/),
      asset:z.enum(['CKB','HUSD','SUSD','RUSD']).default('HUSD'),
      count:z.number().int().nonnegative().optional(),
      status:z.enum(['ChannelReady','Created','Inflight','Success','Failed','pending']).optional()
    }).safeParse(req.body);
    if(evidence.success){
      const {count,status,asset,...meta}=evidence.data;
      await browserEvidence.write({...meta,nodeLabel:'browser-self-report',timestamp:new Date().toISOString(),
        request:{asset},response:{count,status}});
      return {ok:true};
    }
    const input=z.object({args:z.string().regex(/^0x[a-f0-9]{40}$/),peer:z.string().regex(/^0[23][a-f0-9]{64}$/)}).safeParse(req.body);
    if(!input.success)return reply.code(400).send({error:'Invalid wallet details.'});
    try{return await fundBrowser(deps.pool,deps.hubNode,user.id,(req.params as {id:string}).id,input.data.args,input.data.peer)}
    catch(err){
      req.log.warn({reason:err instanceof Error && ['disabled','different wallet','ineligible','peer offline','issuer mismatch','wrong network'].includes(err.message)?err.message:'testnet unavailable'},'Wallet grant unavailable');
      return reply.code(409).send({error:'Test funding unavailable. Use the same browser or another Fiber wallet.'});
    }
  });

  app.get('/api/commitments/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const cmtRes = await deps.pool.query(
      `SELECT c.*, r.attendee_name, r.attendee_email, r.telegram_handle, r.status AS registration_status,
              CASE WHEN r.status='WAITLISTED' THEN (
                SELECT COUNT(*)::int FROM registrations q WHERE q.event_id=r.event_id
                AND q.status='WAITLISTED' AND (q.waitlist_position,q.created_at,q.id)
                <= (r.waitlist_position,r.created_at,r.id)
              ) END AS waitlist_position, r.claim_expires_at, r.checkin_secret_nonce, r.event_id,
              r.experiment_arm, r.deposit_waived, r.waiver_reason, r.credit_applied_shannons,
              o.name AS organisation_name, e.cover_image_url, o.logo_url AS organisation_logo, e.slug AS event_slug, e.title AS event_title, e.deposit_amount_shannons, e.asset,
              e.starts_at AS event_starts_at, e.ends_at AS event_ends_at, e.location_or_url,
              e.status AS event_status, e.grace_minutes, e.cancel_cutoff_hours, e.credit_toward_bill,
              c.event_starts_at - e.lock_window_hours * interval '1 hour' AS lock_window_opens_at,
              e.is_demo, e.mode AS event_mode, e.forfeit_policy, e.online_checkin_code
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       JOIN organisations o ON o.id = e.organisation_id
       WHERE c.id = $1`,
      [id],
    );
    const row = cmtRes.rows[0] as
      | {
          id: string;
          event_id: string;
          checkin_secret_nonce: string;
          online_checkin_code?: string | null;
          [key: string]: unknown;
        }
      | undefined;
    if (!row) return reply.status(404).send({ error: 'Commitment not found' });

    const personalCheckinToken = service.generatePersonalQrToken(
      row.id,
      row.event_id,
      row.checkin_secret_nonce,
    );
    const {
      checkin_secret_nonce: _omitNonce,
      online_checkin_code: rawOnlineCode,
      ...safeCommitment
    } = row;

    const [invRes, auditRes, attRes] = await Promise.all([
      deps.pool.query(
        'SELECT payment_hash, invoice_address, amount_raw, asset, fiber_status, final_expiry_at FROM invoices WHERE commitment_id = $1 ORDER BY created_at DESC LIMIT 1',
        [id],
      ),
      deps.pool.query('SELECT from_state,to_state,action,occurred_at FROM audit_log WHERE commitment_id = $1 ORDER BY occurred_at ASC', [
        id,
      ]),
      deps.pool.query('SELECT tip_block_number, tip_block_hash, attestation_digest, tx_hash, status FROM ckb_attestations WHERE commitment_id = $1', [id]),
    ]);

    return {
      commitment: { ...safeCommitment, localDemo: deps.config.enableSandboxAuth && deps.config.enableSandbox && row.is_demo === true, demoPayment: deps.config.enableSandbox && row.is_demo === true, hasOnlineCode: Boolean(rawOnlineCode) },
      personalCheckinToken,
      invoice: invRes.rows[0] ?? null,
      auditLog: auditRes.rows,
      attestation: attRes.rows[0] ?? null,
    };
  });

  app.post('/api/commitments/:id/lock-invoice', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'lock-invoice', 20, 60_000)) return;
    const { id } = req.params as { id: string };
    try {
      const invoice = await service.createOrGetLockInvoice(id, {
        kind: 'attendee',
        id: 'attendee-web',
      });
      return { invoice };
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/sync', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const updated = await service.syncInvoiceState(id);
      return { synced: true, commitment: updated };
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/sandbox-pay', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'sandbox-pay', 20, 60_000)) return;
    const { id } = req.params as { id: string };
    try {
      if (!deps.config.enableSandbox || !(await deps.pool.query(
        'SELECT 1 FROM commitments c JOIN registrations r ON r.id=c.registration_id JOIN events e ON e.id=r.event_id WHERE c.id=$1 AND e.is_demo', [id])).rowCount) {
        return reply.code(404).send({ error: 'Demo funds unavailable' });
      }
      return await service.sandboxPayHoldInvoice(id);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/checkin', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'checkin', 40, 60_000)) return;
    const { id } = req.params as { id: string };
    const parsed = CheckinSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });

    try {
      return await service.checkInAndRelease({
        commitmentId: id,
        method: parsed.data.method,
        venueToken: parsed.data.venueToken,
        personalToken: parsed.data.personalToken,
        onlineCode: parsed.data.onlineCode,
        overrideReason: parsed.data.overrideReason,
        softSignals: parsed.data.softSignals,
        actor: {
          kind: parsed.data.method === 'venue_qr' || parsed.data.method === 'online_code' ? 'attendee' : 'staff',
          id: actors.get(req) ?? id,
        },
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/cancel-early', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return await service.cancelEarlyAndRelease(id, {
        kind: 'attendee',
        id: 'attendee-web',
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/drop-seat', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return await service.dropSeatAndPromote(id, {
        kind: 'attendee',
        id: 'attendee-web',
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/forgive', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const parsed = ForgiveSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    try {
      return await service.forgiveNoShow(
        id,
        { kind: 'organiser', id: access.actorId },
        parsed.data.reason,
      );
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/forfeit', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const parsed = ForfeitSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    try {
      return await service.forfeitNoShow(
        id,
        { kind: 'organiser', id: access.actorId },
        parsed.data.reason,
      );
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // --- P2-09: Organiser Balance & Real Fiber Payouts ---
  app.get('/api/organiser/payouts', async (req) => {
    // The membership hook requires and checks this exact organisation.
    const { orgId } = req.query as { orgId: string };
    return getOrganisationPayoutSummary(deps.pool, orgId);
  });

  app.post('/api/organiser/payouts', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const parsed = PayoutSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });

    const orgId=parsed.data.organisationId;
    if (!orgId) return reply.status(400).send({error:'Select an organisation.'});

    try {
      return await executeOrganiserPayout({
        allowDemo:deps.config.enableSandbox && deps.config.enableSandboxAuth,
        pool: deps.pool,
        organiserNode: deps.organiserNode,
        attendeeSandboxNode: deps.attendeeSandboxNode,
        commitmentService: service,
        orgId,
        eventId: parsed.data.eventId,
        destinationInvoice: parsed.data.destinationInvoice,
        sandboxPayout: parsed.data.sandboxPayout,
        amountCkb: parsed.data.amountCkb,
        actor: { kind: 'organiser', id: access.actorId },
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // --- P2-12, P2-13, P2-15, P2-16: Notifications Preview, Admin Console & Judge Sandbox ---
  app.get('/api/notifications/preview', async () => {
    const res = await deps.pool.query(
      'SELECT id, channel, template, recipient, status, payload, created_at, sent_at FROM notifications ORDER BY created_at DESC LIMIT 30',
    );
    return { notifications: res.rows };
  });

  app.get('/api/admin/overview', async () => {
    const [topology, killSwitch, reconRuns, jobs, notificationsCount] = await Promise.all([
      snapshotNodesAndChannels(deps.pool, [
        { id: 'hub', label: 'Hasp Hub', rpcUrl: deps.config.hubRpcUrl, client: deps.hubNode },
        {
          id: 'organiser',
          label: 'Organiser / Settlement',
          rpcUrl: deps.config.organiserRpcUrl,
          client: deps.organiserNode,
        },
        {
          id: 'attendee-sandbox',
          label: 'Attendee Sandbox',
          rpcUrl: deps.config.attendeeSandboxRpcUrl,
          client: deps.attendeeSandboxNode,
        },
      ]),
      getKillSwitch(deps.pool),
      deps.pool.query('SELECT * FROM reconciliation_runs ORDER BY ran_at DESC LIMIT 10'),
      deps.pool.query('SELECT * FROM jobs ORDER BY created_at DESC LIMIT 20'),
      deps.pool.query<{ status: string; cnt: number }>(
        'SELECT status, COUNT(*)::int AS cnt FROM notifications GROUP BY status',
      ),
    ]);

    return {
      ...topology,
      killSwitch,
      reconciliationRuns: reconRuns.rows,
      recentJobs: jobs.rows,
      notificationCounts: notificationsCount.rows,
    };
  });

  app.post('/api/admin/reconcile', async () => {
    return runReconciliation(deps.pool, deps.organiserNode, Date.now());
  });

  app.post('/api/admin/kill-switch', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const parsed = KillSwitchSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    return setKillSwitch(deps.pool, parsed.data.enabled, parsed.data.reason);
  });

  app.post('/api/admin/jobs/:id/retry', async (req) => {
    const { id } = req.params as { id: string };
    const changed = await deps.pool.query(
      `UPDATE jobs SET status = 'PENDING', last_error = NULL, run_at = NOW() WHERE id = $1 AND status = 'FAILED' AND job_type IN ('reconcile','lock_reminder_24h','lock_reminder_3h')`,
      [id],
    );
    return { queued: changed.rowCount === 1 };
  });

  app.post('/api/sandbox/reset', async (_req, reply) => {
    try {
      // Reset is not a payment operation. Resolve all outstanding holds through the engine first.
      const seed = await seedDemoData(deps.pool, { resetDemoEvent: true });
      return { reset: true, seed };
    } catch {
      return reply.code(409).send({error:'Demo reset unavailable. Check for unresolved deposits.'});
    }
  });

  // --- Phase 3 Differentiators & Stretch Routes ---
  app.post('/api/events/:slug/online-code', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const requestedCode = (req.body as { code?: string } | undefined)?.code?.trim().toUpperCase();
    const code = requestedCode && requestedCode.length >= 3 ? requestedCode : `HASP-${randomBytes(2).toString('hex').toUpperCase()}`;
    const upd = await deps.pool.query(
      `UPDATE events SET online_checkin_code = $2, online_code_revealed_at = NOW(), updated_at = NOW() WHERE slug = $1 RETURNING id, slug, online_checkin_code, online_code_revealed_at`,
      [slug, code],
    );
    if (!upd.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    return upd.rows[0];
  });

  app.post('/api/commitments/:id/online-signal', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { signal } = req.body as { signal?: 'join_click' | 'heartbeat' };
    const cmt = await deps.pool.query<{ registration_id: string }>('SELECT registration_id FROM commitments WHERE id = $1', [id]);
    if (!cmt.rows[0]) return reply.status(404).send({ error: 'Commitment not found' });
    if (signal === 'join_click') {
      await deps.pool.query('UPDATE registrations SET join_link_clicked_at = NOW(), updated_at = NOW() WHERE id = $1', [cmt.rows[0].registration_id]);
    } else {
      await deps.pool.query('UPDATE registrations SET last_heartbeat_at = NOW(), updated_at = NOW() WHERE id = $1', [cmt.rows[0].registration_id]);
    }
    return { recorded: true, signal: signal ?? 'heartbeat' };
  });

  app.post('/api/events/:slug/policy-payout', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const ev = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [slug]);
    if (!ev.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const parsed=z.object({donationInvoice:z.string().trim().max(8192).optional()}).safeParse(req.body??{});
    if(!parsed.success)return reply.code(400).send({error:'Check the community payment request.'});
    const {donationInvoice}=parsed.data;
    try {
      return await executePolicySettlementPayouts({
        allowDemo:deps.config.enableSandbox && deps.config.enableSandboxAuth,
        pool: deps.pool,
        organiserNode: deps.organiserNode,
        attendeeSandboxNode: deps.attendeeSandboxNode,
        commitmentService: service,
        eventId: ev.rows[0].id,
        donationInvoice,
        actor: { kind: 'organiser', id: access.actorId },
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/apply-credit', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const { billTotalCkb } = (req.body ?? {}) as { billTotalCkb?: string };
    try {
      const billRaw = ckbToShannons(billTotalCkb ?? '5').toString();
      return await applyAppointmentCredit(deps.pool, id, billRaw);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/attestation', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return await createOrGetCkbAttestation({
        pool: deps.pool,
        config: deps.config,
        commitmentId: id,
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/events/:slug/clone', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const body = (req.body ?? {}) as { shiftDays?: number; title?: string; asTemplate?: boolean };
    try {
      const cloned = await cloneOrRecurEvent({
        pool: deps.pool,
        sourceSlug: slug,
        limits: deps.config,
        shiftDays: body.shiftDays,
        titleOverride: body.title,
        asTemplate: body.asTemplate,
      });
      return reply.status(201).send(cloned);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/events/:slug/export.csv', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const ev = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [slug]);
    if (!ev.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const csv = await exportEventAttendeesCsv(deps.pool, ev.rows[0].id);
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${slug}-attendees.csv"`);
    return csv;
  });

  app.post('/api/events/:slug/digest', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const ev = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [slug]);
    if (!ev.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const analytics = await getEventAnalytics(deps.pool, ev.rows[0].id);
    const recipient = z.string().trim().email().max(254).safeParse((req.body as {email?:string}|undefined)?.email ?? access.actorId);
    if(!recipient.success)return reply.code(400).send({error:'Enter a valid email.'});
    const recipientEmail = recipient.data;
    return sendPostEventDigest({
      pool: deps.pool,
      mailer,
      config: deps.config,
      eventId: ev.rows[0].id,
      recipientEmail,
      summary: analytics,
    });
  });

  app.get('/api/organisations', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const res = await deps.pool.query("SELECT o.*, m.role FROM organisations o JOIN memberships m ON m.organisation_id=o.id WHERE m.user_id=$1 AND m.role IN ('owner','admin') ORDER BY o.created_at ASC", [access.userId]);
    return { organisations: res.rows };
  });

  app.patch('/api/organisations/:id/branding', imageLimit, async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      name?: string;
      accentColor?: string;
      logoUrl?: string;
      logo?: string|null;
      description?: string;
      websiteUrl?: string;
      payoutDestination?: string;
    };
    if(!enforceRateLimit(req,reply,'artwork',30))return;
    const logo=await storeArtwork(deps.pool,await picture(body.logo,'logo'));
    const res = await deps.pool.query(
      `UPDATE organisations
       SET name = COALESCE($2, name),
           accent_color = COALESCE($3, accent_color),
           logo_url = CASE WHEN $8 THEN $4 ELSE logo_url END,
           description = COALESCE($5, description),
           website_url = COALESCE($6, website_url),
           payout_destination = COALESCE($7, payout_destination),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, body.name ?? null, body.accentColor ?? null, logo===undefined?body.logoUrl??null:logo, body.description ?? null, body.websiteUrl ?? null, body.payoutDestination ?? null,logo!==undefined||body.logoUrl!==undefined],
    );
    if (!res.rows[0]) return reply.status(404).send({ error: 'Organisation not found' });
    return { organisation: res.rows[0] };
  });

  app.get('/api/organisations/:id/members', async (req) => {
    const { id } = req.params as { id: string };
    const res = await deps.pool.query(
      `SELECT m.id, m.role, m.created_at, u.email, u.display_name
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       WHERE m.organisation_id = $1
       ORDER BY m.created_at ASC`,
      [id],
    );
    return { members: res.rows };
  });

  app.post('/api/organisations/:id/members', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const parsed = z.object({
      email: z.string().trim().email().max(254),
      displayName: z.string().trim().min(1).max(80).optional(),
      role: z.enum(['owner', 'admin', 'checkin_staff']).default('checkin_staff'),
    }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Choose a valid email and team role.' });
    const { role, displayName } = parsed.data;
    const email = parsed.data.email.toLowerCase();
    if (email === access.actorId.toLowerCase()) {
      return reply.code(400).send({ error: 'Another owner must change your role.' });
    }

    const client = await deps.pool.connect();
    try {
      await client.query('BEGIN');
      // Serialise role changes so two owners cannot demote each other concurrently.
      await client.query('SELECT id FROM organisations WHERE id=$1 FOR UPDATE', [id]);
      const actor = await client.query(
        'SELECT role FROM memberships WHERE organisation_id=$1 AND user_id=$2', [id, access.userId],
      );
      if (!permits(actor.rows[0]?.role, 'assignRoles')) {
        await client.query('ROLLBACK');
        return reply.code(403).send({ error: 'Only owners can change team access.' });
      }
      await client.query(
        'INSERT INTO users (id, email, display_name) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING',
        [randomUUID(), email, displayName ?? email.split('@')[0]],
      );
      await client.query(
        `INSERT INTO memberships (id, organisation_id, user_id, role)
         SELECT $1, $2, id, $4 FROM users WHERE email=$3
         ON CONFLICT (organisation_id, user_id) DO UPDATE SET role=EXCLUDED.role`,
        [randomUUID(), id, email, role],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return { saved: true, email, role };
  });

  app.get('/api/attendees/dashboard', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    return getAttendeeDashboard(deps.pool, access.actorId);
  });

  app.put('/api/attendees/preferences', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const body = req.body as {
      identifier?: string;
      emailEnabled?: boolean;
      telegramEnabled?: boolean;
      remindersEnabled?: boolean;
      digestEnabled?: boolean;
      reliabilityOptedOut?: boolean;
    };
    return updateAttendeePreferences(deps.pool, {
      identifier: access.actorId,
      emailEnabled: body.emailEnabled,
      telegramEnabled: body.telegramEnabled,
      remindersEnabled: body.remindersEnabled,
      digestEnabled: body.digestEnabled,
      reliabilityOptedOut: body.reliabilityOptedOut,
    });
  });

  app.get('/api/status', async () => {
    const available = await getKillSwitch(deps.pool)
      .then(async pause => !pause.enabled && await nodesReachable())
      .catch(() => false);
    return { status: available ? 'operational' : 'degraded' };
  });

  app.get('/api/admin/liquidity', async () => {
    return getLiquidityReport([
      { id: 'hub', label: 'Hasp Hub', client: deps.hubNode },
      { id: 'organiser', label: 'Organiser / Settlement', client: deps.organiserNode },
      { id: 'attendee-sandbox', label: 'Attendee Sandbox', client: deps.attendeeSandboxNode },
    ]);
  });

  app.get('/api/admin/flags', async () => ({ flags: await listFeatureFlags(deps.pool) }));

  app.post('/api/admin/flags', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const body = req.body as { key?: string; enabled?: boolean; description?: string };
    if (!body?.key || typeof body.enabled !== 'boolean') {
      return reply.status(400).send({ error: 'key and boolean enabled are required' });
    }
    return setFeatureFlag(deps.pool, body.key, body.enabled, body.description);
  });

  app.get('/api/admin/alerts', async () => {
    const res = await deps.pool.query('SELECT * FROM ops_alerts ORDER BY created_at DESC LIMIT 25');
    return { alerts: res.rows };
  });

  app.post('/api/admin/alerts', async (req, reply) => {
    const access = await requireAccount(req, reply);
    if (!access) return;
    const body = (req.body ?? {}) as { severity?: 'INFO' | 'WARN' | 'CRITICAL'; source?: string; message?: string };
    return recordAndDispatchOpsAlert({
      pool: deps.pool,
      config: deps.config,
      severity: body.severity ?? 'INFO',
      source: body.source ?? 'admin-console',
      message: body.message ?? 'Manual operational check alert',
    });
  });

  app.get('/api/telegram/status', async () => ({
    configured: Boolean(deps.config.telegramBotToken),
    username: deps.config.telegramBotUsername ?? null,
    linksCount: (await deps.pool.query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM telegram_links')).rows[0]?.cnt ?? 0,
  }));

  app.post('/api/telegram/webhook', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'telegram-webhook', 60, 60_000)) return;
    const update = (req.body ?? {}) as {
      update_id?: number;
      message?: { chat: { id: number | string }; from?: { id: number | string; username?: string; first_name?: string }; text?: string };
    };
    return handleTelegramWebhookUpdate({
      pool: deps.pool,
      config: deps.config,
      commitmentService: service,
      update,
    });
  });

  return { app, service, rateLimiter };
}
