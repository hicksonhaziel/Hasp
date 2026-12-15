import { createHmac, randomInt, createHash, randomBytes, randomUUID } from 'node:crypto';
import type { DbPool } from '@hasp/db';
import type { ApiConfig } from './config.js';
import { sendNotificationEmail, type MailTransporter } from './mailer.js';

export type StaffRole = 'owner' | 'admin' | 'checkin_staff';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: StaffRole;
  organisationId?: string;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  check(key: string, limit: number, windowMs: number, nowMs = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
  } {
    const cutoff = nowMs - windowMs;
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= limit) {
      this.buckets.set(key, active);
      const oldest = active[0]!;
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000)),
      };
    }

    active.push(nowMs);
    this.buckets.set(key, active);
    return {
      allowed: true,
      remaining: Math.max(0, limit - active.length),
      retryAfterSeconds: 0,
    };
  }
}

export function hashSecretToken(token: string, secret: string): string {
  return createHash('sha256').update(`${secret}:${token}`).digest('hex');
}

export async function requestMagicLink(params: {
  pool: DbPool;
  config: ApiConfig;
  mailer: MailTransporter;
  email: string;
}): Promise<{ sent: boolean; previewToken?: string; loginUrl?: string }> {
  const email = params.email.trim().toLowerCase();
  const rawToken = randomBytes(24).toString('hex');
  const tokenHash = hashSecretToken(rawToken, params.config.authSessionSecret);
  const expiresAt = new Date(Date.now() + 15 * 60_000);

  await params.pool.query(
    `INSERT INTO auth_magic_links (id, email, token_hash, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [randomUUID(), email, tokenHash, expiresAt],
  );

  const loginUrl = `${params.config.publicWebUrl}/organiser/login?token=${rawToken}`;
  await sendNotificationEmail(params.pool, params.mailer, params.config, {
    channel: 'email',
    template: 'magic_link_login',
    recipient: email,
    subject: 'Your Hasp organiser sign-in link',
    text: `Use this one-time link to sign in to Hasp (expires in 15 minutes): ${loginUrl}`,
    payload: { expiresAt: expiresAt.toISOString() },
  });

  if (params.config.enableSandboxAuth) {
    return { sent: true, previewToken: rawToken, loginUrl };
  }
  return { sent: true };
}

function codeHash(id: string, code: string, secret: string) {
  return createHmac('sha256', secret).update(id + ':' + code).digest('hex');
}

export async function sendEmailCode(pool: DbPool, config: ApiConfig, mailer: MailTransporter, email: string) {
  if (!mailer) throw new Error('Email delivery is unavailable');
  const id = randomUUID();
  const code = randomInt(1_000_000).toString().padStart(6, '0');
  await pool.query(
    `INSERT INTO auth_magic_links (id,email,token_hash,expires_at,is_code)
     VALUES ($1,$2,$3,NOW()+INTERVAL '10 minutes',TRUE)`, [id,email,codeHash(id, code, config.authSessionSecret)]);
  const result = await sendNotificationEmail(pool, mailer, config, {
    channel: 'email', template: 'sign_in_code', recipient: email,
    subject: 'Your Hasp sign-in code', text: `Enter ${code} in Hasp. It expires in 10 minutes. Do not share it.`,
  });
  if (result.status !== 'SENT') throw new Error('Email delivery is unavailable');
}

export async function verifyMagicLinkToken(params: {
  pool: DbPool;
  config: ApiConfig;
  rawToken: string;
  displayName?: string;
  email?: string;
}): Promise<{ sessionToken: string; user: AuthUser }> {
  const tokenHash = hashSecretToken(params.rawToken.trim(), params.config.authSessionSecret);
  const client = await params.pool.connect();

  try {
    await client.query('BEGIN');
    const linkRes = await client.query<{
      id: string; email: string; expires_at: Date; used_at: Date | null; attempts: number; token_hash: string;
    }>(params.email
      ? 'SELECT * FROM auth_magic_links WHERE email=$1 AND is_code ORDER BY created_at DESC LIMIT 1 FOR UPDATE'
      : 'SELECT * FROM auth_magic_links WHERE token_hash=$1 AND NOT is_code FOR UPDATE',
      [params.email ?? tokenHash]);
    const link = linkRes.rows[0];
    if (!link || link.used_at || link.attempts >= 5 || link.expires_at.getTime() <= Date.now()) {
      throw new Error('Invalid or expired sign-in');
    }
    if (params.email && link.token_hash !== codeHash(link.id, params.rawToken, params.config.authSessionSecret)) {
      await client.query('UPDATE auth_magic_links SET attempts=attempts+1 WHERE id=$1', [link.id]);
      await client.query('COMMIT');
      throw new Error('Invalid or expired sign-in');
    }

    await client.query('UPDATE auth_magic_links SET used_at = NOW() WHERE id = $1', [link.id]);

    let userRow = (
      await client.query<{ id: string; email: string; display_name: string | null }>(
        'SELECT id, email, display_name FROM users WHERE email = $1',
        [link.email],
      )
    ).rows[0];

    if (!userRow) {
      const uid = randomUUID();
      const displayName = params.displayName || link.email.split('@')[0] || 'Organiser';
      await client.query(
        'INSERT INTO users (id, email, display_name) VALUES ($1, $2, $3)',
        [uid, link.email, displayName],
      );
      userRow = { id: uid, email: link.email, display_name: displayName };
    }

    const result=await issueSession(client,userRow,params.config.authSessionSecret);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function loginSandboxDemoOrganiser(params: {
  pool: DbPool;
  config: ApiConfig;
}): Promise<{ sessionToken: string; user: AuthUser }> {
  const email = 'organiser@hasp.local';
  const userRes = await params.pool.query<{ id: string; email: string; display_name: string | null }>(
    'SELECT id, email, display_name FROM users WHERE email = $1',
    [email],
  );
  let user = userRes.rows[0];
  if (!user) {
    const uid = randomUUID();
    await params.pool.query(
      'INSERT INTO users (id, email, display_name) VALUES ($1, $2, $3)',
      [uid, email, 'Amara (Demo Organiser)'],
    );
    user = { id: uid, email, display_name: 'Amara (Demo Organiser)' };
  }

  const memRes = await params.pool.query<{ role: StaffRole; organisation_id: string }>(
    'SELECT role, organisation_id FROM memberships WHERE user_id = $1 LIMIT 1',
    [user.id],
  );

  const sessionToken = randomBytes(32).toString('hex');
  const sessionHash = hashSecretToken(sessionToken, params.config.authSessionSecret);
  await params.pool.query(
    `INSERT INTO user_sessions (id, user_id, token_hash, role, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), user.id, sessionHash, memRes.rows[0]?.role ?? 'owner', new Date(Date.now() + 7 * 24 * 3600_000)],
  );

  return {
    sessionToken,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.display_name ?? 'Amara (Demo Organiser)',
      role: memRes.rows[0]?.role ?? 'owner',
      organisationId: memRes.rows[0]?.organisation_id,
    },
  };
}

export async function resolveSessionFromHeader(params: {
  pool: DbPool;
  config: ApiConfig;
  headerToken?: string;
  recentForPayment?: boolean;
}): Promise<AuthUser | null> {
  if (!params.headerToken?.trim()) return null;
  const raw = params.headerToken.replace(/^Bearer\s+/i, '').trim();
  if (!raw) return null;

  const sessionHash = hashSecretToken(raw, params.config.authSessionSecret);
  const res = await params.pool.query<{
    user_id: string;
    email: string;
    display_name: string | null;
    role: StaffRole;
    organisation_id: string | null;
  }>(
    `SELECT s.user_id, u.email, u.display_name, s.role, m.organisation_id
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN memberships m ON m.user_id = u.id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()
       AND (NOT $2::boolean OR s.created_at > NOW() - interval '15 minutes')
     LIMIT 1`,
    [sessionHash, params.recentForPayment === true],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.user_id,
    email: row.email,
    displayName: row.display_name ?? row.email,
    role: row.role,
    organisationId: row.organisation_id ?? undefined,
  };
}

export async function createStaffCheckinLink(params: {
  pool: DbPool;
  config: ApiConfig;
  eventId: string;
  label: string;
}): Promise<{ staffToken: string; url: string; expiresAt: string }> {
  const staffToken = randomBytes(20).toString('hex');
  const tokenHash = hashSecretToken(staffToken, params.config.authSessionSecret);
  const expiresAt = new Date(Date.now() + 48 * 3600_000);
  await params.pool.query(
    `INSERT INTO staff_checkin_links (id, event_id, token_hash, label, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), params.eventId, tokenHash, params.label, expiresAt],
  );
  return {
    staffToken,
    url: `${params.config.publicWebUrl}/organiser/staff?token=${staffToken}`,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function resolveStaffCheckinToken(params: {
  pool: DbPool;
  config: ApiConfig;
  staffToken: string;
}): Promise<{ eventId: string; label: string } | null> {
  const tokenHash = hashSecretToken(params.staffToken.trim(), params.config.authSessionSecret);
  const res = await params.pool.query<{ event_id: string; label: string }>(
    `SELECT event_id, label FROM staff_checkin_links
     WHERE token_hash = $1 AND expires_at > NOW() LIMIT 1`,
    [tokenHash],
  );
  const row = res.rows[0];
  return row ? { eventId: row.event_id, label: row.label } : null;
}

export async function issueSession(client:Pick<DbPool,'query'>,userRow:{id:string;email:string;display_name:string|null},secret:string){
    const memRes = await client.query<{ role: StaffRole; organisation_id: string }>(
      "SELECT role, organisation_id FROM memberships WHERE user_id = $1 ORDER BY CASE WHEN role IN ('owner','admin') THEN 0 ELSE 1 END, created_at ASC LIMIT 1",
      [userRow.id],
    );
    const role: StaffRole = memRes.rows[0]?.role ?? 'owner';
    const organisationId = memRes.rows[0]?.organisation_id;

    const sessionToken = randomBytes(32).toString('hex');
    const sessionHash = hashSecretToken(sessionToken, secret);
    const sessionExpiresAt = new Date(Date.now() + 7 * 24 * 3600_000);

    await client.query(
      `INSERT INTO user_sessions (id, user_id, token_hash, role, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), userRow.id, sessionHash, role, sessionExpiresAt],
    );


    return {
      sessionToken,
      user: {
        id: userRow.id,
        email: userRow.email,
        displayName: userRow.display_name ?? userRow.email,
        role,
        organisationId,
      },
    };
}
