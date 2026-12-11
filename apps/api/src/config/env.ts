import type { Request } from 'express';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../..');

dotenv.config({ path: path.join(repoRoot, '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  API_URL: z.string().url().default('http://localhost:4000'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),

  DATABASE_URL: z.string().default(''),
  DIRECT_URL: z.string().default(''),
  USE_EMBEDDED_DB: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),

  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('dev-insecure-jwt-secret-change-in-production-32chars'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),

  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  API_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(200),

  STORAGE_PROVIDER: z.enum(['local', 's3', 'vercel-blob']).default('local'),
  BLOB_READ_WRITE_TOKEN: z.string().default(''),
  LOCAL_STORAGE_DIR: z.string().default('./storage'),
  S3_BUCKET: z.string().default(''),
  S3_REGION: z.string().default('us-east-1'),
  S3_ENDPOINT: z.string().default(''),
  S3_ACCESS_KEY_ID: z.string().default(''),
  S3_SECRET_ACCESS_KEY: z.string().default(''),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),

  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().max(200).default(25),
  CHUNK_TARGET_TOKENS: z.coerce.number().int().min(100).max(4000).default(700),
  CHUNK_OVERLAP_TOKENS: z.coerce.number().int().min(0).max(1000).default(100),
  INGESTION_POLL_INTERVAL_MS: z.coerce.number().int().min(200).max(60_000).default(1500),
  INGESTION_MAX_RETRIES: z.coerce.number().int().min(1).max(10).default(3),
  INGESTION_RETENTION_VERSIONS: z.coerce.number().int().min(1).max(50).default(3),
  OCR_PROVIDER: z.enum(['none', 'tesseract']).default('none'),

  EMBEDDING_PROVIDER: z
    .enum(['openai', 'gemini', 'openai-compatible', 'mock'])
    .default('mock'),
  EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().min(64).max(4096).default(1536),
  EMBEDDING_API_KEY: z.string().default(''),
  EMBEDDING_BASE_URL: z.string().default(''),
  EMBEDDING_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),
  EMBEDDING_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),

  LLM_PROVIDER: z
    .enum(['openai', 'gemini', 'anthropic', 'openai-compatible', 'mock'])
    .default('mock'),
  LLM_MODEL: z.string().default('gpt-4o-mini'),
  LLM_API_KEY: z.string().default(''),
  LLM_BASE_URL: z.string().default(''),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180_000).default(45_000),
  LLM_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(128).max(8192).default(1500),
  LLM_TEMPERATURE: z.coerce.number().min(0).max(1).default(0.1),

  RAG_TOP_K: z.coerce.number().int().min(1).max(30).default(8),
  RAG_MIN_RELEVANCE_SCORE: z.coerce.number().min(0).max(1).default(0.15),
  RAG_MAX_CONTEXT_TOKENS: z.coerce.number().int().min(500).max(32000).default(4500),
  RAG_HYBRID_SEMANTIC_WEIGHT: z.coerce.number().min(0).max(1).default(0.75),
  RAG_HYBRID_LEXICAL_WEIGHT: z.coerce.number().min(0).max(1).default(0.25),
});

export type AppEnv = z.infer<typeof envSchema> & {
  REPO_ROOT: string;
  MAX_UPLOAD_SIZE_BYTES: number;
  IS_COOKIE_SECURE: boolean;
};

export function loadEnv(overrides: Partial<NodeJS.ProcessEnv> = {}): AppEnv {
  const raw = { ...process.env, ...overrides };
  const parsed = envSchema.parse(raw);

  const vercelHost =
    raw.VERCEL_PROJECT_PRODUCTION_URL || raw.VERCEL_URL || '';
  const resolvedAppUrl =
    !raw.APP_URL && vercelHost ? `https://${vercelHost}` : parsed.APP_URL;

  const hasVercelBlobCreds = Boolean(
    parsed.BLOB_READ_WRITE_TOKEN ||
      (raw.VERCEL_OIDC_TOKEN && raw.BLOB_STORE_ID)
  );
  const resolvedStorageProvider =
    !raw.STORAGE_PROVIDER &&
    parsed.NODE_ENV === 'production' &&
    hasVercelBlobCreds
      ? 'vercel-blob'
      : parsed.STORAGE_PROVIDER;

  if (parsed.NODE_ENV === 'production') {
    if (
      parsed.JWT_SECRET.includes('dev-insecure') ||
      parsed.JWT_SECRET.length < 32
    ) {
      throw new Error(
        'Production requires a strong JWT_SECRET of at least 32 characters.'
      );
    }
    if (parsed.USE_EMBEDDED_DB) {
      throw new Error('USE_EMBEDDED_DB cannot be enabled in production.');
    }
  }

  return {
    ...parsed,
    APP_URL: resolvedAppUrl,
    STORAGE_PROVIDER: resolvedStorageProvider,
    REPO_ROOT: repoRoot,
    MAX_UPLOAD_SIZE_BYTES: Math.floor(parsed.MAX_UPLOAD_SIZE_MB * 1024 * 1024),
    IS_COOKIE_SECURE:
      parsed.COOKIE_SECURE !== undefined
        ? parsed.COOKIE_SECURE
        : parsed.NODE_ENV === 'production',
  };
}

export const env: AppEnv = loadEnv();

export function getAllowedOrigins(): Set<string> {
  const origins = new Set(
    env.CORS_ORIGIN.split(',')
      .map((o) => o.trim())
      .filter(Boolean)
  );
  if (process.env.VERCEL === '1') {
    for (const host of [
      process.env.VERCEL_URL,
      process.env.VERCEL_BRANCH_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ]) {
      if (host) {
        origins.add(`https://${host}`);
      }
    }
    origins.add(env.APP_URL);
  }
  return origins;
}

export function isAllowedOrigin(
  req: Pick<Request, 'protocol' | 'get'>,
  origin: string | undefined
): boolean {
  if (!origin) return true;
  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.has(origin)) {
    return true;
  }
  if (process.env.VERCEL === '1') {
    const host = req.get('host');
    if (host && origin === `${req.protocol}://${host}`) {
      return true;
    }
  }
  return false;
}
