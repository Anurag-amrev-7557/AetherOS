import { z } from 'zod';

const EnvironmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SUPABASE_WEBHOOK_SECRET: z.string().min(16).optional(),
  EMBEDDING_API_KEY: z.string().min(1).optional(),
  EMBEDDING_MODEL: z.string().min(1).default('text-embedding-3-small'),
  LLM_API_KEY: z.string().min(1).optional(),
  LLM_MODEL: z.string().min(1).default('gpt-4o-mini'),
  LLM_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().url().optional(),
  GOOGLE_OAUTH_STATE_SECRET: z.string().min(16).optional(),
});

export type WorkerEnvironment = z.infer<typeof EnvironmentSchema>;

let activeEnvironment: WorkerEnvironment | null = null;

export function loadEnvironment(
  source: NodeJS.ProcessEnv = process.env,
): WorkerEnvironment {
  const result = EnvironmentSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid worker environment: ${result.error.issues
        .map((issue) => issue.path.join('.'))
        .join(', ')}`,
    );
  }
  activeEnvironment = result.data;
  return result.data;
}

export function getEnvironment(): WorkerEnvironment {
  if (!activeEnvironment) {
    return loadEnvironment();
  }
  return activeEnvironment;
}
