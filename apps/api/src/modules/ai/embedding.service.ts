import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import {
  EmbeddingProviderError,
  type EmbeddingProvider,
} from './embedding.types.js';

function normalizeVector(vec: number[]): number[] {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) {
    norm += vec[i] * vec[i];
  }
  const mag = Math.sqrt(norm);
  if (mag === 0) return vec;
  return vec.map((v) => v / mag);
}

function fitDimensions(vec: number[], targetDims: number): number[] {
  if (vec.length === targetDims) return normalizeVector(vec);
  if (vec.length < targetDims) {
    const padded = vec.concat(Array(targetDims - vec.length).fill(0));
    return normalizeVector(padded);
  }
  throw new EmbeddingProviderError(
    `Embedding dimension mismatch: model returned ${vec.length} dimensions, expected <= ${targetDims}`,
    false
  );
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  maxRetries = 3
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.ok) {
        return response;
      }

      const retryable =
        response.status === 429 ||
        response.status === 408 ||
        response.status >= 500;

      const bodyText = await response.text().catch(() => '');
      if (!retryable || attempt === maxRetries) {
        throw new EmbeddingProviderError(
          `Embedding API request failed (${response.status}): ${bodyText.slice(0, 200)}`,
          retryable,
          response.status
        );
      }

      const retryAfterHeader = response.headers.get('retry-after');
      const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
      const delayMs = Number.isFinite(retryAfterSec)
        ? Math.min(retryAfterSec * 1000, 15_000)
        : Math.min(1000 * 2 ** attempt + Math.random() * 300, 15_000);

      logger.warn('Embedding API rate-limited or transient error; retrying', {
        status: response.status,
        attempt: attempt + 1,
        delayMs: Math.round(delayMs),
      });
      await new Promise((r) => setTimeout(r, delayMs));
    } catch (err) {
      lastError = err;
      if (err instanceof EmbeddingProviderError && !err.retryable) {
        throw err;
      }
      if (attempt === maxRetries) {
        throw err instanceof EmbeddingProviderError
          ? err
          : new EmbeddingProviderError(
              `Embedding API request error: ${
                err instanceof Error ? err.message : String(err)
              }`,
              true
            );
      }
      const delayMs = Math.min(1000 * 2 ** attempt, 10_000);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}

class OpenAIStyleEmbeddingProvider implements EmbeddingProvider {
  public readonly providerName: string;
  public readonly model: string;
  public readonly dimensions: number;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;

  constructor(options: {
    providerName: string;
    model: string;
    dimensions: number;
    baseUrl: string;
    apiKey: string;
    timeoutMs: number;
  }) {
    this.providerName = options.providerName;
    this.model = options.model;
    this.dimensions = options.dimensions;
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const sendDimensions =
      this.providerName === 'openai' ||
      this.baseUrl.includes('openrouter.ai');

    const response = await fetchWithRetry(
      `${this.baseUrl}/embeddings`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
          ...(this.baseUrl.includes('openrouter.ai')
            ? { 'HTTP-Referer': env.APP_URL, 'X-Title': 'ViralDocs' }
            : {}),
        },
        body: JSON.stringify({
          model: this.model,
          input: texts,
          ...(sendDimensions ? { dimensions: this.dimensions } : {}),
        }),
      },
      this.timeoutMs
    );

    const json = (await response.json()) as {
      data?: Array<{ index: number; embedding: number[] }>;
    };

    if (!Array.isArray(json.data)) {
      throw new EmbeddingProviderError(
        'Invalid embedding response structure',
        false
      );
    }

    const sorted = [...json.data].sort((a, b) => a.index - b.index);
    return sorted.map((item) => fitDimensions(item.embedding, this.dimensions));
  }

  async embedQuery(text: string): Promise<number[]> {
    const [vec] = await this.embedBatch([text]);
    return vec;
  }
}

class GeminiEmbeddingProvider implements EmbeddingProvider {
  public readonly providerName = 'gemini';
  public readonly model: string;
  public readonly dimensions: number;
  private readonly apiKey: string;
  private readonly timeoutMs: number;

  constructor(options: {
    model: string;
    dimensions: number;
    apiKey: string;
    timeoutMs: number;
  }) {
    this.model = options.model;
    this.dimensions = options.dimensions;
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const modelPath = this.model.startsWith('models/')
      ? this.model
      : `models/${this.model}`;

    const response = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/${modelPath}:batchEmbedContents`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          requests: texts.map((text) => ({
            model: modelPath,
            content: { parts: [{ text }] },
            outputDimensionality: this.dimensions,
          })),
        }),
      },
      this.timeoutMs
    );

    const json = (await response.json()) as {
      embeddings?: Array<{ values: number[] }>;
    };

    if (!Array.isArray(json.embeddings)) {
      throw new EmbeddingProviderError(
        'Invalid Gemini embedding response structure',
        false
      );
    }

    return json.embeddings.map((e) => fitDimensions(e.values, this.dimensions));
  }

  async embedQuery(text: string): Promise<number[]> {
    const [vec] = await this.embedBatch([text]);
    return vec;
  }
}

/**
 * Deterministic hashed feature-projection embedder used in automated tests
 * and offline development when no external embedding API key is configured.
 * Maps unigrams, bigrams, and character trigrams into a normalized dense vector
 * so pgvector cosine similarity genuinely ranks topically related chunks.
 */
export class DeterministicMockEmbeddingProvider implements EmbeddingProvider {
  public readonly providerName = 'mock';
  public readonly model = 'deterministic-hash-v1';
  public readonly dimensions: number;

  constructor(dimensions = 1536) {
    this.dimensions = dimensions;
  }

  private fnv1a(str: string, seed = 2166136261): number {
    let hash = seed;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  private embedSingle(text: string): number[] {
    const vec = new Array<number>(this.dimensions).fill(0);
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    const addFeature = (feature: string, weight: number) => {
      const idx = this.fnv1a(feature, 2166136261) % this.dimensions;
      const sign = (this.fnv1a(feature, 374761393) & 1) === 0 ? 1 : -1;
      vec[idx] += sign * weight;
    };

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      addFeature(`w:${tok}`, 2.0);
      if (tok.length >= 4) {
        addFeature(`stem:${tok.slice(0, 4)}`, 1.0);
      }
      if (i + 1 < tokens.length) {
        addFeature(`bg:${tok}_${tokens[i + 1]}`, 1.5);
      }
      for (let j = 0; j <= tok.length - 3; j++) {
        addFeature(`c3:${tok.slice(j, j + 3)}`, 0.4);
      }
    }

    // Ensure non-zero vector even for tiny strings
    if (tokens.length === 0) {
      vec[0] = 1;
    }

    return normalizeVector(vec);
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.embedSingle(t));
  }

  async embedQuery(text: string): Promise<number[]> {
    return this.embedSingle(text);
  }
}

export function createEmbeddingProvider(): EmbeddingProvider {
  if (env.EMBEDDING_PROVIDER === 'mock') {
    return new DeterministicMockEmbeddingProvider(env.EMBEDDING_DIMENSIONS);
  }

  if (env.EMBEDDING_PROVIDER === 'openai') {
    if (!env.EMBEDDING_API_KEY) {
      throw new Error(
        'EMBEDDING_API_KEY is required when EMBEDDING_PROVIDER=openai'
      );
    }
    return new OpenAIStyleEmbeddingProvider({
      providerName: 'openai',
      model: env.EMBEDDING_MODEL,
      dimensions: env.EMBEDDING_DIMENSIONS,
      baseUrl: env.EMBEDDING_BASE_URL || 'https://api.openai.com/v1',
      apiKey: env.EMBEDDING_API_KEY,
      timeoutMs: env.EMBEDDING_TIMEOUT_MS,
    });
  }

  if (env.EMBEDDING_PROVIDER === 'openai-compatible') {
    if (!env.EMBEDDING_BASE_URL) {
      throw new Error(
        'EMBEDDING_BASE_URL is required when EMBEDDING_PROVIDER=openai-compatible'
      );
    }
    return new OpenAIStyleEmbeddingProvider({
      providerName: 'openai-compatible',
      model: env.EMBEDDING_MODEL,
      dimensions: env.EMBEDDING_DIMENSIONS,
      baseUrl: env.EMBEDDING_BASE_URL,
      apiKey: env.EMBEDDING_API_KEY,
      timeoutMs: env.EMBEDDING_TIMEOUT_MS,
    });
  }

  if (env.EMBEDDING_PROVIDER === 'gemini') {
    if (!env.EMBEDDING_API_KEY) {
      throw new Error(
        'EMBEDDING_API_KEY is required when EMBEDDING_PROVIDER=gemini'
      );
    }
    return new GeminiEmbeddingProvider({
      model: env.EMBEDDING_MODEL,
      dimensions: env.EMBEDDING_DIMENSIONS,
      apiKey: env.EMBEDDING_API_KEY,
      timeoutMs: env.EMBEDDING_TIMEOUT_MS,
    });
  }

  throw new Error(`Unsupported EMBEDDING_PROVIDER: ${env.EMBEDDING_PROVIDER}`);
}

/**
 * Generates embeddings for chunk texts in bounded batches while respecting
 * configurable concurrency limits.
 */
export async function embedTextsWithConcurrency(
  provider: EmbeddingProvider,
  texts: string[],
  options?: { batchSize?: number; concurrency?: number }
): Promise<number[][]> {
  if (texts.length === 0) return [];

  const batchSize = options?.batchSize ?? 16;
  const concurrency = Math.max(1, options?.concurrency ?? env.EMBEDDING_CONCURRENCY);

  const batches: Array<{ start: number; items: string[] }> = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    batches.push({ start: i, items: texts.slice(i, i + batchSize) });
  }

  const results: number[][] = Array(texts.length);
  let cursor = 0;

  async function worker() {
    while (cursor < batches.length) {
      const idx = cursor++;
      const batch = batches[idx];
      const embeddings = await provider.embedBatch(batch.items);
      for (let j = 0; j < embeddings.length; j++) {
        results[batch.start + j] = embeddings[j];
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, batches.length) },
    () => worker()
  );
  await Promise.all(workers);

  return results;
}

export function formatPgVectorLiteral(vector: number[]): string {
  return `[${vector.map((n) => (Number.isFinite(n) ? n.toFixed(6) : '0')).join(',')}]`;
}
