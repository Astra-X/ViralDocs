import path from 'node:path';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { LocalDiskStorageProvider } from './local-storage.provider.js';
import { S3StorageProvider } from './s3-storage.provider.js';
import type { StorageProvider } from './storage.types.js';
import { VercelBlobStorageProvider } from './vercel-blob-storage.provider.js';

export function createStorageProvider(): StorageProvider {
  if (env.STORAGE_PROVIDER === 'vercel-blob') {
    return new VercelBlobStorageProvider({
      token: env.BLOB_READ_WRITE_TOKEN || undefined,
    });
  }

  if (env.STORAGE_PROVIDER === 's3') {
    return new S3StorageProvider({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT || undefined,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    });
  }

  if (env.NODE_ENV === 'production') {
    logger.warn(
      'STORAGE_PROVIDER=local is active in production; configure STORAGE_PROVIDER=vercel-blob or s3 for durable private object storage.'
    );
  }

  const storageDir = path.isAbsolute(env.LOCAL_STORAGE_DIR)
    ? env.LOCAL_STORAGE_DIR
    : path.resolve(env.REPO_ROOT, env.LOCAL_STORAGE_DIR);

  return new LocalDiskStorageProvider(storageDir);
}
