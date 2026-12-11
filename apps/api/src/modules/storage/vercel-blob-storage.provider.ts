import { del, get, head, put } from '@vercel/blob';
import { NotFoundError } from '../../lib/errors.js';
import type { StorageProvider } from './storage.types.js';

export interface VercelBlobStorageConfig {
  token?: string;
}

export class VercelBlobStorageProvider implements StorageProvider {
  public readonly kind = 'vercel-blob' as const;
  private readonly token?: string;

  constructor(config: VercelBlobStorageConfig = {}) {
    this.token = config.token || undefined;
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    await put(key, data, {
      access: 'private',
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      ...(this.token ? { token: this.token } : {}),
    });
  }

  async get(key: string): Promise<Buffer> {
    const result = await get(key, {
      access: 'private',
      useCache: false,
      ...(this.token ? { token: this.token } : {}),
    });

    if (!result || result.statusCode !== 200 || !result.stream) {
      throw new NotFoundError('Stored document file not found');
    }

    const arrayBuffer = await new Response(result.stream).arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async delete(key: string): Promise<void> {
    await del(key, {
      ...(this.token ? { token: this.token } : {}),
    });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await head(key, {
        ...(this.token ? { token: this.token } : {}),
      });
      return true;
    } catch {
      return false;
    }
  }
}
