import { environment } from '@/core/config/environment';

export function isWorkerConfigured(): boolean {
  return Boolean(environment.workerUrl);
}

export async function getGoogleCalendarStatus(
  accessToken: string | undefined,
): Promise<boolean> {
  const workerUrl = environment.workerUrl;
  if (!workerUrl || !accessToken || !navigator.onLine) return false;
  try {
    const res = await fetch(
      `${workerUrl.replace(/\/$/, '')}/api/calendar/status`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { connected?: boolean };
    return Boolean(data.connected);
  } catch {
    return false;
  }
}

export async function startGoogleCalendarOAuth(
  accessToken: string,
): Promise<boolean> {
  const workerUrl = environment.workerUrl;
  if (!workerUrl) return false;
  try {
    const response = await fetch(
      `${workerUrl.replace(/\/$/, '')}/api/calendar/oauth/start?format=json`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!response.ok) return false;
    const data = (await response.json()) as { authUrl?: string };
    if (!data.authUrl) return false;
    window.location.assign(data.authUrl);
    return true;
  } catch {
    return false;
  }
}

export async function triggerGoogleCalendarSync(
  accessToken: string,
): Promise<boolean> {
  const workerUrl = environment.workerUrl;
  if (!workerUrl || !navigator.onLine) return false;
  const res = await fetch(`${workerUrl.replace(/\/$/, '')}/api/calendar/sync`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return res.ok;
}
