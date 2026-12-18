import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { verifySupabaseUser } from '../middleware/auth.js';
import { getEnvironment } from '../config/environment.js';

let cachedR2Client: S3Client | null = null;

function getR2Client(): { client: S3Client; bucket: string } | null {
  const environment = getEnvironment();
  const accountId = environment.R2_ACCOUNT_ID;
  const accessKeyId = environment.R2_ACCESS_KEY_ID;
  const secretAccessKey = environment.R2_SECRET_ACCESS_KEY;
  const bucket = environment.R2_BUCKET_NAME;

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    return null;
  }

  if (!cachedR2Client) {
    cachedR2Client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  return { client: cachedR2Client, bucket };
}

const PresignUploadSchema = z.object({
  storageKey: z
    .string()
    .min(4)
    .max(200)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Invalid storage key'),
  contentType: z.string().min(3).max(100),
});

export async function registerStorageRoutes(app: FastifyInstance) {
  app.post('/api/storage/presign-upload', async (req, reply) => {
    const user = await verifySupabaseUser(req, reply);
    if (!user) return;

    const r2 = getR2Client();
    if (!r2) {
      return reply.status(503).send({ error: 'Cloudflare R2 is not configured' });
    }

    const parsed = PresignUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid presign-upload payload' });
    }

    const { storageKey, contentType } = parsed.data;
    const scopedKey = `${user.id}/${storageKey}`;

    const command = new PutObjectCommand({
      Bucket: r2.bucket,
      Key: scopedKey,
      ContentType: contentType,
    });

    const uploadUrl = await getSignedUrl(r2.client, command, { expiresIn: 900 });
    return { uploadUrl, scopedKey };
  });

  app.get('/api/storage/presign-download', async (req, reply) => {
    const user = await verifySupabaseUser(req, reply);
    if (!user) return;

    const r2 = getR2Client();
    if (!r2) {
      return reply.status(503).send({ error: 'Cloudflare R2 is not configured' });
    }

    const parsed = z
      .object({
        storageKey: z
          .string()
          .min(4)
          .max(200)
          .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Invalid storage key'),
      })
      .safeParse(req.query);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Missing storageKey query param' });
    }

    const scopedKey = `${user.id}/${parsed.data.storageKey}`;
    const command = new GetObjectCommand({
      Bucket: r2.bucket,
      Key: scopedKey,
    });

    const downloadUrl = await getSignedUrl(r2.client, command, { expiresIn: 3600 });
    return { downloadUrl };
  });

  app.delete('/api/storage/object', async (req, reply) => {
    const user = await verifySupabaseUser(req, reply);
    if (!user) return;

    const r2 = getR2Client();
    if (!r2) {
      return reply.status(503).send({ error: 'Cloudflare R2 is not configured' });
    }

    const parsed = z
      .object({
        storageKey: z
          .string()
          .min(4)
          .max(200)
          .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Invalid storage key'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid storage key' });
    }

    const command = new DeleteObjectCommand({
      Bucket: r2.bucket,
      Key: `${user.id}/${parsed.data.storageKey}`,
    });
    await r2.client.send(command);
    return { ok: true };
  });
}
