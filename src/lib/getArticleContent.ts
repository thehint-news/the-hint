import { cache } from "react";
import fs from "fs";
import path from "path";
import { parseMarkdown } from "./content/parser"; // assuming we can still use this existing parser

import { ArticleMetadata } from "./contentLoader";

export const getArticleContent = cache(async (section: string, slug: string) => {
    // 1. Read Content Graph directly
    const graphPath = path.join(process.cwd(), ".cache", "contentGraph.json");
    if (!fs.existsSync(graphPath)) {
        throw new Error("Content graph not found. Please run the content graph generator.");
    }

    const rawGraph = fs.readFileSync(graphPath, "utf-8");
    const contentGraph = JSON.parse(rawGraph);

    // 2. Locate Article Metadata using compound identity section/slug
    const compoundId = `${section}/${slug}`;
    const articleMeta = contentGraph.articles?.[compoundId] as ArticleMetadata | undefined;

    if (!articleMeta) {
        throw new Error(`Article metadata not found in content graph for: ${compoundId}`);
    }

    const { file, category } = articleMeta;
    
    // Construct the filesystem path instead of URL
    const filePath = path.join(process.cwd(), "src", "content", category, `${slug}.md`);

    try {
        if (!fs.existsSync(filePath)) {
            throw new Error(`Article markdown not found for slug '${slug}' at ${filePath}`);
        }

        const rawMarkdown = await fs.promises.readFile(filePath, "utf-8");
        return articleFromMarkdown(rawMarkdown, category, slug, articleMeta, file);
    } catch (error) {
        console.error("Failed to fetch article content:", error);
        throw error;
    }
});

/**
 * Map raw article Markdown to the Article shape used by pages.
 * Shared by build-time content (above) and live content fetched from Git
 * (see content/live-articles.ts). `meta` is the content-graph entry when available.
 */
export function articleFromMarkdown(
    rawMarkdown: string,
    category: string,
    slug: string,
    meta?: Partial<ArticleMetadata>,
    file: string = `${category}/${slug}.md`,
) {
    const parsed = parseMarkdown(rawMarkdown, file);
    const { frontmatter, body } = parsed;

    const fr = frontmatter as unknown as Record<string, unknown>;
    const placement = (fr.placement as string | undefined) || ((fr.featured as boolean | undefined) ? 'lead' : 'standard');

    return {
        id: slug,
        section: category,
        title: meta?.title || frontmatter.title,
        subtitle: frontmatter.subtitle,
        contentType: frontmatter.contentType,
        publishedAt: frontmatter.publishedAt || meta?.date,
        updatedAt: frontmatter.updatedAt ?? null,
        placement: ['lead', 'top', 'standard'].includes(placement) ? placement : 'standard',
        tags: frontmatter.tags ?? [],
        sources: frontmatter.sources ?? [],
        image: meta?.image || frontmatter.image || null,
        socialImage: meta?.socialImage || (fr.socialImage as string) || null,
        imageWidth: meta?.imageWidth ?? (fr.imageWidth as number | undefined),
        imageHeight: meta?.imageHeight ?? (fr.imageHeight as number | undefined),
        imageType: meta?.imageType ?? (fr.imageType as string | undefined),
        bodyBlocks: frontmatter.bodyBlocks,
        body: body,
        isLead: frontmatter.isLead === true || placement === 'lead',
        leadMedia: frontmatter.leadMedia,
    };
}
