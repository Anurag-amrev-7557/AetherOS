import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { getEnvironment } from '../config/environment.js';

let cachedAdmin: SupabaseClient | null = null;
let adminConfig: { url: string; key: string } | null | undefined;

export function configureSupabaseAdmin(config: {
  url: string | undefined;
  key: string | undefined;
}): void {
  adminConfig = config.url && config.key ? { url: config.url, key: config.key } : null;
  cachedAdmin = null;
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (cachedAdmin) return cachedAdmin;
  const environment = getEnvironment();
  const url = adminConfig?.url ?? environment.SUPABASE_URL;
  const key = adminConfig?.key ?? environment.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  cachedAdmin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAdmin;
}

export async function verifySupabaseUser(
  req: FastifyRequest,
  reply: FastifyReply,
): Promise<User | null> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    await reply.status(503).send({ error: 'Supabase is not configured on worker' });
    return null;
  }

  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : undefined;

  if (!token) {
    await reply.status(401).send({ error: 'Missing Authorization Bearer token' });
    return null;
  }

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) {
    await reply.status(401).send({ error: 'Invalid or expired Supabase token' });
    return null;
  }

  return data.user;
}
