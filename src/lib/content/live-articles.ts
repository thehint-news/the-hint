/**
 * Live Articles (published after the current deployment was built)
 *
 * Reader pages are built from the local content graph, which only changes
 * when a Vercel build succeeds. If the build triggered by a publish fails,
 * the article is committed to Git but never appears on the site.
 *
 * This module closes that gap at runtime: it lists article files in Git,
 * finds the ones missing from the built content graph, and loads them, so
 * newly published articles appear without waiting for a successful build.
 *
 * Safety:
 * - Never runs during `next build` (builds stay filesystem-only).
 * - Never throws: any Git/network problem returns what is already known.
 * - Results are cached in memory for a short TTL to limit GitHub API calls.
 */

import path from 'path';
import type { Article } from './types';
import { getArticleIndex } from '../contentLoader';
import { articleFromMarkdown } from '../getArticleContent';

const SECTIONS = ['politics', 'world-affairs', 'crime', 'court', 'opinion', 'local'] as const;
const LIVE_CACHE_TTL_MS = 60_000;

interface LiveCache {
    articles: Article[];
    timestamp: number;
}

declare global {
    var __liveArticlesCache: LiveCache | undefined;
    var __liveArticlesInflight: Promise<Article[]> | undefined;
}

function isLiveLookupEnabled(): boolean {
    if (process.env.NEXT_PHASE === 'phase-production-build') return false;
    return !!(process.env.GIT_TOKEN && process.env.GIT_REPO_OWNER && process.env.GIT_REPO_NAME);
}

function toArticle(raw: string, section: string, slug: string): Article | null {
    try {
        const mapped = articleFromMarkdown(raw, section, slug);
        if (!mapped.title || !mapped.publishedAt) return null;
        return {
            ...mapped,
            image: mapped.image || undefined,
            socialImage: mapped.socialImage || undefined,
        } as unknown as Article;
    } catch {
        return null;
    }
}

async function loadLiveArticles(): Promise<Article[]> {
    const { gitService } = await import('../git/service');

    const index = await getArticleIndex();
    const built = new Set(index.map((a) => `${a.category}/${a.slug.normalize('NFC')}`));

    const perSection = await Promise.all(
        SECTIONS.map(async (section) => {
            const files = await gitService.listFiles(path.join(process.cwd(), 'src', 'content', section), '.md');
            const missing = files
                .map((f) => f.replace(/\.md$/, '').normalize('NFC'))
                .filter((slug) => !built.has(`${section}/${slug}`));

            const loaded = await Promise.all(
                missing.map(async (slug) => {
                    const raw = await gitService.readFile(gitService.getPublishedRelativePath(section, slug));
                    return raw ? toArticle(raw, section, slug) : null;
                })
            );
            return loaded.filter((a): a is Article => a !== null);
        })
    );

    return perSection.flat();
}

/**
 * Articles that exist in Git but are not part of the current build.
 * Returns [] when disabled or on any error.
 */
export async function getLiveArticles(): Promise<Article[]> {
    if (!isLiveLookupEnabled()) return [];

    const cached = globalThis.__liveArticlesCache;
    if (cached && Date.now() - cached.timestamp < LIVE_CACHE_TTL_MS) {
        return cached.articles;
    }

    if (!globalThis.__liveArticlesInflight) {
        globalThis.__liveArticlesInflight = loadLiveArticles()
            .then((articles) => {
                globalThis.__liveArticlesCache = { articles, timestamp: Date.now() };
                return articles;
            })
            .catch((error) => {
                console.error('[live-articles] Lookup failed, serving built content only:', error);
                return cached?.articles ?? [];
            })
            .finally(() => {
                globalThis.__liveArticlesInflight = undefined;
            });
    }

    return globalThis.__liveArticlesInflight;
}

/**
 * Load one article directly from Git (used when a requested article
 * is not in the current build). Returns null if not found or disabled.
 */
export async function getLiveArticle(section: string, slug: string): Promise<Article | null> {
    if (!isLiveLookupEnabled()) return null;

    // Served only from the cached list, so unknown URLs (e.g. bots) never
    // trigger extra GitHub API calls.
    const key = slug.normalize('NFC');
    return (await getLiveArticles()).find((a) => a.section === section && a.id.normalize('NFC') === key) ?? null;
}

/** Clear the live cache (called after publish/delete in this instance). */
export function clearLiveArticlesCache(): void {
    globalThis.__liveArticlesCache = undefined;
}
