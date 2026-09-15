import { NextResponse, type NextRequest } from 'next/server';
import { isAccessConfigured, verifyAccessRequest } from '@/lib/access-auth';

export async function middleware(request: NextRequest) {
  const { ok } = await verifyAccessRequest(request);
  if (ok) return NextResponse.next();

  if (isAccessConfigured()) {
    // Access is set up but this request didn't carry a valid assertion —
    // bounce to the Access login for this app.
    return NextResponse.redirect(
      `https://${process.env.CF_ACCESS_TEAM_DOMAIN}/cdn-cgi/access/login/${request.nextUrl.hostname}${request.nextUrl.pathname}`
    );
  }

  return new NextResponse('Admin access not configured', { status: 403 });
}

export const config = {
  matcher: ['/admin/:path*'],
};
