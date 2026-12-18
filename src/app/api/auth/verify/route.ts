import { NextRequest, NextResponse } from 'next/server';
import { verifyMagicToken } from '@/lib/auth/token';
import { createSession } from '@/lib/auth/session';
import { claimMagicLink } from '@/lib/auth/used-tokens';

export async function GET(request: NextRequest): Promise<NextResponse> {
    const secret = request.headers.get('x-cron-secret') || request.nextUrl.searchParams.get('secret');
    const cronSecret = process.env.CRON_SECRET;
    const isDev = process.env.NODE_ENV === 'development';

    // SCENARIO 1: Localhost / Development
    const isDevBypass = isDev && !cronSecret;

    // Check for cron job authentication ONLY if a secret is provided OR we are testing in dev
    if (secret || isDevBypass) {
        if (isDevBypass || (cronSecret && secret === cronSecret)) {
            // This route is also used by cron jobs to process the queue.
            // If a secret is provided and matches (or we bypass in dev), we assume it's a cron job
            // and return a success response without further processing.
            // The actual queue processing logic is handled elsewhere.
            return NextResponse.json({ success: true, message: 'Cron job secret received.' });
        } else {
            // Secret provided but incorrect
            return NextResponse.json(
                { success: false, error: 'Unauthorized' },
                { status: 401 }
            );
        }
    }
    // If no secret provided, proceed to Magic Link verification below

    const searchParams = request.nextUrl.searchParams;
    const token = searchParams.get('token');

    if (!token) {
        return NextResponse.redirect(new URL('/newsroom?error=Missing+token', request.url));
    }

    const payload = await verifyMagicToken(token);

    if (!payload || !payload.email) {
        return NextResponse.redirect(new URL('/newsroom?error=Invalid+or+expired+link', request.url));
    }

    const authorizedEmail = process.env.AUTHORIZED_EDITOR_EMAIL;
    if (payload.email !== authorizedEmail) {
        return NextResponse.redirect(new URL('/newsroom?error=Unauthorized+email', request.url));
    }

    // One-time use: claim the link id atomically (Supabase, Git fallback)
    if (payload.jti && (await claimMagicLink(payload.jti)) === 'already-used') {
        return NextResponse.redirect(new URL('/newsroom?error=Link+already+used', request.url));
    }

    // Create session with strict start time (from email sent time)
    // token.ts verifyMagicToken returns iat in payload
    await createSession(payload.email, payload.iat);

    // Redirect to publish
    return NextResponse.redirect(new URL('/publish', request.url));
}
