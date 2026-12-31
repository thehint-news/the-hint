/**
 * Short share codes for article links.
 *
 * iPhone apps (WhatsApp, iMessage) often stop a link at the first Kannada
 * letter, so a shared /local/ಕನ್ನಡ-ಶೀರ್ಷಿಕೆ link becomes just /local/.
 * Shared links therefore carry a short ASCII code before the Kannada text:
 *
 *   https://www.thehintnews.in/s/k3x9a2q/ಕನ್ನಡ-ಶೀರ್ಷಿಕೆ
 *
 * Even if the link is cut right after the code, /s/k3x9a2q still opens the
 * article. The code is derived from section + slug (no database needed) and
 * is computed the same way in the browser and on the server.
 */

/** 7-char base36 code from two 32-bit FNV-1a hashes of "section/slug". */
export function getShareCode(section: string, slug: string): string {
    const input = `${section.trim().toLowerCase()}/${slug.normalize('NFC')}`;
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193 ^ 0x9e3779b9;
    for (let i = 0; i < input.length; i++) {
        const c = input.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
    }
    const n = (BigInt(h1) << BigInt(32)) | BigInt(h2);
    return n.toString(36).padStart(7, '0').slice(-7);
}

/** Share link keeping the readable Kannada slug after the code. */
export function getShareUrl(origin: string, section: string, slug: string): string {
    return `${origin}/s/${getShareCode(section, slug)}/${slug.normalize('NFC')}`;
}

export const SHARE_CODE_PATTERN = /^[0-9a-z]{7}$/;

export const SITE_ORIGIN = 'https://www.thehintnews.in';
const ARTICLE_SECTIONS = ['politics', 'world-affairs', 'crime', 'court', 'opinion', 'local'];

function safeDecode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

export interface ShareLinks {
    /** Canonical article URL, percent-encoded (safe everywhere, used for X/Facebook) */
    canonicalUrl: string;
    /** Readable link for pasted text: short code + Kannada slug (WhatsApp, Copy link) */
    textUrl: string;
    whatsappHref: string;
    xHref: string;
    facebookHref: string;
}

/**
 * Build all share links for a page from its path or full URL.
 *
 * - WhatsApp / Copy link: the link travels as plain text, which iPhone apps
 *   may cut at the first Kannada letter, so use /s/<code>/<Kannada slug>.
 * - X: wraps links in t.co, always tappable -> canonical encoded URL.
 * - Facebook: shows a link card and counts shares per canonical URL ->
 *   canonical encoded URL.
 * Non-article pages use their own (encoded) URL everywhere.
 */
export function buildShareLinks(pathOrUrl: string, title: string): ShareLinks {
    const path = pathOrUrl.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
    const segments = path.split('/').filter(Boolean).map((s) => safeDecode(s).normalize('NFC'));

    const isArticle = segments.length === 2 && ARTICLE_SECTIONS.includes(segments[0].toLowerCase());
    const encodedPath = '/' + segments.map((s) => encodeURIComponent(s)).join('/');
    const canonicalUrl = SITE_ORIGIN + (segments.length ? encodedPath : '/');

    const textUrl = isArticle
        ? getShareUrl(SITE_ORIGIN, segments[0].toLowerCase(), segments[1])
        : safeDecode(canonicalUrl);

    return {
        canonicalUrl,
        textUrl,
        whatsappHref: `https://wa.me/?text=${encodeURIComponent(`${title}\n\n${textUrl}`)}`,
        xHref: `https://twitter.com/intent/tweet?url=${encodeURIComponent(canonicalUrl)}&text=${encodeURIComponent(title)}`,
        facebookHref: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(canonicalUrl)}`,
    };
}
