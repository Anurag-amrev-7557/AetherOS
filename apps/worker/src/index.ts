import Fastify from 'fastify';
import cors from '@fastify/cors';
import { loadEnvironment } from './config/environment.js';
import { configureSupabaseAdmin } from './middleware/auth.js';
import { registerCalendarRoutes } from './routes/calendar.js';
import { registerSearchRoutes } from './routes/search.js';
import { registerStorageRoutes } from './routes/storage.js';
import { registerArchiveRoutes } from './routes/archive.js';
import { registerAiRoutes } from './routes/ai.js';

const environment = loadEnvironment();
configureSupabaseAdmin({
  url: environment.SUPABASE_URL,
  key: environment.SUPABASE_SERVICE_ROLE_KEY,
});

const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });

app.setErrorHandler((error, request, reply) => {
  request.log.error(error, 'Unhandled worker request error');
  const normalizedError =
    error instanceof Error ? error : new Error(String(error));
  const candidateStatusCode =
    typeof error === 'object' &&
    error !== null &&
    'statusCode' in error &&
    typeof error.statusCode === 'number'
      ? error.statusCode
      : 500;
  const statusCode =
    candidateStatusCode >= 400 && candidateStatusCode < 500
      ? candidateStatusCode
      : 500;
  return reply
    .status(statusCode)
    .send({
      error:
        statusCode === 500 ? 'Internal server error' : normalizedError.message,
    });
});

await app.register(cors, {
  origin: environment.APP_ORIGIN,
  methods: ['POST', 'GET', 'DELETE', 'OPTIONS'],
});

app.get('/health', async () => ({
  ok: true,
  service: 'aether-worker',
}));

await registerStorageRoutes(app);
await registerCalendarRoutes(app);
await registerSearchRoutes(app);
await registerArchiveRoutes(app);
await registerAiRoutes(app);

await app.listen({ port: environment.PORT, host: '0.0.0.0' });
