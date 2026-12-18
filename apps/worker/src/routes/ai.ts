import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { verifySupabaseUser } from '../middleware/auth.js';
import { getEnvironment } from '../config/environment.js';

const GenerateAiSchema = z.object({
  prompt: z.string().min(1).max(4000),
  action: z
    .enum([
      'continue',
      'summarize',
      'action_items',
      'brainstorm',
      'improve',
      'fix_grammar',
      'shorter',
      'bullet_list',
      'meeting_summary',
      'custom',
    ])
    .default('custom'),
  selection: z.string().max(12_000).optional(),
  documentText: z.string().max(40_000).default(''),
  contextSnippets: z
    .array(
      z.object({
        title: z.string().max(300),
        snippet: z.string().max(1000),
      }),
    )
    .max(8)
    .default([]),
});

interface OpenAiChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

export async function registerAiRoutes(app: FastifyInstance) {
  app.post('/api/ai/generate', async (req, reply) => {
    const user = await verifySupabaseUser(req, reply);
    if (!user) return;

    const parsed = GenerateAiSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid AI generation payload' });
    }

    const env = getEnvironment();
    const apiKey = env.LLM_API_KEY ?? env.EMBEDDING_API_KEY;
    if (!apiKey) {
      return reply.status(503).send({
        error: 'LLM provider not configured on worker',
        fallbackRequired: true,
      });
    }

    const { prompt, action, selection, documentText, contextSnippets } =
      parsed.data;

    const contextBlock =
      contextSnippets.length > 0
        ? `\n\nRelevant local workspace context:\n${contextSnippets
            .map((c) => `- [${c.title}]: ${c.snippet}`)
            .join('\n')}`
        : '';

    const userContent = [
      `Action: ${action}`,
      `Instruction: ${prompt}`,
      selection ? `Selected text:\n"""\n${selection}\n"""` : null,
      documentText
        ? `Page content:\n"""\n${documentText.slice(0, 8000)}\n"""`
        : null,
      contextBlock || null,
    ]
      .filter(Boolean)
      .join('\n\n');

    const baseUrl = env.LLM_BASE_URL.replace(/\/$/, '');
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        temperature: 0.4,
        max_tokens: 900,
        messages: [
          {
            role: 'system',
            content:
              'You are Aether AI inside a Notion-style personal knowledge OS. Respond concisely in clean Markdown without preamble or meta-commentary.',
          },
          {
            role: 'user',
            content: userContent,
          },
        ],
      }),
    });

    if (!res.ok) {
      req.log.warn({ status: res.status }, 'Upstream LLM request failed');
      return reply.status(502).send({
        error: 'Upstream LLM provider error',
        fallbackRequired: true,
      });
    }

    const payload = (await res.json()) as OpenAiChatResponse;
    const text = payload.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) {
      return reply.status(502).send({
        error: 'Empty LLM response',
        fallbackRequired: true,
      });
    }

    return {
      text,
      mode: 'cloud' as const,
      model: env.LLM_MODEL,
    };
  });
}
