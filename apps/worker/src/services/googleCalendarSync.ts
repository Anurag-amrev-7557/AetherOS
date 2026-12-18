import { google } from 'googleapis';
import crypto from 'node:crypto';
import { getSupabaseAdmin } from '../middleware/auth.js';
import { getEnvironment } from '../config/environment.js';

function createOAuthClient() {
  const environment = getEnvironment();
  const clientId = environment.GOOGLE_CLIENT_ID;
  const clientSecret = environment.GOOGLE_CLIENT_SECRET;
  const redirectUri = environment.GOOGLE_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('Google OAuth environment variables are not configured.');
  }
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

function oauthStateSecret(): string {
  const environment = getEnvironment();
  const secret =
    environment.GOOGLE_OAUTH_STATE_SECRET || environment.GOOGLE_CLIENT_SECRET;
  if (!secret) throw new Error('Google OAuth environment variables are not configured.');
  return secret;
}

function base64Url(input: Buffer): string {
  return input.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function createGoogleOAuthState(userId: string): string {
  const payload = JSON.stringify({
    userId,
    nonce: crypto.randomUUID(),
    expiresAt: Date.now() + 10 * 60 * 1000,
  });
  const payloadPart = base64Url(Buffer.from(payload));
  const signature = base64Url(
    crypto.createHmac('sha256', oauthStateSecret()).update(payloadPart).digest(),
  );
  return `${payloadPart}.${signature}`;
}

export function verifyGoogleOAuthState(state: string): string {
  const [payloadPart, signature, extra] = state.split('.');
  if (!payloadPart || !signature || extra) throw new Error('Invalid OAuth state.');
  const expected = base64Url(
    crypto.createHmac('sha256', oauthStateSecret()).update(payloadPart).digest(),
  );
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    throw new Error('Invalid OAuth state.');
  }
  const payload = JSON.parse(
    Buffer.from(payloadPart, 'base64url').toString('utf8'),
  ) as { userId?: string; expiresAt?: number };
  if (
    !payload.userId ||
    !payload.expiresAt ||
    payload.expiresAt < Date.now()
  ) {
    throw new Error('Expired OAuth state.');
  }
  return payload.userId;
}

export function getGoogleAuthUrl(stateToken: string): string {
  const oauth2 = createOAuthClient();
  return oauth2.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/calendar.events'],
    state: stateToken,
  });
}

export async function exchangeCodeAndStoreTokens(userId: string, code: string) {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    throw new Error('Supabase admin client is not configured.');
  }

  const oauth2 = createOAuthClient();
  const { tokens } = await oauth2.getToken(code);
  if (!tokens.access_token || !tokens.refresh_token) {
    throw new Error('Missing refresh_token from Google OAuth response.');
  }

  const { error: integrationError } = await supabaseAdmin.from('calendar_integrations').upsert({
    user_id: userId,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_expires_at: new Date(
      tokens.expiry_date ?? Date.now() + 3600_000,
    ).toISOString(),
    updated_at: new Date().toISOString(),
  });
  if (integrationError) throw integrationError;

  await pullGoogleCalendarEvents(userId);
}

interface CalendarIntegrationRow {
  user_id: string;
  calendar_id: string | null;
  access_token: string;
  refresh_token: string;
  token_expires_at: string;
  sync_token: string | null;
}

async function getAuthedCalendar(userId: string) {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    throw new Error('Supabase admin client is not configured.');
  }

  const { data, error } = await supabaseAdmin
    .from('calendar_integrations')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error || !data) {
    throw new Error('Google Calendar not connected.');
  }

  const integration = data as CalendarIntegrationRow;
  const oauth2 = createOAuthClient();
  oauth2.setCredentials({
    access_token: integration.access_token,
    refresh_token: integration.refresh_token,
    expiry_date: new Date(integration.token_expires_at).getTime(),
  });

  let tokenWriteError: Error | null = null;
  let tokenWrite = Promise.resolve();
  oauth2.on('tokens', (newTokens) => {
    if (newTokens.access_token) {
      tokenWrite = tokenWrite
        .then(async () => {
          const { error: tokenError } = await supabaseAdmin
            .from('calendar_integrations')
            .update({
              access_token: newTokens.access_token,
              token_expires_at: new Date(
                newTokens.expiry_date ?? Date.now() + 3600_000,
              ).toISOString(),
            })
            .eq('user_id', userId);
          if (tokenError) throw tokenError;
        })
        .catch((error: unknown) => {
          tokenWriteError =
            error instanceof Error ? error : new Error(String(error));
        });
    }
  });

  return {
    supabaseAdmin,
    calendar: google.calendar({ version: 'v3', auth: oauth2 }),
    integration,
    persistRefreshedToken: async () => {
      await tokenWrite;
      if (tokenWriteError) throw tokenWriteError;
    },
  };
}

export async function pullGoogleCalendarEvents(
  userId: string,
  retryCount = 0,
): Promise<void> {
  const { supabaseAdmin, calendar, integration, persistRefreshedToken } =
    await getAuthedCalendar(userId);
  let pageToken: string | undefined;
  let nextSyncToken: string | undefined;

  try {
    do {
      const res = await calendar.events.list({
        calendarId: integration.calendar_id || 'primary',
        syncToken: integration.sync_token ?? undefined,
        singleEvents: true,
        timeMin: integration.sync_token
          ? undefined
          : new Date(Date.now() - 30 * 86400_000).toISOString(),
        pageToken,
      });
      await persistRefreshedToken();

      for (const ev of res.data.items ?? []) {
        if (!ev.id) continue;

        if (ev.status === 'cancelled') {
          const { error: deleteError } = await supabaseAdmin
            .from('time_blocks')
            .delete()
            .eq('user_id', userId)
            .eq('external_provider_id', ev.id);
          if (deleteError) throw deleteError;
          continue;
        }

        const startIso = ev.start?.dateTime ?? ev.start?.date;
        const endIso = ev.end?.dateTime ?? ev.end?.date;
        if (!startIso || !endIso) continue;

        const nowIso = new Date().toISOString();
        const { error: upsertError } = await supabaseAdmin
          .from('time_blocks')
          .upsert(
            {
              user_id: userId,
              title: ev.summary || '(Untitled Event)',
              start_at: new Date(startIso).toISOString(),
              end_at: new Date(endIso).toISOString(),
              external_provider_id: ev.id,
              external_etag: ev.etag ?? null,
              sync_origin: 'google',
              last_synced_at: nowIso,
              updated_at: nowIso,
            },
            { onConflict: 'user_id,external_provider_id' },
          );
        if (upsertError) throw upsertError;
      }

      pageToken = res.data.nextPageToken ?? undefined;
      nextSyncToken = res.data.nextSyncToken ?? undefined;
    } while (pageToken);

    if (nextSyncToken) {
      const { error: syncTokenError } = await supabaseAdmin
        .from('calendar_integrations')
        .update({
          sync_token: nextSyncToken,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId);
      if (syncTokenError) throw syncTokenError;
    }
  } catch (err: unknown) {
    if ((err as { code?: number })?.code === 410 && retryCount < 1) {
      const { error: resetError } = await supabaseAdmin
        .from('calendar_integrations')
        .update({ sync_token: null })
        .eq('user_id', userId);
      if (resetError) throw resetError;
      await pullGoogleCalendarEvents(userId, retryCount + 1);
      return;
    }
    throw err;
  }
}

export interface TimeBlockSyncRecord {
  id: string;
  user_id: string;
  title: string;
  start_at: string;
  end_at: string;
  external_provider_id: string | null;
  sync_origin: string | null;
  last_synced_at: string | null;
  updated_at: string;
}

export async function pushTimeBlockToGoogle(
  record: TimeBlockSyncRecord,
  isDeleted = false,
): Promise<void> {
  if (
    record.sync_origin === 'google' &&
    record.last_synced_at &&
    new Date(record.updated_at).getTime() <=
      new Date(record.last_synced_at).getTime() + 1000
  ) {
    return;
  }

  const { supabaseAdmin, calendar, integration, persistRefreshedToken } =
    await getAuthedCalendar(record.user_id);
  const calendarId = integration.calendar_id || 'primary';

  if (isDeleted) {
    if (record.external_provider_id) {
      try {
        await calendar.events.delete({
          calendarId,
          eventId: record.external_provider_id,
        });
      } catch (error) {
        if ((error as { code?: number })?.code !== 404) throw error;
      }
      await persistRefreshedToken();
    }
    return;
  }

  const eventBody = {
    summary: record.title,
    start: { dateTime: record.start_at },
    end: { dateTime: record.end_at },
  };

  if (record.external_provider_id) {
    const updated = await calendar.events.patch({
      calendarId,
      eventId: record.external_provider_id,
      requestBody: eventBody,
    });
    await persistRefreshedToken();
    const { error: updateError } = await supabaseAdmin
      .from('time_blocks')
      .update({
        external_etag: updated.data.etag ?? null,
        sync_origin: 'aether',
        last_synced_at: new Date().toISOString(),
      })
      .eq('id', record.id)
      .eq('user_id', record.user_id);
    if (updateError) throw updateError;
  } else {
    const created = await calendar.events.insert({
      calendarId,
      requestBody: eventBody,
    });
    await persistRefreshedToken();
    if (!created.data.id) {
      throw new Error('Google Calendar did not return an event ID.');
    }
    const { error: updateError } = await supabaseAdmin
      .from('time_blocks')
      .update({
        external_provider_id: created.data.id,
        external_etag: created.data.etag ?? null,
        sync_origin: 'aether',
        last_synced_at: new Date().toISOString(),
      })
      .eq('id', record.id)
      .eq('user_id', record.user_id);
    if (updateError) throw updateError;
  }
}
