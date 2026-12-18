/**
 * One-time magic link enforcement.
 *
 * Each login link carries a unique id (jti). The first time a link is used
 * we "claim" its id; any later use of the same link is rejected.
 *
 * Primary store: a PRIVATE Supabase Storage bucket, one tiny object per id.
 * Uploading with `upsert: false` fails if the object already exists, so the
 * claim is a single atomic step (two quick clicks can't both get in), and
 * logging in no longer creates a Git commit (which used to trigger a full
 * Vercel build on every login).
 *
 * Fallback: if Supabase is not configured or unreachable, use the previous
 * Git-based list (src/lib/auth/used-tokens.json) so logins keep working.
 * Any unexpected error fails CLOSED (treated as already used).
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { gitService } from '@/lib/git/service';

export type ClaimResult = 'claimed' | 'already-used';

const BUCKET = process.env.SUPABASE_AUTH_BUCKET || 'auth-state';
const PREFIX = 'used-magic-links';
const LEGACY_GIT_PATH = 'src/lib/auth/used-tokens.json';

let client: SupabaseClient | null | undefined;
let bucketReady = false;

/** Service-role client only: the bucket is private and must not use the anon key. */
function getClient(): SupabaseClient | null {
    if (client !== undefined) return client;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    client = url && serviceKey
        ? createClient(url, serviceKey, { auth: { persistSession: false } })
        : null;
    return client;
}

async function ensurePrivateBucket(sb: SupabaseClient): Promise<void> {
    if (bucketReady) return;
    const { error } = await sb.storage.createBucket(BUCKET, { public: false });
    if (error && !/already exists|duplicate/i.test(error.message)) {
        throw error;
    }
    bucketReady = true;
}

function isAlreadyExistsError(error: { message?: string; statusCode?: string | number } | null): boolean {
    if (!error) return false;
    return String(error.statusCode) === '409' || /already exists|duplicate/i.test(error.message || '');
}

/** Safe object name for a token id (jti is a UUID; strip anything else defensively). */
function objectPath(jti: string): string {
    return `${PREFIX}/${jti.replace(/[^a-zA-Z0-9-]/g, '')}`;
}

async function claimInSupabase(sb: SupabaseClient, jti: string): Promise<ClaimResult> {
    await ensurePrivateBucket(sb);
    const { error } = await sb.storage
        .from(BUCKET)
        .upload(objectPath(jti), new Blob([new Date().toISOString()], { type: 'text/plain' }), {
            upsert: false,
            contentType: 'text/plain',
        });

    if (!error) return 'claimed';
    if (isAlreadyExistsError(error as { message?: string; statusCode?: string | number })) return 'already-used';
    throw error;
}

/** Previous behaviour: JSON list in Git. Fails closed if the list can't be read. */
async function claimInGit(jti: string): Promise<ClaimResult> {
    let usedTokens: Record<string, number> = {};
    try {
        const data = await gitService.readFile(LEGACY_GIT_PATH);
        if (data) usedTokens = JSON.parse(data);
    } catch (error: unknown) {
        const err = error as { code?: string; name?: string };
        if (err.code !== 'ENOENT' && err.name !== 'NotFoundError') {
            console.error('[AUTH] Could not read used-tokens list. Failing closed to prevent replay.', error);
            return 'already-used';
        }
    }

    if (usedTokens[jti]) return 'already-used';

    usedTokens[jti] = Date.now();
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const cleaned = Object.fromEntries(Object.entries(usedTokens).filter(([, t]) => t > oneDayAgo));
    try {
        await gitService.saveFile(LEGACY_GIT_PATH, JSON.stringify(cleaned, null, 2), `Auth: mark token ${jti} as used`);
    } catch (error) {
        console.error('[AUTH] Failed to record used token in Git:', error);
    }
    return 'claimed';
}

/**
 * Mark a login link as used. Returns 'claimed' the first time,
 * 'already-used' for any repeat (or when the check itself fails).
 */
export async function claimMagicLink(jti: string): Promise<ClaimResult> {
    const sb = getClient();
    if (sb) {
        try {
            return await claimInSupabase(sb, jti);
        } catch (error) {
            console.error('[AUTH] Supabase claim failed, falling back to Git:', error);
        }
    }

    try {
        return await claimInGit(jti);
    } catch (error) {
        console.error('[AUTH] Used-token check failed. Failing closed.', error);
        return 'already-used';
    }
}
