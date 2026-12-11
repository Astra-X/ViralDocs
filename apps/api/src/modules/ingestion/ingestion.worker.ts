import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { env } from '../../config/env.js';
import { withSystemDb } from '../../db/prisma.js';
import { logger } from '../../lib/logger.js';
import {
  embedTextsWithConcurrency,
  formatPgVectorLiteral,
} from '../ai/embedding.service.js';
import {
  EmbeddingProviderError,
  type EmbeddingProvider,
} from '../ai/embedding.types.js';
import type { IngestionTrigger } from '../documents/documents.service.js';
import type { StorageProvider } from '../storage/storage.types.js';
import { chunkExtractedDocument } from './chunker.js';
import { extractDocxDocument } from './docx-extractor.js';
import { PermanentExtractionError } from './extraction.types.js';
import { extractPdfDocument } from './pdf-extractor.js';

export class IngestionWorker implements IngestionTrigger {
  private readonly workerId = `worker-${crypto.randomUUID().slice(0, 8)}`;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = true;
  private stopRequested = false;
  private wakeRequested = false;
  private reconciledEmbeddings = false;

  constructor(
    private readonly storage: StorageProvider,
    private readonly embeddingProvider: EmbeddingProvider
  ) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.stopRequested = false;
    this.scheduleNext(100);
    logger.info('Background ingestion worker started', {
      workerId: this.workerId,
      pollIntervalMs: env.INGESTION_POLL_INTERVAL_MS,
    });
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.stopRequested = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    // Wait briefly if a job is mid-flight
    const deadline = Date.now() + 10_000;
    while (this.running && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
    }
    logger.info('Background ingestion worker stopped', {
      workerId: this.workerId,
    });
  }

  notifyNewJob(): void {
    this.wakeRequested = true;
    if (!this.stopped && !this.running) {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      this.scheduleNext(10);
      return;
    }

    // In serverless environments (Vercel Functions), there is no background
    // polling loop; extend the invocation lifetime to drain queued jobs.
    if (this.stopped && process.env.VERCEL === '1') {
      waitUntil(
        this.drainPendingJobs().catch((err) => {
          logger.error('Serverless ingestion drain error', {
            workerId: this.workerId,
            errorMessage: err instanceof Error ? err.message : String(err),
          });
        })
      );
    }
  }

  private scheduleNext(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      void this.tick();
    }, delayMs);
    this.timer.unref?.();
  }

  private async tick(): Promise<void> {
    if (this.stopped || this.running) return;
    this.running = true;
    try {
      if (!this.reconciledEmbeddings) {
        const reconciledAll = await this.reconcileStaleEmbeddings();
        if (reconciledAll) {
          this.reconciledEmbeddings = true;
        }
      }
      let processedAny = false;
      do {
        this.wakeRequested = false;
        processedAny = await this.processNextJob();
      } while (!this.stopped && (processedAny || this.wakeRequested));
    } catch (err) {
      logger.error('Ingestion worker tick error', {
        workerId: this.workerId,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.running = false;
      if (!this.stopped) {
        this.scheduleNext(
          this.wakeRequested ? 25 : env.INGESTION_POLL_INTERVAL_MS
        );
      }
    }
  }

  /**
   * Drains all immediately due jobs sequentially. Useful in integration tests
   * for deterministic waiting without arbitrary sleeps.
   */
  async drainPendingJobs(): Promise<number> {
    let count = 0;
    while (await this.processNextJob()) {
      count += 1;
    }
    return count;
  }

  async processNextJob(): Promise<boolean> {
    const claimed = await this.claimNextJob();
    if (!claimed) return false;

    const { jobId, documentId, documentVersionId, userId, attempts, maxAttempts } =
      claimed;

    try {
      const version = await withSystemDb(async (tx) => {
        const v = await tx.documentVersion.findUnique({
          where: { id: documentVersionId },
        });
        if (!v) {
          throw new PermanentExtractionError('Document version record missing');
        }
        await tx.documentVersion.update({
          where: { id: documentVersionId },
          data: { status: 'PROCESSING', errorMessage: null },
        });
        return v;
      });

      const fileBuffer = await this.storage.get(version.storageKey);

      const extraction =
        version.mimeType === 'application/pdf'
          ? await extractPdfDocument(fileBuffer)
          : await extractDocxDocument(fileBuffer);

      const chunks = chunkExtractedDocument(extraction, {
        targetTokens: env.CHUNK_TARGET_TOKENS,
        overlapTokens: env.CHUNK_OVERLAP_TOKENS,
        sourceFilename: version.filename,
      });

      if (chunks.length === 0) {
        throw new PermanentExtractionError(
          'No indexable chunks were produced from the extracted document.'
        );
      }

      const embeddings = await embedTextsWithConcurrency(
        this.embeddingProvider,
        chunks.map((c) => c.content)
      );

      // Atomic promotion: write chunks, switch active version, complete job
      await withSystemDb(async (tx) => {
        await tx.documentChunk.deleteMany({
          where: { documentVersionId },
        });

        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          const vectorLiteral = formatPgVectorLiteral(embeddings[i]);
          const chunkId = crypto.randomUUID();
          const metadataJson = JSON.stringify({
            ...chunk.extractionMetadata,
            embeddingProvider: this.embeddingProvider.providerName,
            embeddingModel: this.embeddingProvider.model,
            embeddingDimensions: this.embeddingProvider.dimensions,
          });

          await tx.$executeRaw`
            INSERT INTO "document_chunks" (
              "id",
              "user_id",
              "document_id",
              "document_version_id",
              "page_number",
              "chunk_index",
              "source_filename",
              "content",
              "token_count",
              "is_table",
              "extraction_metadata",
              "embedding"
            ) VALUES (
              ${chunkId}::uuid,
              ${userId}::uuid,
              ${documentId}::uuid,
              ${documentVersionId}::uuid,
              ${chunk.pageNumber},
              ${chunk.chunkIndex},
              ${chunk.sourceFilename},
              ${chunk.content},
              ${chunk.tokenCount},
              ${chunk.isTable},
              ${metadataJson}::jsonb,
              ${vectorLiteral}::vector
            )
          `;
        }

        // Deactivate previous versions only AFTER new chunks & vectors succeed
        await tx.documentVersion.updateMany({
          where: {
            documentId,
            id: { not: documentVersionId },
            isActive: true,
          },
          data: { isActive: false },
        });

        await tx.documentVersion.update({
          where: { id: documentVersionId },
          data: {
            status: 'READY',
            isActive: true,
            pageCount: extraction.pageCount,
            chunkCount: chunks.length,
            ocrStatus: extraction.ocrStatus,
            unsupportedPages: extraction.unsupportedPages,
            errorMessage: null,
            processedAt: new Date(),
          },
        });

        await tx.document.update({
          where: { id: documentId },
          data: {
            currentVersionId: documentVersionId,
            updatedAt: new Date(),
          },
        });

        await tx.ingestionJob.update({
          where: { id: jobId },
          data: {
            status: 'COMPLETED',
            lockedAt: null,
            lockedBy: null,
            lastError: null,
            completedAt: new Date(),
          },
        });
      });

      await this.enforceRetentionPolicy(documentId, documentVersionId);

      logger.info('Document ingestion completed', {
        userId,
        documentId,
        documentVersionId,
        pageCount: extraction.pageCount,
        chunkCount: chunks.length,
        ocrStatus: extraction.ocrStatus,
      });

      return true;
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message.slice(0, 500) : 'Ingestion failed';

      const isNonRetryable =
        err instanceof PermanentExtractionError ||
        (err instanceof EmbeddingProviderError && !err.retryable) ||
        attempts >= maxAttempts;

      await withSystemDb(async (tx) => {
        if (isNonRetryable) {
          // Failed replacement leaves existing currentVersionId & active version untouched!
          await tx.documentVersion.updateMany({
            where: { id: documentVersionId },
            data: {
              status: 'FAILED',
              isActive: false,
              errorMessage,
              processedAt: new Date(),
            },
          });

          await tx.ingestionJob.update({
            where: { id: jobId },
            data: {
              status: 'FAILED',
              lockedAt: null,
              lockedBy: null,
              lastError: errorMessage,
              completedAt: new Date(),
            },
          });
        } else {
          const backoffMs = Math.min(60_000, 3000 * 2 ** attempts);
          await tx.ingestionJob.update({
            where: { id: jobId },
            data: {
              status: 'PENDING',
              runAfter: new Date(Date.now() + backoffMs),
              lockedAt: null,
              lockedBy: null,
              lastError: errorMessage,
            },
          });
        }
      });

      logger.error('Document ingestion attempt failed', {
        userId,
        documentId,
        documentVersionId,
        attempts,
        maxAttempts,
        permanent: isNonRetryable,
        errorMessage,
      });

      return true;
    }
  }

  private async claimNextJob(): Promise<{
    jobId: string;
    userId: string;
    documentId: string;
    documentVersionId: string;
    attempts: number;
    maxAttempts: number;
  } | null> {
    return withSystemDb(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{
          id: string;
          user_id: string;
          document_id: string;
          document_version_id: string;
          attempts: number;
          max_attempts: number;
        }>
      >`
        SELECT "id", "user_id", "document_id", "document_version_id", "attempts", "max_attempts"
        FROM "ingestion_jobs"
        WHERE (
          ("status" = 'PENDING' AND "run_after" <= NOW())
          OR ("status" = 'RUNNING' AND "locked_at" < NOW() - INTERVAL '5 minutes')
        )
        ORDER BY "created_at" ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `;

      const job = rows[0];
      if (!job) return null;

      const nextAttempts = job.attempts + 1;
      await tx.ingestionJob.update({
        where: { id: job.id },
        data: {
          status: 'RUNNING',
          attempts: nextAttempts,
          lockedAt: new Date(),
          lockedBy: this.workerId,
        },
      });

      return {
        jobId: job.id,
        userId: job.user_id,
        documentId: job.document_id,
        documentVersionId: job.document_version_id,
        attempts: nextAttempts,
        maxAttempts: job.max_attempts,
      };
    });
  }

  /**
   * Re-embeds active READY document versions whose stored chunks were indexed
   * with a different embedding provider, model, or dimensionality (or before
   * embedding metadata tracking existed).
   */
  async reconcileStaleEmbeddings(): Promise<boolean> {
    const providerName = this.embeddingProvider.providerName;
    const model = this.embeddingProvider.model;
    const dimensions = String(this.embeddingProvider.dimensions);

    try {
      const staleVersions = await withSystemDb((tx) =>
        tx.$queryRaw<
          Array<{
            version_id: string;
            document_id: string;
            user_id: string;
          }>
        >`
          SELECT DISTINCT
            v."id"::text AS version_id,
            v."document_id"::text AS document_id,
            v."user_id"::text AS user_id
          FROM "document_versions" v
          INNER JOIN "documents" d ON d."current_version_id" = v."id"
          INNER JOIN "document_chunks" c ON c."document_version_id" = v."id"
          WHERE v."is_active" = true
            AND v."status" = 'READY'
            AND (
              COALESCE(c."extraction_metadata"->>'embeddingProvider', '') <> ${providerName}
              OR COALESCE(c."extraction_metadata"->>'embeddingModel', '') <> ${model}
              OR COALESCE(c."extraction_metadata"->>'embeddingDimensions', '') <> ${dimensions}
            )
        `
      );

      if (staleVersions.length === 0) {
        return true;
      }

      logger.info('Detected active document versions with stale embeddings; re-indexing', {
        count: staleVersions.length,
        embeddingProvider: providerName,
        embeddingModel: model,
        embeddingDimensions: this.embeddingProvider.dimensions,
      });

      let allSucceeded = true;

      for (const ver of staleVersions) {
        if (this.stopRequested) return false;
        try {
          const chunks = await withSystemDb((tx) =>
            tx.$queryRaw<
              Array<{
                id: string;
                content: string;
                extraction_metadata: Record<string, unknown>;
              }>
            >`
              SELECT "id"::text AS id, "content", "extraction_metadata"
              FROM "document_chunks"
              WHERE "document_version_id" = ${ver.version_id}::uuid
              ORDER BY "chunk_index" ASC
            `
          );

          if (chunks.length === 0) continue;

          const embeddings = await embedTextsWithConcurrency(
            this.embeddingProvider,
            chunks.map((c) => c.content)
          );

          await withSystemDb(async (tx) => {
            for (let i = 0; i < chunks.length; i++) {
              const vectorLiteral = formatPgVectorLiteral(embeddings[i]);
              const nextMeta = JSON.stringify({
                ...(chunks[i].extraction_metadata ?? {}),
                embeddingProvider: providerName,
                embeddingModel: model,
                embeddingDimensions: this.embeddingProvider.dimensions,
              });
              await tx.$executeRaw`
                UPDATE "document_chunks"
                SET "embedding" = ${vectorLiteral}::vector,
                    "extraction_metadata" = ${nextMeta}::jsonb
                WHERE "id" = ${chunks[i].id}::uuid
              `;
            }
          });

          logger.info('Re-embedded document version chunks for current model', {
            userId: ver.user_id,
            documentId: ver.document_id,
            documentVersionId: ver.version_id,
            chunkCount: chunks.length,
            embeddingModel: model,
          });
        } catch (err) {
          allSucceeded = false;
          logger.error('Failed to re-embed stale document version', {
            userId: ver.user_id,
            documentId: ver.document_id,
            documentVersionId: ver.version_id,
            errorMessage: err instanceof Error ? err.message : String(err),
          });
        }
      }

      return allSucceeded;
    } catch (err) {
      logger.warn('Failed to scan for stale document embeddings', {
        errorMessage: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  /**
   * Retains the active version plus the most recent `INGESTION_RETENTION_VERSIONS`
   * inactive versions; prunes older inactive versions and their stored files.
   */
  private async enforceRetentionPolicy(
    documentId: string,
    activeVersionId: string
  ): Promise<void> {
    const retention = env.INGESTION_RETENTION_VERSIONS;
    const versionsToDelete = await withSystemDb(async (tx) => {
      const all = await tx.documentVersion.findMany({
        where: { documentId },
        orderBy: { versionNumber: 'desc' },
        select: { id: true, storageKey: true, isActive: true },
      });

      const inactive = all.filter((v) => !v.isActive && v.id !== activeVersionId);
      if (inactive.length <= retention) {
        return [];
      }
      return inactive.slice(retention);
    });

    for (const oldVersion of versionsToDelete) {
      try {
        await this.storage.delete(oldVersion.storageKey);
        await withSystemDb((tx) =>
          tx.documentVersion.deleteMany({
            where: { id: oldVersion.id, isActive: false },
          })
        );
      } catch (err) {
        logger.warn('Failed to prune expired document version under retention policy', {
          documentId,
          versionId: oldVersion.id,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}
