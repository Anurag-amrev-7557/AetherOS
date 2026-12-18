import { Readability } from '@mozilla/readability';
import DOMPurify from 'isomorphic-dompurify';
import { parseHTML } from 'linkedom';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getSupabaseAdmin, verifySupabaseUser } from '../middleware/auth.js';
import { requestPublicHtml, resolvePublicTarget } from './publicTarget.js';

const ArchiveRequestSchema = z.object({
  url: z.string().url(),
});

export async function registerArchiveRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/archive', async (request, reply) => {
    if (getSupabaseAdmin() && !(await verifySupabaseUser(request, reply))) {
      return;
    }

    const parsed = ArchiveRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid URL payload' });
    }
    const targetUrl = parsed.data.url;

    let target: Awaited<ReturnType<typeof resolvePublicTarget>>;
    try {
      target = await resolvePublicTarget(targetUrl);
    } catch (error) {
      request.log.warn(error, 'Rejected archive target');
      return reply.status(400).send({ error: 'Archive target is not allowed' });
    }

    let response: Awaited<ReturnType<typeof requestPublicHtml>>;
    try {
      response = await requestPublicHtml(target);
    } catch (error) {
      request.log.warn(error, 'Archive target request failed');
      return reply.status(502).send({ error: 'Failed to fetch archive target' });
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      if (response.statusCode >= 300 && response.statusCode < 400) {
        return reply.status(502).send({ error: 'Redirects are not allowed' });
      }
      return reply
        .status(502)
        .send({ error: `Upstream returned ${response.statusCode}` });
    }

    if (!/^text\/(html|xhtml\+xml)(?:\s*;|$)/i.test(response.contentType)) {
      return reply
        .status(502)
        .send({ error: 'Upstream response is not HTML' });
    }

    try {
      const html = response.body;
      const { document } = parseHTML(html);
      const ogImage =
        document
          .querySelector('meta[property="og:image"]')
          ?.getAttribute('content') ?? undefined;
      const article = new Readability(document as unknown as Document).parse();
      const cleanHtml = DOMPurify.sanitize(article?.content ?? '', {
        FORBID_TAGS: ['script', 'style', 'iframe', 'noscript'],
        FORBID_ATTR: ['style', 'onclick', 'onload', 'onerror'],
      });
      const textContent = (article?.textContent ?? '').trim();
      const wordCount = textContent ? textContent.split(/\s+/).length : 0;

      return {
        title: article?.title || new URL(targetUrl).hostname.replace(/^www\./, ''),
        byline: article?.byline || undefined,
        siteName:
          article?.siteName ||
          new URL(targetUrl).hostname.replace(/^www\./, ''),
        excerpt: article?.excerpt || textContent.slice(0, 240),
        coverImage: ogImage,
        readTimeMin: Math.max(1, Math.ceil(wordCount / 220)),
        cleanHtml,
      };
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: 'Failed to archive target URL' });
    }
  });
}
