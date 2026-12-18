'use client';

import { Analytics, type BeforeSendEvent } from '@vercel/analytics/next';

export function sanitizePageview(event: BeforeSendEvent) {
  // Staff invites, login redirects and pairing links can contain credentials.
  const url = new URL(event.url);
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/^\/commitments\/.+/, '/commitments/[id]');
  return { ...event, url: url.href };
}

export function SiteAnalytics() {
  return <Analytics beforeSend={sanitizePageview} />;
}
