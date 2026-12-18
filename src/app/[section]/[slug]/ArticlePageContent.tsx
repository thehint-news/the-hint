/**
 * Article Page Content (Shared Component)
 * 
 * Kannada article page content.
 */

import { notFound, permanentRedirect } from 'next/navigation';
import {
    getArticlePageData,
    resolveTruncatedSlug,
    ArticleNotFoundError,
    InvalidArticleSectionError,
    InvalidSlugError,
} from '@/lib/content/article';
import { getContinueReadingArticles } from '@/lib/content/recommendations';
import {
    ArticleHeader,
    ArticleBody,
    SourcesList,
    TagsList,
    ContinueReading,
    ReadingProgressBar,
} from '@/components/article';
import { safeJsonLdStringify } from '@/lib/utils/json-ld';

import { getTranslationsForLang } from '@/lib/i18n';
import type { ContentBlock } from '@/lib/content/media-types';

function calculateReadingTimeMinutes(body?: string, blocks?: ContentBlock[]): number {
    let wordCount = 0;
    if (blocks && Array.isArray(blocks)) {
        for (const block of blocks) {
            const rawBlock = block as unknown as Record<string, unknown>;
            const textVal = typeof rawBlock.content === 'string'
                ? rawBlock.content
                : typeof rawBlock.text === 'string'
                    ? rawBlock.text
                    : typeof rawBlock.quote === 'string'
                        ? rawBlock.quote
                        : '';
            if (textVal) {
                wordCount += textVal.trim().split(/\s+/).filter(Boolean).length;
            }
        }
    } else if (body) {
        const clean = body.replace(/<[^>]*>/g, ' ').replace(/[#*`_\[\]()]/g, ' ').trim();
        wordCount = clean.split(/\s+/).filter(Boolean).length;
    }
    // 160 words per minute average reading speed
    return Math.max(1, Math.ceil(wordCount / 160));
}

interface ArticlePageContentProps {
    section: string;
    slug: string;
}

export async function generateArticleMetadata({
    section,
    slug,
}: { section: string; slug: string }) {
    const t = getTranslationsForLang('kn');

    let article;
    try {
        const data = await getArticlePageData(section, slug);
        article = data.article;
    } catch {
        return {
            title: t.errors.notFound,
            description: t.errors.notFoundDesc,
        };
    }

    const isoDate = new Date(article.publishedAt).toISOString();
    const isoUpdated = article.updatedAt ? new Date(article.updatedAt).toISOString() : isoDate;

    const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.thehintnews.in';
    const siteUrl = rawSiteUrl.endsWith('/') ? rawSiteUrl.slice(0, -1) : rawSiteUrl;
    const canonicalUrl = `${siteUrl}/${article.section}/${article.id}`;

    const ogImageUrl = article.socialImage || article.image;
    const ogWidth = article.socialImage ? 1200 : (article.imageWidth || 1200);
    const ogHeight = article.socialImage ? 630 : (article.imageHeight || 630);
    const ogType = article.socialImage ? 'image/jpeg' : (article.imageType || 'image/jpeg');

    return {
        title: article.title,
        description: article.subtitle,
        keywords: article.tags,
        authors: [{ name: 'ದಿ ಹಿಂಟ್ ನ್ಯೂಸ್ ಸಂಪಾದಕೀಯ ಮಂಡಳಿ' }],
        alternates: {
            canonical: canonicalUrl,
        },
        robots: { index: true, follow: true },
        openGraph: {
            title: article.title,
            description: article.subtitle,
            type: 'article',
            publishedTime: isoDate,
            modifiedTime: isoUpdated,
            section: article.section,
            tags: article.tags,
            images: ogImageUrl ? [{
                url: ogImageUrl,
                alt: article.title,
                width: ogWidth,
                height: ogHeight,
                type: ogType,
            }] : [{
                url: `${siteUrl}/brand/logo.png`,
                alt: article.title,
                width: 1200,
                height: 630,
                type: 'image/png',
            }],
            url: canonicalUrl,
            locale: 'kn_IN',
            siteName: 'The Hint News',
        },
        twitter: {
            card: 'summary_large_image',
            title: article.title,
            description: article.subtitle,
            images: ogImageUrl ? [ogImageUrl] : [`${siteUrl}/brand/logo.png`],
        },
    };
}

export async function ArticlePageContent({ section, slug }: ArticlePageContentProps) {
    // Fetch article data
    let articleData;
    try {
        articleData = await getArticlePageData(section, slug);
    } catch (error) {
        if (
            error instanceof ArticleNotFoundError ||
            error instanceof InvalidArticleSectionError ||
            error instanceof InvalidSlugError
        ) {
            // Link cut short (common when iPhone apps detect raw Kannada URLs):
            // send the reader to the full article instead of a 404.
            const fullSlug = await resolveTruncatedSlug(section, slug);
            if (fullSlug) {
                permanentRedirect(`/${section.trim().toLowerCase()}/${encodeURIComponent(fullSlug)}`);
            }
            notFound();
        }
        throw error;
    }

    const { article } = articleData;

    // Get recommendations
    const recommendations = await getContinueReadingArticles(article);

    // Prepare section label
    const sectionLabel = article.section
        .replace('-', ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

    const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.thehintnews.in';
    const siteUrl = rawSiteUrl.endsWith('/') ? rawSiteUrl.slice(0, -1) : rawSiteUrl;
    const canonicalUrl = `${siteUrl}/${article.section}/${article.id}`;

    // JSON-LD Structured Data
    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': article.contentType === 'opinion' ? 'OpinionNewsArticle' : 'NewsArticle',
                '@id': `${canonicalUrl}#article`,
                url: canonicalUrl,
                headline: article.title,
                description: article.subtitle,
                image: (article.socialImage || article.image) ? [article.socialImage || article.image!] : [],
                datePublished: new Date(article.publishedAt).toISOString(),
                dateModified: new Date(article.updatedAt || article.publishedAt).toISOString(),
                author: [{
                    '@type': 'Organization',
                    name: 'ದಿ ಹಿಂಟ್ ನ್ಯೂಸ್ ಸಂಪಾದಕೀಯ ಮಂಡಳಿ',
                    url: siteUrl,
                }],
                publisher: {
                    '@type': 'NewsMediaOrganization',
                    '@id': 'https://www.thehintnews.in/#organization',
                    name: 'The Hint News',
                    logo: {
                        '@type': 'ImageObject',
                        url: 'https://www.thehintnews.in/brand/logo.png',
                        width: 512,
                        height: 512,
                    },
                },
                mainEntityOfPage: {
                    '@type': 'WebPage',
                    '@id': canonicalUrl,
                },
                inLanguage: 'kn',
                isAccessibleForFree: true,
                articleSection: sectionLabel,
                keywords: article.tags?.join(', '),
            },
            {
                '@type': 'BreadcrumbList',
                '@id': `${canonicalUrl}#breadcrumb`,
                itemListElement: [
                    {
                        '@type': 'ListItem',
                        position: 1,
                        name: 'ಮುಖಪುಟ',
                        item: siteUrl,
                    },
                    {
                        '@type': 'ListItem',
                        position: 2,
                        name: sectionLabel,
                        item: `${siteUrl}/${article.section}`,
                    },
                    {
                        '@type': 'ListItem',
                        position: 3,
                        name: article.title,
                    },
                ],
            },
        ],
    };

    const readingTimeMinutes = calculateReadingTimeMinutes(article.body, article.bodyBlocks);

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: safeJsonLdStringify(jsonLd) }}
            />

            <ReadingProgressBar readingTimeMinutes={readingTimeMinutes} />

            <article className="article-kannada-scope px-6 pt-12 pb-4 max-w-300 mx-auto lg:pl-20">
                <div className="max-w-4xl mx-auto">
                    <ArticleHeader
                        title={article.title}
                        subtitle={article.subtitle}
                        sectionLabel={sectionLabel}
                        sectionSlug={article.section}
                        contentTypeLabel={article.contentType}
                        publishedAt={article.publishedAt}
                        updatedAt={article.updatedAt}
                    />
                </div>

                <div className="max-w-190 mx-auto">
                    <ArticleBody
                        blocks={article.bodyBlocks}
                        content={article.body}
                    />
                    <TagsList tags={article.tags || []} />
                    <SourcesList sources={article.sources || []} />
                </div>

                <div className="max-w-4xl mx-auto mt-8">
                    <ContinueReading
                        items={recommendations}
                    />
                </div>
            </article>
        </>
    );
}
