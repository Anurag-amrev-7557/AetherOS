import crypto from 'node:crypto';
import { getSupabaseAdmin } from '../middleware/auth.js';
import { getEnvironment } from '../config/environment.js';

const CHUNK_CHAR_SIZE = 1200;
const CHUNK_OVERLAP = 200;

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function chunkText(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= CHUNK_CHAR_SIZE) return [normalized];

  const chunks: string[] = [];
  let start = 0;

  while (start < normalized.length) {
    let end = Math.min(start + CHUNK_CHAR_SIZE, normalized.length);
    if (end < normalized.length) {
      const lastSpace = normalized.lastIndexOf(' ', end);
      if (lastSpace > start + CHUNK_CHAR_SIZE * 0.6) {
        end = lastSpace;
      }
    }
    chunks.push(normalized.slice(start, end).trim());
    if (end >= normalized.length) break;
    start = Math.max(0, end - CHUNK_OVERLAP);
  }

  return chunks;
}

export async function generateEmbeddings(inputs: string[]): Promise<number[][]> {
  if (inputs.length === 0) return [];
  const environment = getEnvironment();
  const apiKey = environment.EMBEDDING_API_KEY;
  if (!apiKey) {
    throw new Error('EMBEDDING_API_KEY is not configured on worker.');
  }

  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 20_000);
  let response: Response;
  try {
    response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: environment.EMBEDDING_MODEL,
        input: inputs,
      }),
      signal: abortController.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new Error(`Embedding API returned status ${response.status}.`);
  }

  const json: unknown = await response.json();
  if (
    typeof json !== 'object' ||
    json === null ||
    !('data' in json) ||
    !Array.isArray(json.data)
  ) {
    throw new Error('Embedding API returned an invalid response.');
  }
  const embeddings = json.data as unknown[];
  const indexedVectors = embeddings.map((item) => {
    if (
      typeof item !== 'object' ||
      item === null ||
      !('index' in item) ||
      !Number.isInteger(item.index) ||
      !('embedding' in item) ||
      !Array.isArray(item.embedding) ||
      !item.embedding.every(
        (value) => typeof value === 'number' && Number.isFinite(value),
      )
    ) {
      throw new Error('Embedding API returned an invalid vector.');
    }
    return {
      index: item.index as number,
      embedding: item.embedding as number[],
    };
  });
  const vectors = indexedVectors
    .sort((a, b) => a.index - b.index)
    .map((item, index) => {
      if (item.index !== index) {
        throw new Error('Embedding API returned invalid vector indexes.');
      }
      return item.embedding;
    });
  if (
    vectors.length !== inputs.length ||
    vectors.some((vector) => vector.length !== 1536)
  ) {
    throw new Error('Embedding API returned invalid vector dimensions.');
  }
  return vectors;
}

export async function indexObjectEmbeddings(params: {
  userId: string;
  objectId: string;
  objectType: 'note' | 'bookmark' | 'highlight';
  title: string;
  body: string;
}): Promise<{ indexedChunks: number; skipped: boolean }> {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    throw new Error('Supabase admin client is not configured.');
  }

  const { data: ownedObject, error: ownershipError } = await supabaseAdmin
    .from('objects')
    .select('id, type, archived, deleted_at')
    .eq('id', params.objectId)
    .eq('user_id', params.userId)
    .maybeSingle();
  if (ownershipError) throw ownershipError;
  if (!ownedObject || ownedObject.type !== params.objectType) {
    throw new Error('Object is not owned by the authenticated user.');
  }
  if (ownedObject.archived || ownedObject.deleted_at) {
    const { error: deleteError } = await supabaseAdmin
      .from('object_embeddings')
      .delete()
      .eq('user_id', params.userId)
      .eq('object_id', params.objectId);
    if (deleteError) throw deleteError;
    return { indexedChunks: 0, skipped: true };
  }

  const combinedText = `${params.title.trim()}\n\n${params.body.trim()}`.trim();
  if (!combinedText) {
    const { error: deleteError } = await supabaseAdmin
      .from('object_embeddings')
      .delete()
      .eq('user_id', params.userId)
      .eq('object_id', params.objectId);
    if (deleteError) throw deleteError;
    return { indexedChunks: 0, skipped: false };
  }

  const contentHash = sha256Hex(combinedText);

  const { data: existing, error: existingError } = await supabaseAdmin
    .from('object_embeddings')
    .select('content_hash')
    .eq('user_id', params.userId)
    .eq('object_id', params.objectId)
    .limit(1)
    .maybeSingle();
  if (existingError) throw existingError;

  if (existing?.content_hash === contentHash) {
    return { indexedChunks: 0, skipped: true };
  }

  const chunks = chunkText(combinedText);
  const vectors = await generateEmbeddings(chunks);
  const nowIso = new Date().toISOString();

  const rows = chunks.map((chunk, idx) => ({
    user_id: params.userId,
    object_id: params.objectId,
    object_type: params.objectType,
    chunk_index: idx,
    chunk_text: chunk,
    content_hash: contentHash,
    embedding: JSON.stringify(vectors[idx]),
    updated_at: nowIso,
  }));

  const { error } = await supabaseAdmin
    .from('object_embeddings')
    .upsert(rows, { onConflict: 'object_id,chunk_index' });
  if (error) throw error;

  const { error: cleanupError } = await supabaseAdmin
    .from('object_embeddings')
    .delete()
    .eq('user_id', params.userId)
    .eq('object_id', params.objectId)
    .gte('chunk_index', rows.length);
  if (cleanupError) throw cleanupError;

  return { indexedChunks: rows.length, skipped: false };
}
