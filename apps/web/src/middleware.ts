import { NextResponse } from 'next/server';

export function middleware() {
  return process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_ROUTES === 'true'
    ? NextResponse.next()
    : new NextResponse('Page unavailable', { status: 404 });
}

export const config = { matcher: ['/s4-spike/:path*', '/ui/:path*'] };
