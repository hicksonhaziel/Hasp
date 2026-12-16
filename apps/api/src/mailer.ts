import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import type { DbPool } from '@hasp/db';
import type { ApiConfig } from './config.js';

type Message = {from:string;to:string;subject:string;text:string;html?:string;
  attachments?:Array<{filename:string;content:string;contentType:string}>};
export type MailTransporter = {sendMail(message:Message):Promise<unknown>} | null;

export function testSender(from:string){
  return /@resend\.dev>?$/i.test(from.trim());
}

export function deliveryAllowed(from:string,to:string,testRecipient=process.env.RESEND_TEST_RECIPIENT){
  if(/@(hasp\.local|wallet\.invalid|example\.invalid)$/i.test(to.trim()))return false;
  return !testSender(from)||!!testRecipient?.trim()&&to.trim().toLowerCase()===testRecipient.trim().toLowerCase();
}

export function codeEmail(code:string){
  if(!/^\d{6}$/.test(code))throw Error('Invalid code format');
  return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Your Hasp sign-in code</title></head>
<body style="margin:0;background:#f6f9ff;color:#171a21;font:16px/1.5 'Instrument Sans',Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">Your one-time code expires in ten minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:470px;text-align:left;background:white;border:1px solid #c9d5ff;border-radius:24px">
<tr><td style="padding:30px 26px 20px">
<img width="32" height="32" src="https://www.hasp.lol/brand/hasp-mark-128.png" alt="H" style="vertical-align:middle"><strong style="font-size:23px;vertical-align:middle">asp</strong>
<h1 style="margin:28px 0 8px;font:600 29px/1.15 Alata,Arial,sans-serif;letter-spacing:-1px">Your sign-in code</h1>
Enter this code in Hasp to finish signing in.</td></tr>
<tr><td style="padding:0 24px"><div style="border-radius:16px;background:#c9d5ff;padding:20px 6px;text-align:center">
<strong style="font:600 34px/1.4 'Red Hat Mono',monospace;letter-spacing:5px">${code}</strong>
<div style="border-top:2px dashed #9eb3f7;padding-top:12px;margin-top:14px;font-size:14px">Valid for 10 minutes · One use only</div></div></td></tr>
<tr><td style="padding:22px 26px 28px;color:#4c5468;font-size:14px">Keep this code private. Hasp will never ask you to share it. If you didn’t request it, you can ignore this email.</td></tr></table>
</td></tr></table></body></html>`;
}

export function createMailTransporter(config: ApiConfig): MailTransporter {
  if (!config.smtpUrl) return null;
  const url = new URL(config.smtpUrl);
  // Railway trials restrict SMTP. Keep the same Resend credential and sender.
  if (url.hostname === 'smtp.resend.com' && process.env.RAILWAY_SERVICE_ID) {
    const token = decodeURIComponent(url.password);
    return {async sendMail({attachments,...message}) {
      const response = await fetch('https://api.resend.com/emails', {
        method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
        headers:{authorization:'Bearer '+token,'content-type':'application/json'},
        body:JSON.stringify({...message,attachments:attachments?.map(file=>({
          filename:file.filename,content:Buffer.from(file.content).toString('base64'),
          content_type:file.contentType,
        }))}),
      });
      if (!response.ok || !(await response.json() as {id?:string}).id) throw Error('Delivery failed');
    }};
  }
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
        ...(params.template==='sign_in_code'&&{html:codeEmail(params.text.match(/^Enter (\d{6}) /)?.[1]??'')}),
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
