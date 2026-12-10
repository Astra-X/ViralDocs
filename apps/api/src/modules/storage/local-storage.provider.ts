import fs from 'node:fs/promises';
import path from 'node:path';
import { ForbiddenError, NotFoundError } from '../../lib/errors.js';
import type { StorageProvider } from './storage.types.js';

export class LocalDiskStorageProvider implements StorageProvider {
  public readonly kind = 'local' as const;
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(key: string): string {
    const cleaned = key.replace(/^\/+/, '');
    if (!cleaned || cleaned.includes('..') || cleaned.includes('\0')) {
      throw new ForbiddenError('Invalid storage key');
    }
    const resolved = path.resolve(this.rootDir, cleaned);
    if (
      resolved !== this.rootDir &&
      !resolved.startsWith(`${this.rootDir}${path.sep}`)
    ) {
      throw new ForbiddenError('Storage key escapes root directory');
    }
    return resolved;
  }

  async put(key: string, data: Buffer, _contentType: string): Promise<void> {
    const filePath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, data);
  }

  async get(key: string): Promise<Buffer> {
    const filePath = this.resolveSafePath(key);
    try {
      return await fs.readFile(filePath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundError('Stored document file not found');
      }
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    const filePath = this.resolveSafePath(key);
    try {
      await fs.unlink(filePath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return; // Idempotent deletion
      }
      throw err;
    }
  }

  async exists(key: string): Promise<boolean> {
    const filePath = this.resolveSafePath(key);
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }
}
