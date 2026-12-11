export interface StorageProvider {
  readonly kind: 'local' | 's3' | 'vercel-blob';
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
