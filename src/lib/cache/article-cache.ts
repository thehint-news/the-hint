import { revalidatePath } from 'next/cache';
import type { Article } from '../content/types';

interface ListCacheEntry {
    data: Article[];
    timestamp: number;
}

interface SlugCacheEntry {
    data: Article;
    timestamp: number;
}

const CACHE_TTL_MS = 60_000;

declare global {
    var __articlesListCache: ListCacheEntry | undefined;
    var __articleBySlugCache: Map<string, SlugCacheEntry> | undefined;
}

if (!globalThis.__articleBySlugCache) {
    globalThis.__articleBySlugCache = new Map();
}

/**
 * Get cached articles list. Returns { data, isStale }
 */
export function getCachedArticlesList(): { data: Article[] | null, isStale: boolean } {
    const entry = globalThis.__articlesListCache;
    if (!entry) {
        return { data: null, isStale: false };
    }
    const age = Date.now() - entry.timestamp;
    return { data: entry.data, isStale: age >= CACHE_TTL_MS };
}

export function setCachedArticlesList(articles: Article[]): void {
    globalThis.__articlesListCache = {
        data: articles,
        timestamp: Date.now(),
    };
}

/**
 * Get cached article by compound key (section/slug) or slug. Returns { data, isStale }
 */
export function getCachedArticleBySlug(key: string): { data: Article | null, isStale: boolean } {
    const entry = globalThis.__articleBySlugCache!.get(key);
    if (!entry) {
        return { data: null, isStale: false };
    }
    const age = Date.now() - entry.timestamp;
    return { data: entry.data, isStale: age >= CACHE_TTL_MS };
}

export function setCachedArticleBySlug(key: string, article: Article): void {
    globalThis.__articleBySlugCache!.set(key, {
        data: article,
        timestamp: Date.now(),
    });
}

/**
 * Keep the old function signature for legacy usages if any, but it acts like getCachedArticlesList without stale info
 */
export function getCachedArticles(): Article[] | null {
    const { data, isStale } = getCachedArticlesList();
    if (isStale) return null; // strictly require fresh
    return data;
}

export function setCachedArticles(articles: Article[]): void {
    setCachedArticlesList(articles);
}

export function clearArticleCache(): void {
    globalThis.__articlesListCache = undefined;
    globalThis.__articleBySlugCache!.clear();
    // Live (post-build) article lookup cache — see content/live-articles.ts
    globalThis.__liveArticlesCache = undefined;
    console.log('[Cache] INVALIDATED both caches');

    // Re-render the statically cached reader pages (home, sections, articles)
    // so a publish/edit/delete shows up without waiting for a new Vercel build.
    // Guarded so this stays safe outside a request context (e.g. scripts).
    try {
        revalidatePath('/', 'layout');
        console.log('[Cache] Revalidated reader pages');
    } catch (error) {
        console.error('[Cache] Page revalidation failed:', error);
    }
}
