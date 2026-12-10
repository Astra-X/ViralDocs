import crypto from 'node:crypto';
import type {
  DocumentDetailDTO,
  DocumentDTO,
  DocumentStatus,
  DocumentVersionDTO,
  ListDocumentsQuery,
  OcrStatus,
  PaginatedResponse,
  SupportedMimeType,
} from '@viraldocs/shared';
import { getPrisma, withSystemDb, withTenantDb } from '../../db/prisma.js';
import {
  BadRequestError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import type { StorageProvider } from '../storage/storage.types.js';
import type { ValidatedUpload } from './file-validator.js';

export interface IngestionTrigger {
  notifyNewJob(): void;
}

function toVersionDTO(v: {
  id: string;
  documentId: string;
  versionNumber: number;
  filename: string;
  mimeType: string;
  fileSize: number;
  status: string;
  pageCount: number | null;
  chunkCount: number;
  ocrStatus: string;
  unsupportedPages: number[];
  errorMessage: string | null;
  isActive: boolean;
  createdAt: Date;
  processedAt: Date | null;
}): DocumentVersionDTO {
  return {
    id: v.id,
    documentId: v.documentId,
    versionNumber: v.versionNumber,
    filename: v.filename,
    mimeType: v.mimeType as SupportedMimeType,
    fileSize: v.fileSize,
    status: v.status as DocumentStatus,
    pageCount: v.pageCount,
    chunkCount: v.chunkCount,
    ocrStatus: v.ocrStatus as OcrStatus,
    unsupportedPages: v.unsupportedPages,
    errorMessage: v.errorMessage,
    isActive: v.isActive,
    createdAt: v.createdAt.toISOString(),
    processedAt: v.processedAt ? v.processedAt.toISOString() : null,
  };
}

function toDocumentDTO(doc: {
  id: string;
  title: string;
  currentVersionId: string | null;
  createdAt: Date;
  updatedAt: Date;
  versions: Array<{
    id: string;
    documentId: string;
    versionNumber: number;
    filename: string;
    mimeType: string;
    fileSize: number;
    status: string;
    pageCount: number | null;
    chunkCount: number;
    ocrStatus: string;
    unsupportedPages: number[];
    errorMessage: string | null;
    isActive: boolean;
    createdAt: Date;
    processedAt: Date | null;
  }>;
  _count?: { versions: number };
}): DocumentDTO {
  const sorted = [...doc.versions].sort((a, b) => b.versionNumber - a.versionNumber);
  const active =
    sorted.find((v) => v.id === doc.currentVersionId || v.isActive) ?? null;
  const latest = sorted[0] ?? null;

  return {
    id: doc.id,
    title: doc.title,
    currentVersionId: doc.currentVersionId,
    activeVersion: active ? toVersionDTO(active) : null,
    latestVersion: latest ? toVersionDTO(latest) : null,
    versionCount: doc._count?.versions ?? sorted.length,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export class DocumentsService {
  constructor(
    private readonly storage: StorageProvider,
    private readonly ingestionTrigger?: IngestionTrigger
  ) {}

  private buildStorageKey(
    userId: string,
    documentId: string,
    versionId: string,
    extension: 'pdf' | 'docx'
  ): string {
    const randomPart = crypto.randomUUID();
    return `users/${userId}/docs/${documentId}/${versionId}-${randomPart}.${extension}`;
  }

  async uploadNewDocument(
    userId: string,
    upload: ValidatedUpload,
    customTitle?: string
  ): Promise<DocumentDetailDTO> {
    const documentId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const storageKey = this.buildStorageKey(
      userId,
      documentId,
      versionId,
      upload.extension
    );
    const title = (customTitle?.trim() || upload.title).slice(0, 255);

    // Store private file before creating DB rows; clean up if DB write fails.
    await this.storage.put(storageKey, upload.buffer, upload.mimeType);

    try {
      const created = await withTenantDb(userId, async (tx) => {
        const doc = await tx.document.create({
          data: {
            id: documentId,
            userId,
            title,
            currentVersionId: null,
            versions: {
              create: {
                id: versionId,
                userId,
                versionNumber: 1,
                filename: upload.sanitizedFilename,
                storageKey,
                mimeType: upload.mimeType,
                fileSize: upload.fileSize,
                checksumSha256: upload.checksumSha256,
                status: 'UPLOADED',
                isActive: false,
              },
            },
          },
          include: {
            versions: { orderBy: { versionNumber: 'desc' } },
          },
        });

        await tx.ingestionJob.create({
          data: {
            userId,
            documentId,
            documentVersionId: versionId,
            status: 'PENDING',
          },
        });

        return doc;
      });

      this.ingestionTrigger?.notifyNewJob();
      logger.info('Document uploaded and queued for ingestion', {
        userId,
        documentId,
        versionId,
        fileSize: upload.fileSize,
      });

      return {
        ...toDocumentDTO(created),
        versions: created.versions.map(toVersionDTO),
      };
    } catch (err) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw err;
    }
  }

  async replaceDocument(
    userId: string,
    documentId: string,
    upload: ValidatedUpload
  ): Promise<DocumentDetailDTO> {
    const existing = await withTenantDb(userId, (tx) =>
      tx.document.findFirst({
        where: { id: documentId, userId },
        include: {
          versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        },
      })
    );

    if (!existing) {
      throw new NotFoundError('Document not found');
    }

    const nextVersionNumber = (existing.versions[0]?.versionNumber ?? 0) + 1;
    const versionId = crypto.randomUUID();
    const storageKey = this.buildStorageKey(
      userId,
      documentId,
      versionId,
      upload.extension
    );

    await this.storage.put(storageKey, upload.buffer, upload.mimeType);

    try {
      const updated = await withTenantDb(userId, async (tx) => {
        await tx.documentVersion.create({
          data: {
            id: versionId,
            documentId,
            userId,
            versionNumber: nextVersionNumber,
            filename: upload.sanitizedFilename,
            storageKey,
            mimeType: upload.mimeType,
            fileSize: upload.fileSize,
            checksumSha256: upload.checksumSha256,
            status: 'UPLOADED',
            isActive: false,
          },
        });

        await tx.ingestionJob.create({
          data: {
            userId,
            documentId,
            documentVersionId: versionId,
            status: 'PENDING',
          },
        });

        return tx.document.findFirstOrThrow({
          where: { id: documentId, userId },
          include: {
            versions: { orderBy: { versionNumber: 'desc' } },
          },
        });
      });

      this.ingestionTrigger?.notifyNewJob();
      logger.info('Document replacement version uploaded and queued', {
        userId,
        documentId,
        versionId,
        versionNumber: nextVersionNumber,
      });

      return {
        ...toDocumentDTO(updated),
        versions: updated.versions.map(toVersionDTO),
      };
    } catch (err) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw err;
    }
  }

  async listDocuments(
    userId: string,
    query: ListDocumentsQuery
  ): Promise<PaginatedResponse<DocumentDTO>> {
    const { page, pageSize, search, status } = query;
    const skip = (page - 1) * pageSize;

    const where = {
      userId,
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' as const } },
              {
                versions: {
                  some: {
                    filename: { contains: search, mode: 'insensitive' as const },
                  },
                },
              },
            ],
          }
        : {}),
      ...(status
        ? {
            versions: {
              some: { status },
            },
          }
        : {}),
    };

    const [total, docs] = await withTenantDb(userId, async (tx) => {
      const count = await tx.document.count({ where });
      const items = await tx.document.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: pageSize,
        include: {
          versions: {
            orderBy: { versionNumber: 'desc' },
          },
          _count: {
            select: { versions: true },
          },
        },
      });
      return [count, items] as const;
    });

    return {
      items: docs.map(toDocumentDTO),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getDocument(userId: string, documentId: string): Promise<DocumentDetailDTO> {
    const doc = await withTenantDb(userId, (tx) =>
      tx.document.findFirst({
        where: { id: documentId, userId },
        include: {
          versions: { orderBy: { versionNumber: 'desc' } },
        },
      })
    );

    if (!doc) {
      throw new NotFoundError('Document not found');
    }

    return {
      ...toDocumentDTO(doc),
      versions: doc.versions.map(toVersionDTO),
    };
  }

  async updateDocumentTitle(
    userId: string,
    documentId: string,
    title: string
  ): Promise<DocumentDetailDTO> {
    const updated = await withTenantDb(userId, async (tx) => {
      const existing = await tx.document.findFirst({
        where: { id: documentId, userId },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundError('Document not found');
      }

      return tx.document.update({
        where: { id: documentId },
        data: { title: title.trim() },
        include: {
          versions: { orderBy: { versionNumber: 'desc' } },
        },
      });
    });

    return {
      ...toDocumentDTO(updated),
      versions: updated.versions.map(toVersionDTO),
    };
  }

  async getDocumentFile(
    userId: string,
    documentId: string,
    versionId?: string
  ): Promise<{
    buffer: Buffer;
    filename: string;
    mimeType: string;
    versionNumber: number;
  }> {
    const doc = await withTenantDb(userId, (tx) =>
      tx.document.findFirst({
        where: { id: documentId, userId },
        include: {
          versions: { orderBy: { versionNumber: 'desc' } },
        },
      })
    );

    if (!doc) {
      throw new NotFoundError('Document not found');
    }

    const version = versionId
      ? doc.versions.find((v) => v.id === versionId)
      : doc.versions.find((v) => v.id === doc.currentVersionId || v.isActive) ??
        doc.versions[0];

    if (!version) {
      throw new NotFoundError('Document version not found');
    }

    const buffer = await this.storage.get(version.storageKey);
    return {
      buffer,
      filename: version.filename,
      mimeType: version.mimeType,
      versionNumber: version.versionNumber,
    };
  }

  async getDocumentPages(
    userId: string,
    documentId: string,
    versionId?: string
  ): Promise<{
    documentId: string;
    versionId: string;
    versionNumber: number;
    pages: Array<{
      pageNumber: number;
      chunks: Array<{
        id: string;
        chunkIndex: number;
        content: string;
        isTable: boolean;
      }>;
    }>;
  }> {
    const doc = await withTenantDb(userId, async (tx) => {
      const found = await tx.document.findFirst({
        where: { id: documentId, userId },
        include: { versions: { orderBy: { versionNumber: 'desc' } } },
      });
      if (!found) {
        throw new NotFoundError('Document not found');
      }

      const targetVersion = versionId
        ? found.versions.find((v) => v.id === versionId)
        : found.versions.find((v) => v.id === found.currentVersionId || v.isActive) ??
          found.versions[0];

      if (!targetVersion) {
        throw new NotFoundError('Document version not found');
      }

      const chunks = await tx.documentChunk.findMany({
        where: {
          userId,
          documentVersionId: targetVersion.id,
        },
        orderBy: [{ pageNumber: 'asc' }, { chunkIndex: 'asc' }],
        select: {
          id: true,
          pageNumber: true,
          chunkIndex: true,
          content: true,
          isTable: true,
        },
      });

      return { found, targetVersion, chunks };
    });

    const grouped = new Map<
      number,
      Array<{ id: string; chunkIndex: number; content: string; isTable: boolean }>
    >();

    for (const chunk of doc.chunks) {
      const list = grouped.get(chunk.pageNumber) ?? [];
      list.push({
        id: chunk.id,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        isTable: chunk.isTable,
      });
      grouped.set(chunk.pageNumber, list);
    }

    const pages = [...grouped.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([pageNumber, chunks]) => ({ pageNumber, chunks }));

    return {
      documentId: doc.found.id,
      versionId: doc.targetVersion.id,
      versionNumber: doc.targetVersion.versionNumber,
      pages,
    };
  }

  /**
   * Permanently deletes a document, all versions, chunks, embeddings,
   * related citations, and private stored original files.
   *
   * Authorization & idempotency:
   * - Rejects cross-tenant deletion attempts with 404 (hiding existence).
   * - If the document no longer exists, returns `{ deleted: false }` idempotently.
   * - Fails loudly (503) if storage deletion fails so DB records are never orphaned.
   */
  async deleteDocument(
    userId: string,
    documentId: string
  ): Promise<{ deleted: boolean }> {
    const existing = await withSystemDb((tx) =>
      tx.document.findUnique({
        where: { id: documentId },
        include: {
          versions: { select: { id: true, storageKey: true } },
        },
      })
    );

    if (!existing) {
      return { deleted: false };
    }

    if (existing.userId !== userId) {
      throw new NotFoundError('Document not found');
    }

    for (const version of existing.versions) {
      try {
        await this.storage.delete(version.storageKey);
      } catch (err) {
        logger.error('Failed to delete stored document file during permanent deletion', {
          userId,
          documentId,
          versionId: version.id,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
        throw new ServiceUnavailableError(
          'Unable to complete permanent file deletion. Please retry.'
        );
      }
    }

    await withTenantDb(userId, async (tx) => {
      await tx.document.deleteMany({
        where: { id: documentId, userId },
      });
    });

    logger.info('Document permanently deleted across storage and database', {
      userId,
      documentId,
      versionsRemoved: existing.versions.length,
    });

    return { deleted: true };
  }

  async deleteAllDocumentsForUser(userId: string): Promise<{ deletedCount: number }> {
    const docs = await withTenantDb(userId, (tx) =>
      tx.document.findMany({
        where: { userId },
        include: { versions: { select: { storageKey: true } } },
      })
    );

    for (const doc of docs) {
      for (const version of doc.versions) {
        try {
          await this.storage.delete(version.storageKey);
        } catch (err) {
          logger.error('Storage cleanup failed during bulk document deletion', {
            userId,
            documentId: doc.id,
            errorMessage: err instanceof Error ? err.message : String(err),
          });
          throw new ServiceUnavailableError(
            'Unable to delete all stored document files. Please retry.'
          );
        }
      }
    }

    const result = await withTenantDb(userId, (tx) =>
      tx.document.deleteMany({ where: { userId } })
    );

    return { deletedCount: result.count };
  }

  async retryFailedVersion(
    userId: string,
    documentId: string,
    versionId: string
  ): Promise<DocumentDetailDTO> {
    const version = await withTenantDb(userId, async (tx) => {
      const found = await tx.documentVersion.findFirst({
        where: { id: versionId, documentId, userId },
      });
      if (!found) {
        throw new NotFoundError('Document version not found');
      }
      if (found.status !== 'FAILED') {
        throw new BadRequestError('Only failed versions can be retried');
      }

      await tx.documentVersion.update({
        where: { id: versionId },
        data: { status: 'UPLOADED', errorMessage: null },
      });

      await tx.ingestionJob.upsert({
        where: { documentVersionId: versionId },
        create: {
          userId,
          documentId,
          documentVersionId: versionId,
          status: 'PENDING',
          attempts: 0,
          runAfter: new Date(),
          lastError: null,
        },
        update: {
          status: 'PENDING',
          attempts: 0,
          runAfter: new Date(),
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          completedAt: null,
        },
      });

      return found;
    });

    this.ingestionTrigger?.notifyNewJob();
    logger.info('Retrying failed document version', {
      userId,
      documentId,
      versionId: version.id,
    });

    return this.getDocument(userId, documentId);
  }

  async getDashboardStats(userId: string) {
    const prisma = getPrisma();
    void prisma;
    return withTenantDb(userId, async (tx) => {
      const [docs, totalChunks, totalConversations, totalMessages] =
        await Promise.all([
          tx.document.findMany({
            where: { userId },
            include: {
              versions: {
                orderBy: { versionNumber: 'desc' },
                take: 1,
                select: { status: true },
              },
            },
          }),
          tx.documentChunk.count({
            where: {
              userId,
              documentVersion: { isActive: true },
            },
          }),
          tx.conversation.count({ where: { userId } }),
          tx.message.count({ where: { userId } }),
        ]);

      let readyDocuments = 0;
      let processingDocuments = 0;
      let failedDocuments = 0;

      for (const doc of docs) {
        const latestStatus = doc.versions[0]?.status;
        if (doc.currentVersionId || latestStatus === 'READY') {
          readyDocuments += 1;
        } else if (latestStatus === 'FAILED') {
          failedDocuments += 1;
        } else {
          processingDocuments += 1;
        }
      }

      return {
        totalDocuments: docs.length,
        readyDocuments,
        processingDocuments,
        failedDocuments,
        totalChunks,
        totalConversations,
        totalMessages,
      };
    });
  }
}
