import { randomBytes, randomUUID } from 'node:crypto';
import type { DbPool } from '@hasp/db';
import { assignExperimentArm } from '@hasp/engine';
import type { CommitmentService } from './commitment-service.js';
import type { ApiConfig } from './config.js';

export interface TelegramUpdatePayload {
  update_id?: number;
  message?: {
    message_id?: number;
    chat: { id: number | string };
    from?: { id: number | string; username?: string; first_name?: string };
    text?: string;
  };
}

/**
 * Dispatch an alert to OPS_ALERT_WEBHOOK_URL (or Telegram chat if configured) and record in `ops_alerts` (`OPS-05`).
 */
export async function recordAndDispatchOpsAlert(params: {
  pool: DbPool;
  config: ApiConfig;
  severity: 'INFO' | 'WARN' | 'CRITICAL';
  source: string;
  message: string;
  payload?: Record<string, unknown>;
}) {
  const id = randomUUID();
  let webhookStatus = 'LOGGED';

  if (params.config.opsAlertWebhookUrl) {
    try {
      const res = await fetch(params.config.opsAlertWebhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          severity: params.severity,
          source: params.source,
          message: params.message,
          timestamp: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(3500),
      });
      webhookStatus = res.ok ? 'SENT' : `FAILED_HTTP_${res.status}`;
    } catch {
      webhookStatus = 'DELIVERY_TIMEOUT';
    }
  }

  await params.pool.query(
    `INSERT INTO ops_alerts (id, severity, source, message, webhook_status, payload)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      id,
      params.severity,
      params.source,
      params.message,
      webhookStatus,
      JSON.stringify(params.payload ?? {}),
    ],
  );

  return { id, severity: params.severity, source: params.source, message: params.message, webhookStatus };
}

/**
 * Send a Telegram bot message safely with short timeout (`COM-02`). Never logs bot token.
 */
export async function sendTelegramBotMessage(params: {
  pool: DbPool;
  config: ApiConfig;
  chatId: string | number;
  text: string;
  template?: string;
}): Promise<{ status: 'SENT' | 'SIMULATED' | 'FAILED'; replyText: string }> {
  let status: 'SENT' | 'SIMULATED' | 'FAILED' = 'SIMULATED';

  if (params.config.telegramBotToken) {
    try {
      const url = `${params.config.telegramApiBaseUrl}/bot${params.config.telegramBotToken}/sendMessage`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: params.chatId,
          text: params.text,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(4000),
      });
      status = res.ok ? 'SENT' : 'FAILED';
    } catch {
      status = 'SIMULATED';
    }
  }

  await params.pool.query(
    `INSERT INTO notifications (id, registration_id, channel, template, recipient, status, payload, sent_at)
     VALUES ($1, NULL, 'telegram', $2, $3, $4, $5::jsonb, NOW())`,
    [
      randomUUID(),
      params.template ?? 'telegram_bot_reply',
      `tg:${params.chatId}`,
      status,
      JSON.stringify({ text: params.text }),
    ],
  );

  return { status, replyText: params.text };
}

/**
 * Process an incoming Telegram bot command (`/start`, `/rsvp`, `/status`, `/lock`, `/help`) cleanly (`COM-02`).
 */
export async function handleTelegramWebhookUpdate(params: {
  pool: DbPool;
  config: ApiConfig;
  commitmentService: CommitmentService;
  update: TelegramUpdatePayload;
}): Promise<{ handled: boolean; replyText: string; deliveryStatus: string; commitmentId?: string }> {
  const msg = params.update.message;
  if (!msg?.chat?.id) {
    return { handled: false, replyText: 'No message payload', deliveryStatus: 'IGNORED' };
  }

  const chatId = String(msg.chat.id);
  const userId = String(msg.from?.id ?? chatId);
  const username = msg.from?.username ? `@${msg.from.username.replace(/^@/, '')}` : `@tg_${userId}`;
  const firstName = msg.from?.first_name?.trim() || 'Telegram Guest';
  const rawText = (msg.text ?? '').trim();
  const [cmdRaw = '/start', ...args] = rawText.split(/\s+/);
  const cmd = cmdRaw.toLowerCase().split('@')[0];

  await params.pool.query(
    `INSERT INTO telegram_links (id, telegram_user_id, telegram_username, chat_id, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (telegram_user_id) DO UPDATE
       SET telegram_username = EXCLUDED.telegram_username, chat_id = EXCLUDED.chat_id, updated_at = NOW()`,
    [randomUUID(), userId, username, chatId],
  );

  let replyText = '';
  let commitmentId: string | undefined;

  if (cmd === '/start') {
    const startSlug = args[0]?.trim();
    if (startSlug) {
      const ev = await params.pool.query<{ title: string; slug: string }>(
        `SELECT title, slug FROM events WHERE slug = $1 AND status = 'published'`,
        [startSlug],
      );
      if (ev.rows[0]) {
        await params.pool.query(
          `UPDATE telegram_links SET last_event_slug = $2 WHERE telegram_user_id = $1`,
          [userId, ev.rows[0].slug],
        );
        replyText = `Welcome to Hasp, ${firstName}! Ready for "${ev.rows[0].title}". Send /rsvp ${ev.rows[0].slug} to reserve your refundable seat, or /status anytime.`;
      }
    }
    if (!replyText) {
      const upcoming = await params.pool.query<{ slug: string; title: string }>(
        `SELECT slug, title FROM events WHERE status = 'published' AND is_template = FALSE ORDER BY starts_at ASC LIMIT 3`,
      );
      const list = upcoming.rows.map((e) => `• ${e.title} -> /rsvp ${e.slug}`).join('\n');
      replyText = `Welcome to Hasp, ${firstName}! Lock your spot with Fiber hold invoices and get 100% back with zero fee on check-in.\n\nCommands:\n/rsvp <slug> — reserve spot\n/lock — get deposit invoice\n/status — check ticket status\n\nUpcoming:\n${list || 'No open events right now.'}`;
    }
  } else if (cmd === '/rsvp') {
    const slug = args[0]?.trim() || 'fiber-demo-meetup';
    const emailArg = args[1]?.trim();
    const evRes = await params.pool.query<{
      id: string;
      slug: string;
      title: string;
      status: string;
      capacity: number;
      starts_at: Date;
      ends_at: Date;
      grace_minutes: number;
      cancel_cutoff_hours: number;
      lock_window_hours: number;
      mode: string;
      experiment_enabled: boolean;
      experiment_deposit_ratio: string;
      deposit_amount_shannons: string;
      asset: string;
    }>('SELECT * FROM events WHERE slug = $1', [slug]);
    const ev = evRes.rows[0];
    if (!ev || ev.status !== 'published') {
      replyText = `Event "${slug}" not found or not accepting RSVPs.`;
    } else {
      const activeRes = await params.pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM registrations WHERE event_id = $1 AND status IN ('REGISTERED','PROMOTED')`,
        [ev.id],
      );
      const isFull = activeRes.rows[0]!.cnt >= ev.capacity;
      const regStatus = isFull ? 'WAITLISTED' : 'REGISTERED';
      const arm = ev.experiment_enabled
        ? assignExperimentArm({ seedKey: `${ev.id}:${username}`, depositRatio: Number(ev.experiment_deposit_ratio ?? 0.5) })
        : null;

      const regId = randomUUID();
      commitmentId = randomUUID();
      await params.pool.query(
        `INSERT INTO registrations (id, event_id, attendee_name, attendee_email, telegram_handle, status, experiment_arm, checkin_secret_nonce)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [regId, ev.id, firstName, emailArg ?? null, username, regStatus, arm, randomBytes(16).toString('hex')],
      );
      if (arm) {
        await params.pool.query(
          `INSERT INTO experiments (id, event_id, registration_id, arm) VALUES ($1, $2, $3, $4)`,
          [randomUUID(), ev.id, regId, arm],
        );
      }
      await params.pool.query(
        `INSERT INTO commitments (id, registration_id, state, event_starts_at, event_ends_at, grace_ends_at, cancel_cutoff_at, lock_window_closes_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $5)`,
        [
          commitmentId,
          regId,
          isFull ? 'WAITLISTED' : 'REGISTERED',
          ev.starts_at,
          ev.ends_at,
          new Date(ev.ends_at.getTime() + ev.grace_minutes * 60_000),
          new Date(ev.starts_at.getTime() - ev.cancel_cutoff_hours * 3600_000),
        ],
      );

      if (!isFull && ev.mode !== 'baseline_off' && arm !== 'reminder_only') {
        const lockOpensAtMs = ev.starts_at.getTime() - ev.lock_window_hours * 3600_000;
        if (ev.mode === 'lock_at_rsvp' || Date.now() >= lockOpensAtMs) {
          await params.commitmentService.applyTransition(commitmentId, {
            action: 'INVITE_TO_LOCK',
            idempotencyKey: `tg-invite:${commitmentId}`,
            actor: { kind: 'system', id: 'telegram-bot' },
            nowMs: Date.now(),
          });
        }
      }

      await params.pool.query(
        `UPDATE telegram_links SET registration_id = $2, last_event_slug = $3, email = COALESCE($4, email), updated_at = NOW() WHERE telegram_user_id = $1`,
        [userId, regId, ev.slug, emailArg ?? null],
      );
      const ticketUrl = `${params.config.publicWebUrl}/commitments/${commitmentId}`;
      replyText = isFull
        ? `Joined waitlist for "${ev.title}"! We'll message you here if a seat opens. Ticket: ${ticketUrl}`
        : arm === 'reminder_only'
          ? `Spot confirmed for "${ev.title}" (Reminder-only pilot group, 0 deposit needed). Ticket: ${ticketUrl}`
          : `Seat reserved for "${ev.title}"! Open your ticket or send /lock to get your refundable hold invoice: ${ticketUrl}`;
    }
  } else if (cmd === '/lock') {
    const res = await params.pool.query<{ commitment_id: string; title: string; state: string }>(
      `SELECT c.id AS commitment_id, e.title, c.state
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE r.telegram_handle = $1
       ORDER BY c.created_at DESC LIMIT 1`,
      [username],
    );
    const row = res.rows[0];
    if (!row) {
      replyText = 'No ticket found yet for your Telegram handle. Run /rsvp fiber-demo-meetup first.';
    } else if (row.state === 'INVITED_TO_LOCK') {
      const inv = await params.commitmentService.createOrGetLockInvoice(row.commitment_id, {
        kind: 'attendee',
        id: `tg:${userId}`,
      });
      commitmentId = row.commitment_id;
      replyText = `Hold invoice ready for "${row.title}":\n${inv.invoice_address}\n\nOr lock with 1 tap at ${params.config.publicWebUrl}/commitments/${row.commitment_id}`;
    } else {
      commitmentId = row.commitment_id;
      replyText = `Ticket for "${row.title}" is currently ${row.state}. View: ${params.config.publicWebUrl}/commitments/${row.commitment_id}`;
    }
  } else if (cmd === '/status') {
    const res = await params.pool.query<{ commitment_id: string; title: string; state: string }>(
      `SELECT c.id AS commitment_id, e.title, c.state
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE r.telegram_handle = $1
       ORDER BY c.created_at DESC LIMIT 5`,
      [username],
    );
    if (res.rows.length === 0) {
      replyText = 'No active Hasp commitments linked to your Telegram yet. Send /rsvp fiber-demo-meetup to try one!';
    } else {
      replyText = res.rows
        .map((r) => `• ${r.title}: ${r.state} (${params.config.publicWebUrl}/commitments/${r.commitment_id})`)
        .join('\n');
    }
  } else {
    replyText = 'Hasp Telegram Bot commands:\n/start — list events\n/rsvp <slug> — reserve spot\n/lock — get deposit invoice\n/status — ticket statuses';
  }

  const sent = await sendTelegramBotMessage({
    pool: params.pool,
    config: params.config,
    chatId,
    text: replyText,
    template: `telegram_cmd_${cmd.replace('/', '')}`,
  });

  return {
    handled: true,
    replyText,
    deliveryStatus: sent.status,
    commitmentId,
  };
}
