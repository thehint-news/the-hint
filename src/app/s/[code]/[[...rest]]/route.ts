/**
 * Short share link: /s/<code>/<readable-kannada-slug>
 *
 * Redirects to the article. Only <code> is used, so the link still works
 * when an iPhone app cuts it at the first Kannada letter (/s/<code>/).
 */

import { NextRequest, NextResponse } from 'next/server';
import { getArticleIndex } from '@/lib/contentLoader';
import { getLiveArticles } from '@/lib/content/live-articles';
import { getShareCode, SHARE_CODE_PATTERN } from '@/lib/utils/share-code';

export const dynamic = 'force-dynamic';

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ code: string }> }
) {
    const { code } = await params;
    const key = code.toLowerCase();

    if (SHARE_CODE_PATTERN.test(key)) {
        const candidates: Array<{ section: string; slug: string }> = [
            ...(await getArticleIndex()).map((a) => ({ section: a.category, slug: a.slug })),
            ...(await getLiveArticles()).map((a) => ({ section: a.section, slug: a.id })),
        ];
        const match = candidates.find((a) => getShareCode(a.section, a.slug) === key);
        if (match) {
            return NextResponse.redirect(
                new URL(`/${match.section}/${encodeURIComponent(match.slug.normalize('NFC'))}`, request.url),
                308
            );
        }
    }

    return NextResponse.redirect(new URL('/', request.url), 307);
}
