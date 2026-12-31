import { describe, it, expect } from 'vitest';
import { buildShareLinks, getShareCode, SITE_ORIGIN } from '../share-code';

const SLUG = 'ಜೆಇ-ಹಠಾವೋ-ಬೆಳ್ವೆ-ಬಚಾವೋ-ನಿರ್ಲಕ್ಷ್ಯದ';
const TITLE = "'ಜೆಇ ಹಠಾವೋ, ಬೆಳ್ವೆ ಬಚಾವೋ' – ನಿರ್ಲಕ್ಷ್ಯದ ವಿರುದ್ಧ ಸಮರ!";
const CODE = getShareCode('local', SLUG);
const CANONICAL = `${SITE_ORIGIN}/local/${encodeURIComponent(SLUG)}`;

/** What an iPhone link detector keeps if it stops at the first non-ASCII letter. */
const cutAtFirstNonAscii = (url: string) => url.slice(0, [...url].findIndex((c) => c.charCodeAt(0) > 127) >>> 0);

const isAscii = (s: string) => /^[\x21-\x7e]+$/.test(s);
const param = (href: string, name: string) => new URL(href).searchParams.get(name);

describe('buildShareLinks — Kannada article', () => {
    for (const input of [`/local/${SLUG}`, `/local/${encodeURIComponent(SLUG)}`, `${SITE_ORIGIN}/local/${SLUG}?utm=x#top`]) {
        const links = buildShareLinks(input, TITLE);

        it(`builds identical links from ${input.slice(0, 30)}…`, () => {
            expect(links.canonicalUrl).toBe(CANONICAL);
            expect(links.textUrl).toBe(`${SITE_ORIGIN}/s/${CODE}/${SLUG}`);
        });
    }

    const links = buildShareLinks(`/local/${SLUG}`, TITLE);

    it('WhatsApp: title + readable Kannada link, still opens if cut at first Kannada letter', () => {
        const text = param(links.whatsappHref, 'text')!;
        expect(text).toBe(`${TITLE}\n\n${SITE_ORIGIN}/s/${CODE}/${SLUG}`);
        expect(text).toContain(SLUG); // Kannada kept
        expect(cutAtFirstNonAscii(links.textUrl)).toBe(`${SITE_ORIGIN}/s/${CODE}/`);
        expect(isAscii(links.whatsappHref)).toBe(true); // href itself fully encoded
    });

    it('Copy link: same readable link as WhatsApp', () => {
        expect(links.textUrl).toContain(SLUG);
        expect(cutAtFirstNonAscii(links.textUrl)).toMatch(/\/s\/[0-9a-z]{7}\/$/);
    });

    it('X: canonical article URL + title, fully encoded', () => {
        expect(param(links.xHref, 'url')).toBe(CANONICAL);
        expect(param(links.xHref, 'text')).toBe(TITLE);
        expect(isAscii(links.xHref)).toBe(true);
    });

    it('Facebook: canonical article URL, fully encoded', () => {
        expect(param(links.facebookHref, 'u')).toBe(CANONICAL);
        expect(isAscii(links.facebookHref)).toBe(true);
    });

    it('never double-encodes', () => {
        // The URL param holds a %-encoded URL once (%E0 -> %25E0); never twice.
        for (const href of [links.whatsappHref, links.xHref, links.facebookHref]) {
            expect(href).not.toContain('%2525');
        }
        expect(links.canonicalUrl).not.toContain('%25');
        expect(links.textUrl).not.toContain('%');
    });
});

describe('buildShareLinks — other pages', () => {
    it('ASCII slug article still gets a code link', () => {
        const l = buildShareLinks('/crime/test-story', 'T');
        expect(l.canonicalUrl).toBe(`${SITE_ORIGIN}/crime/test-story`);
        expect(l.textUrl).toBe(`${SITE_ORIGIN}/s/${getShareCode('crime', 'test-story')}/test-story`);
    });

    it('non-article page shares its own URL everywhere', () => {
        const l = buildShareLinks('/about', 'About');
        expect(l.textUrl).toBe(`${SITE_ORIGIN}/about`);
        expect(param(l.xHref, 'url')).toBe(`${SITE_ORIGIN}/about`);
    });

    it('section page and homepage are not treated as articles', () => {
        expect(buildShareLinks('/local', 'L').textUrl).toBe(`${SITE_ORIGIN}/local`);
        expect(buildShareLinks('/', 'H').textUrl).toBe(`${SITE_ORIGIN}/`);
    });

    it('malformed percent-encoding does not throw', () => {
        expect(() => buildShareLinks('/local/%E0%B2', 'T')).not.toThrow();
    });
});
