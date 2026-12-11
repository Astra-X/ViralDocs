import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { startEmbeddedPostgres, type EmbeddedPgHandle } from '../db/embedded-pg.js';
import { disconnectPrisma, resetPrismaClient, withSystemDb } from '../db/prisma.js';
import { DeterministicMockEmbeddingProvider } from '../modules/ai/embedding.service.js';
import { GroundedMockLLMProvider } from '../modules/ai/llm.service.js';
import { validateUploadedFile, sanitizeFilename } from '../modules/documents/file-validator.js';
import { chunkExtractedDocument } from '../modules/ingestion/chunker.js';
import { PermanentExtractionError } from '../modules/ingestion/extraction.types.js';
import { extractPdfDocument } from '../modules/ingestion/pdf-extractor.js';
import { LocalDiskStorageProvider } from '../modules/storage/local-storage.provider.js';
import type { StorageProvider } from '../modules/storage/storage.types.js';
import { createMultiPageTestPdf } from './synthetic-files.js';
import { registerTestUser } from './test-harness.js';

describe('Unit & Edge-Case Security Tests', () => {
  describe('File validation & path traversal hardening', () => {
    it('blocks path traversal keys in LocalDiskStorageProvider', async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vd-storage-unit-'));
      try {
        const storage = new LocalDiskStorageProvider(dir);
        await expect(
          storage.put('../escape.txt', Buffer.from('x'), 'text/plain')
        ).rejects.toThrow(/Invalid storage key/i);
        await expect(storage.get('users/../../secret')).rejects.toThrow(
          /Invalid storage key/i
        );
        // Idempotent delete on nonexistent valid key
        await expect(
          storage.delete('users/nonexistent/file.pdf')
        ).resolves.toBeUndefined();
      } finally {
        await fs.rm(dir, { recursive: true, force: true });
      }
    });

    it('sanitizes unsafe filenames and rejects spoofed MIME/magic signatures', () => {
      expect(sanitizeFilename('../../etc/passwd?.pdf')).toBe('passwd_.pdf');

      const fakeDocxZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, ...Buffer.from('not-a-docx')]);
      expect(() =>
        validateUploadedFile({
          fieldname: 'file',
          originalname: 'archive.docx',
          encoding: '7bit',
          mimetype:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: fakeDocxZip.length,
          buffer: fakeDocxZip,
        } as Express.Multer.File)
      ).toThrow(/signature/i);

      const exeFile = Buffer.from('MZfake-executable');
      expect(() =>
        validateUploadedFile({
          fieldname: 'file',
          originalname: 'payload.exe',
          encoding: '7bit',
          mimetype: 'application/octet-stream',
          size: exeFile.length,
          buffer: exeFile,
        } as Express.Multer.File)
      ).toThrow(/PDF.*Word/i);
    });
  });

  describe('PDF extraction & chunker invariants', () => {
    it('throws PermanentExtractionError on corrupted PDF bytes', async () => {
      const corrupted = Buffer.from('%PDF-1.7\ncorrupted-garbage-bytes-here');
      await expect(extractPdfDocument(corrupted)).rejects.toBeInstanceOf(
        PermanentExtractionError
      );
    });

    it('reports unsupported scanned/blank pages explicitly while indexing valid pages', async () => {
      const pdfDoc = await PDFDocument.create();
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const p1 = pdfDoc.addPage([612, 792]);
      p1.drawText(
        'Page 1 contains searchable contractual indemnity obligations.',
        { x: 50, y: 720, size: 12, font, color: rgb(0, 0, 0) }
      );
      // Page 2 intentionally blank (simulating scanned image-only page)
      pdfDoc.addPage([612, 792]);
      const bytes = Buffer.from(await pdfDoc.save());

      const extracted = await extractPdfDocument(bytes);
      expect(extracted.pageCount).toBe(2);
      expect(extracted.ocrStatus).toBe('UNSUPPORTED_SCANNED_PAGES');
      expect(extracted.unsupportedPages).toEqual([2]);
      expect(extracted.pages[0].isScannedOrEmpty).toBe(false);
      expect(extracted.pages[1].isScannedOrEmpty).toBe(true);
    });

    it('never merges unrelated pages and repeats headers across split table chunks', () => {
      const tableLines = [
        '| SKU | Description | Price |',
        '| --- | --- | --- |',
        ...Array.from({ length: 30 }, (_, i) => `| SKU-${i} | Enterprise Widget Item Number ${i} | $${100 + i} |`),
      ].join('\n');

      const chunks = chunkExtractedDocument(
        {
          extractor: 'pdfjs-dist',
          pageCount: 2,
          ocrStatus: 'NOT_NEEDED',
          unsupportedPages: [],
          strippedRepeatedHeadersFooters: false,
          pages: [
            {
              pageNumber: 1,
              rawTextLength: tableLines.length,
              isScannedOrEmpty: false,
              blocks: [{ text: tableLines, isTable: true }],
            },
            {
              pageNumber: 2,
              rawTextLength: 45,
              isScannedOrEmpty: false,
              blocks: [
                {
                  text: 'Closing compliance statement on page two.',
                  isTable: false,
                },
              ],
            },
          ],
        },
        {
          targetTokens: 120,
          overlapTokens: 20,
          sourceFilename: 'pricing.pdf',
        }
      );

      const page1TableChunks = chunks.filter((c) => c.pageNumber === 1);
      const page2Chunks = chunks.filter((c) => c.pageNumber === 2);
      expect(page1TableChunks.length).toBeGreaterThan(1);
      expect(page2Chunks).toHaveLength(1);
      for (const tc of page1TableChunks) {
        expect(tc.isTable).toBe(true);
        expect(tc.content.startsWith('| SKU | Description | Price |')).toBe(true);
      }
    });
  });

  describe('Storage deletion failure safety & account lifecycle', () => {
    let pg: EmbeddedPgHandle;
    let storageDir: string;
    let failDeletes = false;

    beforeAll(async () => {
      process.env.NODE_ENV = 'test';
      pg = await startEmbeddedPostgres();
      await resetPrismaClient(pg.url);
      storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vd-fail-del-'));
    });

    afterAll(async () => {
      await disconnectPrisma();
      await pg.stop();
      await fs.rm(storageDir, { recursive: true, force: true });
    });

    it('aborts DB deletion and reports 503 if storage cleanup fails, then succeeds on retry', async () => {
      const inner = new LocalDiskStorageProvider(storageDir);
      const flakyStorage: StorageProvider = {
        kind: 'local',
        put: (k, d, c) => inner.put(k, d, c),
        get: (k) => inner.get(k),
        exists: (k) => inner.exists(k),
        delete: async (k) => {
          if (failDeletes) {
            throw new Error('Simulated S3/disk I/O failure');
          }
          return inner.delete(k);
        },
      };

      const created = createApp({
        storage: flakyStorage,
        embeddingProvider: new DeterministicMockEmbeddingProvider(1536),
        llmProvider: new GroundedMockLLMProvider(),
      });

      const user = await registerTestUser(created.app, {
        email: 'carol@example.com',
        name: 'Carol Danvers',
        password: 'Password789',
      });

      const pdf = await createMultiPageTestPdf({
        pages: [{ heading: 'Safety Doc', bodyLines: ['Critical safety content.'] }],
      });
      const up = await user.agent
        .post('/api/documents')
        .set('X-CSRF-Token', user.csrfToken)
        .attach('file', pdf, {
          filename: 'safety.pdf',
          contentType: 'application/pdf',
        });
      expect(up.status).toBe(201);
      const docId = up.body.document.id;
      await created.ingestionWorker.drainPendingJobs();

      // Simulate storage outage during deletion
      failDeletes = true;
      const failDel = await user.agent
        .delete(`/api/documents/${docId}`)
        .set('X-CSRF-Token', user.csrfToken);
      expect(failDel.status).toBe(503);

      // DB record must still exist because storage deletion failed!
      const stillExists = await user.agent.get(`/api/documents/${docId}`);
      expect(stillExists.status).toBe(200);

      // Recover storage and retry deletion -> succeeds cleanly
      failDeletes = false;
      const okDel = await user.agent
        .delete(`/api/documents/${docId}`)
        .set('X-CSRF-Token', user.csrfToken);
      expect(okDel.status).toBe(200);
      expect(okDel.body.deleted).toBe(true);

      // Test password change & account deletion
      const pwChange = await user.agent
        .patch('/api/auth/password')
        .set('X-CSRF-Token', user.csrfToken)
        .send({ currentPassword: 'Password789', newPassword: 'NewPassword999' });
      expect(pwChange.status).toBe(200);

      const oldLogin = await request(created.app)
        .post('/api/auth/login')
        .send({ email: 'carol@example.com', password: 'Password789' });
      expect(oldLogin.status).toBe(401);

      const accDel = await user.agent
        .delete('/api/auth/account')
        .set('X-CSRF-Token', user.csrfToken)
        .send({ password: 'NewPassword999' });
      expect(accDel.status).toBe(200);

      const remainingUsers = await withSystemDb((tx) =>
        tx.user.count({ where: { id: user.userId } })
      );
      expect(remainingUsers).toBe(0);

      await created.ingestionWorker.stop();
    });

    it('re-embeds stale READY chunks on provider/model change and handles greetings cleanly', async () => {
      const storage = new LocalDiskStorageProvider(storageDir);
      const mockEmbedder = new DeterministicMockEmbeddingProvider(1536);
      const created = createApp({
        storage,
        embeddingProvider: mockEmbedder,
        llmProvider: new GroundedMockLLMProvider(),
      });

      const user = await registerTestUser(created.app, {
        email: 'dave@example.com',
        name: 'Dave Bowman',
        password: 'Password123',
      });

      const pdf = await createMultiPageTestPdf({
        pages: [
          {
            heading: 'Annual Financial Summary',
            bodyLines: [
              'Total company revenue in 2025 reached 65.0 crore INR across retail and digital channels.',
            ],
          },
        ],
      });

      const up = await user.agent
        .post('/api/documents')
        .set('X-CSRF-Token', user.csrfToken)
        .attach('file', pdf, {
          filename: 'financials.pdf',
          contentType: 'application/pdf',
        });
      expect(up.status).toBe(201);
      const docId = up.body.document.id;
      await created.ingestionWorker.drainPendingJobs();

      // Simulate legacy/mismatched embedding metadata and a zeroed-out stale vector
      const zeroVector = `[${Array(1536).fill(0).join(',')}]`;
      await withSystemDb(async (tx) => {
        await tx.$executeRaw`
          UPDATE "document_chunks"
          SET "embedding" = ${zeroVector}::vector,
              "extraction_metadata" = '{}'::jsonb
          WHERE "document_id" = ${docId}::uuid
        `;
      });

      // Reconcile should detect the mismatch and re-embed all chunks
      const reconciled = await created.ingestionWorker.reconcileStaleEmbeddings();
      expect(reconciled).toBe(true);

      const conv = await user.agent
        .post('/api/conversations')
        .set('X-CSRF-Token', user.csrfToken)
        .send({ documentIds: [docId] });
      expect(conv.status).toBe(201);
      const convId = conv.body.conversation.id;

      // Pure greeting should not falsely abstain as insufficient evidence
      const greet = await user.agent
        .post(`/api/conversations/${convId}/messages`)
        .set('X-CSRF-Token', user.csrfToken)
        .send({ content: 'hey' });
      expect(greet.status).toBe(201);
      expect(greet.body.assistantMessage.abstained).toBe(false);
      expect(greet.body.assistantMessage.citations).toHaveLength(0);

      // Re-embedded document should now answer the revenue question with citation
      const rev = await user.agent
        .post(`/api/conversations/${convId}/messages`)
        .set('X-CSRF-Token', user.csrfToken)
        .send({ content: 'What was the company revenue in 2025?' });
      expect(rev.status).toBe(201);
      expect(rev.body.assistantMessage.abstained).toBe(false);
      expect(rev.body.assistantMessage.content).toContain('65.0 crore');
      expect(rev.body.assistantMessage.citations.length).toBeGreaterThanOrEqual(1);

      // Greeting + unrelated factual question must still go through RAG and abstain
      const unrelated = await user.agent
        .post(`/api/conversations/${convId}/messages`)
        .set('X-CSRF-Token', user.csrfToken)
        .send({ content: 'hey, what is the orbital velocity of Neptune?' });
      expect(unrelated.status).toBe(201);
      expect(unrelated.body.assistantMessage.abstained).toBe(true);

      // Vercel same-origin CSRF checks allow same-host origin and block cross-site origins
      const prevVercel = process.env.VERCEL;
      process.env.VERCEL = '1';
      try {
        const sameOriginConv = await user.agent
          .post('/api/conversations')
          .set('X-CSRF-Token', user.csrfToken)
          .set('Host', 'viraldocs.vercel.app')
          .set('X-Forwarded-Proto', 'https')
          .set('Origin', 'https://viraldocs.vercel.app')
          .send({ documentIds: [docId] });
        expect(sameOriginConv.status).toBe(201);

        const crossOriginConv = await user.agent
          .post('/api/conversations')
          .set('X-CSRF-Token', user.csrfToken)
          .set('Host', 'viraldocs.vercel.app')
          .set('X-Forwarded-Proto', 'https')
          .set('Origin', 'https://evil.example')
          .send({ documentIds: [docId] });
        expect(crossOriginConv.status).toBe(403);
      } finally {
        if (prevVercel === undefined) {
          delete process.env.VERCEL;
        } else {
          process.env.VERCEL = prevVercel;
        }
      }

      await created.ingestionWorker.stop();
    });
  });
});
