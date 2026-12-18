export interface WebEnvironment {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  powersyncUrl: string | null;
  workerUrl: string | null;
  isProduction: boolean;
}

export const environment: WebEnvironment = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL?.trim() || null,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || null,
  powersyncUrl: import.meta.env.VITE_POWERSYNC_URL?.trim() || null,
  workerUrl: import.meta.env.VITE_WORKER_URL?.trim() || null,
  isProduction: import.meta.env.PROD,
};

export function isWorkerConfigured(): boolean {
  return Boolean(environment.workerUrl);
}
