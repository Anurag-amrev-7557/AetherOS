import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getSupabaseAdmin, verifySupabaseUser } from '../middleware/auth.js';
import {
  exchangeCodeAndStoreTokens,
  createGoogleOAuthState,
  getGoogleAuthUrl,
  pullGoogleCalendarEvents,
  pushTimeBlockToGoogle,
  verifyGoogleOAuthState,
} from '../services/index.js';
import { getEnvironment } from '../config/environment.js';

const OAuthStartQuerySchema = z.object({
  format: z.enum(['json']).optional(),
});

const OAuthCallbackQuerySchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

const WebhookBodySchema = z.object({
  type: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  record: z.record(z.string(), z.unknown()).nullable().optional(),
  old_record: z.record(z.string(), z.unknown()).nullable().optional(),
});

const TimeBlockSyncRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  title: z.string().max(500),
  start_at: z.string().datetime({ offset: true }),
  end_at: z.string().datetime({ offset: true }),
  external_provider_id: z.string().nullable(),
  sync_origin: z.string().nullable(),
  last_synced_at: z.string().datetime({ offset: true }).nullable(),
  updated_at: z.string().datetime({ offset: true }),
});

export async function registerCalendarRoutes(app: FastifyInstance) {
  app.get('/api/calendar/status', async (req, reply) => {
    const user = await verifySupabaseUser(req, reply);
    if (!user) return;

    const admin = getSupabaseAdmin();
    if (!admin) return { connected: false };

    const { data, error } = await admin
      .from('calendar_integrations')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      req.log.error(error, 'Calendar status lookup failed');
      return reply.status(500).send({ error: 'Calendar status lookup failed' });
    }

    return { connected: Boolean(data) };
  });

  app.get('/api/calendar/oauth/start', async (req, reply) => {
    const admin = getSupabaseAdmin();
    if (!admin) {
      return reply.status(503).send({ error: 'Supabase is not configured' });
    }

    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice('Bearer '.length).trim()
      : undefined;
    const token = bearer;

    if (!token) {
      return reply.status(401).send({ error: 'Missing auth token' });
    }

    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) {
      return reply.status(401).send({ error: 'Invalid auth token' });
    }

    const parsed = OAuthStartQuerySchema.safeParse(req.query);
    const authUrl = getGoogleAuthUrl(createGoogleOAuthState(data.user.id));
    if (parsed.success && parsed.data.format === 'json') {
      return { authUrl };
    }
    return reply.redirect(authUrl);
  });

  app.get('/api/calendar/oauth/callback', async (req, reply) => {
    const parsed = OAuthCallbackQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Missing OAuth code or state' });
    }

    const userId = verifyGoogleOAuthState(parsed.data.state);
    await exchangeCodeAndStoreTokens(userId, parsed.data.code);
    const appOrigin = getEnvironment().APP_ORIGIN;
    return reply.redirect(`${appOrigin}?calendar_connected=1`);
  });

  app.post('/api/calendar/sync', async (req, reply) => {
    const user = await verifySupabaseUser(req, reply);
    if (!user) return;

    await pullGoogleCalendarEvents(user.id);
    return { ok: true };
  });

  app.post('/api/calendar/webhook/supabase', async (req, reply) => {
    const expectedSecret = getEnvironment().SUPABASE_WEBHOOK_SECRET;
    if (!expectedSecret) {
      return reply.status(503).send({ error: 'Webhook secret is not configured' });
    }
    const provided = req.headers['x-webhook-secret'];
    if (provided !== expectedSecret) {
      return reply.status(401).send({ error: 'Invalid webhook secret' });
    }

    const parsed = WebhookBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid webhook payload' });
    }

    const target =
      parsed.data.type === 'DELETE'
        ? parsed.data.old_record
        : parsed.data.record;

    if (!target) {
      return { ok: true };
    }

    const record = TimeBlockSyncRecordSchema.safeParse(target);
    if (!record.success) {
      return reply.status(400).send({ error: 'Invalid time block record' });
    }

    await pushTimeBlockToGoogle(
      record.data,
      parsed.data.type === 'DELETE',
    );

    return { ok: true };
  });
}
