import { randomUUID } from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import type { DbPool } from '@hasp/db';
import type { ApiConfig } from './config.js';

export type MailTransporter = Transporter | null;

export function testSender(from:string){
  return /@resend\.dev>?$/i.test(from.trim());
}

export function deliveryAllowed(from:string,to:string,testRecipient=process.env.RESEND_TEST_RECIPIENT){
  if(/@(hasp\.local|wallet\.invalid)$/i.test(to.trim()))return false;
  return !testSender(from)||!!testRecipient?.trim()&&to.trim().toLowerCase()===testRecipient.trim().toLowerCase();
}

export function createMailTransporter(config: ApiConfig): MailTransporter {
  if (!config.smtpUrl) return null;
  return nodemailer.createTransport(config.smtpUrl);
}

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

/**
 * Generate RFC-5545 compliant .ics calendar invite (`COM-03` / `ATT-08`).
 */
export function generateIcsEvent(params: {
  uid: string;
  title: string;
  description: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
  url?: string;
}): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Hasp//Event Commitment//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${params.uid}@hasp.local`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    `DTSTART:${formatIcsUtc(params.startsAt)}`,
    `DTEND:${formatIcsUtc(params.endsAt)}`,
    `SUMMARY:${escapeIcsText(params.title)}`,
    `DESCRIPTION:${escapeIcsText(params.description)}`,
    `LOCATION:${escapeIcsText(params.location)}`,
    ...(params.url ? [`URL:${params.url}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

export async function sendNotificationEmail(
  pool: DbPool,
  transporter: MailTransporter,
  config: ApiConfig,
  params: {
    registrationId?: string | null;
    channel: 'email' | 'telegram' | 'webhook';
    template: string;
    recipient: string;
    subject: string;
    text: string;
    icsContent?: string;
    payload?: Record<string, unknown>;
  },
): Promise<{ id: string; status: 'SENT' | 'SIMULATED' | 'FAILED' }> {
  const id = randomUUID();
  let status: 'SENT' | 'SIMULATED' | 'FAILED' = 'SIMULATED';
  let errorMsg: string | undefined;

  if (transporter && params.channel === 'email' && deliveryAllowed(config.smtpFrom,params.recipient)) {
    try {
      await transporter.sendMail({
        from: config.smtpFrom,
        to: params.recipient,
        subject: params.subject,
        text: params.text,
        ...(params.icsContent
          ? {
              attachments: [
                {
                  filename: 'hasp-event.ics',
                  content: params.icsContent,
                  contentType: 'text/calendar; method=PUBLISH',
                },
              ],
            }
          : {}),
      });
      status = 'SENT';
    } catch (err) {
      status = 'FAILED';
      errorMsg = 'Mail delivery failed';
    }
  }

  await pool.query(
    `INSERT INTO notifications (id, registration_id, channel, template, recipient, status, payload, sent_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [
      id,
      params.registrationId ?? null,
      params.channel,
      params.template,
      params.recipient,
      status,
      JSON.stringify({
        subject: params.subject,
        text: ['magic_link_login', 'sign_in_code'].includes(params.template) ? '[private]' : params.text,
        hasIcs: Boolean(params.icsContent),
        error: errorMsg ?? null,
        ...(params.payload ?? {}),
      }),
      status === 'SENT' || status === 'SIMULATED' ? new Date() : null,
    ],
  );

  return { id, status };
}
