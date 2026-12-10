import crypto from 'node:crypto';
import path from 'node:path';
import type { SupportedMimeType } from '@viraldocs/shared';
import { env } from '../../config/env.js';
import { BadRequestError, PayloadTooLargeError } from '../../lib/errors.js';

export interface ValidatedUpload {
  sanitizedFilename: string;
  title: string;
  mimeType: SupportedMimeType;
  extension: 'pdf' | 'docx';
  fileSize: number;
  checksumSha256: string;
  buffer: Buffer;
}

const PDF_MAGIC = Buffer.from('%PDF-', 'ascii');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

const ALLOWED_EXTENSIONS = new Map<string, SupportedMimeType>([
  ['.pdf', 'application/pdf'],
  ['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
]);

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName || 'document');
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .trim();
  if (!cleaned) {
    return 'document';
  }
  return cleaned.slice(0, 240);
}

export function deriveTitleFromFilename(filename: string): string {
  const withoutExt = filename.replace(/\.(pdf|docx)$/i, '').trim();
  return (withoutExt || filename).slice(0, 255);
}

function isPdfBuffer(buffer: Buffer): boolean {
  const head = buffer.subarray(0, Math.min(buffer.length, 1024));
  return head.includes(PDF_MAGIC);
}

function isDocxBuffer(buffer: Buffer): boolean {
  if (buffer.length < 30) return false;
  if (!buffer.subarray(0, 4).equals(ZIP_MAGIC)) return false;
  // OOXML DOCX archives contain [Content_Types].xml and word/ entries
  return (
    buffer.includes(Buffer.from('word/', 'ascii')) &&
    buffer.includes(Buffer.from('[Content_Types].xml', 'ascii'))
  );
}

export function validateUploadedFile(file: Express.Multer.File | undefined): ValidatedUpload {
  if (!file) {
    throw new BadRequestError('No file was uploaded');
  }

  if (file.size <= 0 || file.buffer.length === 0) {
    throw new BadRequestError('Uploaded file is empty');
  }

  if (file.size > env.MAX_UPLOAD_SIZE_BYTES) {
    throw new PayloadTooLargeError(
      `File exceeds the maximum allowed size of ${env.MAX_UPLOAD_SIZE_MB} MB`
    );
  }

  const sanitizedFilename = sanitizeFilename(file.originalname);
  const ext = path.extname(sanitizedFilename).toLowerCase();
  const expectedMime = ALLOWED_EXTENSIONS.get(ext);

  if (!expectedMime) {
    throw new BadRequestError('Only PDF (.pdf) and Word (.docx) files are supported');
  }

  // Validate declared MIME type if provided (some clients send application/octet-stream)
  const declaredMime = file.mimetype?.toLowerCase();
  if (
    declaredMime &&
    declaredMime !== 'application/octet-stream' &&
    declaredMime !== expectedMime
  ) {
    throw new BadRequestError(
      `Declared MIME type (${declaredMime}) does not match file extension (${ext})`
    );
  }

  // Verify actual file magic bytes / internal signature
  if (ext === '.pdf') {
    if (!isPdfBuffer(file.buffer)) {
      throw new BadRequestError('File signature does not match a valid PDF document');
    }
  } else if (ext === '.docx') {
    if (!isDocxBuffer(file.buffer)) {
      throw new BadRequestError('File signature does not match a valid DOCX document');
    }
  }

  const checksumSha256 = crypto
    .createHash('sha256')
    .update(file.buffer)
    .digest('hex');

  return {
    sanitizedFilename,
    title: deriveTitleFromFilename(sanitizedFilename),
    mimeType: expectedMime,
    extension: ext === '.pdf' ? 'pdf' : 'docx',
    fileSize: file.size,
    checksumSha256,
    buffer: file.buffer,
  };
}
