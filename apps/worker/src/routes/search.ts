import { createClient } from '@supabase/supabase-js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { verifySupabaseUser } from '../middleware/auth.js';
import { getEnvironment } from '../config/environment.js';
import {
  generateEmbeddings,
  indexObjectEmbeddings,
} from '../services/index.js';

const IndexObjectSchema = z.object({
  objectId: z.string().uuid(),
  objectType: z.enum(['note', 'bookmark', 'highlight']),
  title: z.string().max(500).default(''),
  body: z.string().max(150_000).default(''),
});

const SemanticSearchSchema = z.object({
  query: z.string().min(2).max(500),
  types: z
    .array(z.enum(['note', 'bookmark', 'highlight']))
    .default(['note', 'bookmark', 'highlight']),
  limit: z.number().int().min(1).max(50).default(20),
});

const RelatedObjectsSchema = z.object({
  objectId: z.string().uuid(),
  types: z
    .array(z.enum(['note', 'bookmark', 'highlight']))
    .default(['note', 'bookmark', 'highlight']),
  limit: z.number().int().min(1).max(20).default(8),
});

export async function registerSearchRoutes(app: FastifyInstance) {
  app.post('/api/search/index-object', async (req, reply) => {
    const user = await verifySupabaseUser(req, reply);
    if (!user) return;

    const parsed = IndexObjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid index-object payload' });
    }

    const result = await indexObjectEmbeddings({
      userId: user.id,
      ...parsed.data,
    });

    return result;
  });

  app.post('/api/search/semantic', async (req, reply) => {
    const user = await verifySupabaseUser(req, reply);
    if (!user) return;

    const environment = getEnvironment();
    const supabaseUrl = environment.SUPABASE_URL;
    const supabaseAnonKey = environment.SUPABASE_ANON_KEY;
    const authHeader = req.headers.authorization;
    if (!supabaseUrl || !supabaseAnonKey || !authHeader) {
      return reply.status(503).send({ error: 'Supabase is not configured' });
    }

    const parsed = SemanticSearchSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid semantic search payload' });
    }

    const { query, types, limit } = parsed.data;
    const [queryVector] = await generateEmbeddings([query]);

    const userSupabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: { Authorization: authHeader },
      },
    });

    const { data, error } = await userSupabase.rpc('match_object_embeddings', {
      query_embedding: JSON.stringify(queryVector),
      match_count: limit,
      filter_types: types,
      min_similarity: 0.25,
    });

    if (error) {
      req.log.error(error, 'Semantic search RPC failed');
      return reply.status(500).send({ error: 'Semantic search failed' });
    }

    return { results: data ?? [] };
  });

  app.post('/api/search/related', async (req, reply) => {
    const user = await verifySupabaseUser(req, reply);
    if (!user) return;

    const environment = getEnvironment();
    const supabaseUrl = environment.SUPABASE_URL;
    const supabaseAnonKey = environment.SUPABASE_ANON_KEY;
    const authHeader = req.headers.authorization;
    if (!supabaseUrl || !supabaseAnonKey || !authHeader) {
      return reply.status(503).send({ error: 'Supabase is not configured' });
    }

    const parsed = RelatedObjectsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid related objects payload' });
    }

    const { objectId, types, limit } = parsed.data;

    const userSupabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: { Authorization: authHeader },
      },
    });

    const { data, error } = await userSupabase.rpc('match_related_objects', {
      target_object_id: objectId,
      match_count: limit,
      filter_types: types,
      min_similarity: 0.30,
    });

    if (error) {
      req.log.error(error, 'Related objects RPC failed');
      return reply.status(500).send({ error: 'Related objects lookup failed' });
    }

    return { results: data ?? [] };
  });
}
