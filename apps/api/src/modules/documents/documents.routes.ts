import { Router } from 'express';
import multer from 'multer';
import {
  documentIdParamsSchema,
  documentVersionParamsSchema,
  listDocumentsQuerySchema,
  updateDocumentSchema,
} from '@viraldocs/shared';
import { env } from '../../config/env.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { apiRateLimiter, requireAuth, requireCsrf } from '../../middleware/auth.js';
import { validateUploadedFile } from './file-validator.js';
import type { DocumentsService } from './documents.service.js';

export function createDocumentsRouter(documentsService: DocumentsService): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: env.MAX_UPLOAD_SIZE_BYTES,
      files: 1,
    },
  });

  router.use(requireAuth, apiRateLimiter);

  router.get(
    '/stats',
    asyncHandler(async (req, res) => {
      const stats = await documentsService.getDashboardStats(req.user!.id);
      res.json({ stats });
    })
  );

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const query = listDocumentsQuerySchema.parse(req.query);
      const result = await documentsService.listDocuments(req.user!.id, query);
      res.json(result);
    })
  );

  router.post(
    '/',
    requireCsrf,
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const validated = validateUploadedFile(req.file);
      const customTitle =
        typeof req.body?.title === 'string' ? req.body.title : undefined;
      const document = await documentsService.uploadNewDocument(
        req.user!.id,
        validated,
        customTitle
      );
      res.status(201).json({ document });
    })
  );

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const { id } = documentIdParamsSchema.parse(req.params);
      const document = await documentsService.getDocument(req.user!.id, id);
      res.json({ document });
    })
  );

  router.patch(
    '/:id',
    requireCsrf,
    asyncHandler(async (req, res) => {
      const { id } = documentIdParamsSchema.parse(req.params);
      const { title } = updateDocumentSchema.parse(req.body);
      const document = await documentsService.updateDocumentTitle(
        req.user!.id,
        id,
        title
      );
      res.json({ document });
    })
  );

  router.post(
    '/:id/replace',
    requireCsrf,
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const { id } = documentIdParamsSchema.parse(req.params);
      const validated = validateUploadedFile(req.file);
      const document = await documentsService.replaceDocument(
        req.user!.id,
        id,
        validated
      );
      res.status(201).json({ document });
    })
  );

  router.post(
    '/:id/versions/:versionId/retry',
    requireCsrf,
    asyncHandler(async (req, res) => {
      const { id, versionId } = documentVersionParamsSchema.parse(req.params);
      const document = await documentsService.retryFailedVersion(
        req.user!.id,
        id,
        versionId
      );
      res.json({ document });
    })
  );

  router.get(
    '/:id/file',
    asyncHandler(async (req, res) => {
      const { id } = documentIdParamsSchema.parse(req.params);
      const versionId =
        typeof req.query.versionId === 'string' ? req.query.versionId : undefined;
      const file = await documentsService.getDocumentFile(
        req.user!.id,
        id,
        versionId
      );

      const disposition =
        req.query.download === 'true' ? 'attachment' : 'inline';
      const encodedName = encodeURIComponent(file.filename);
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `${disposition}; filename="${file.filename.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(file.buffer);
    })
  );

  router.get(
    '/:id/pages',
    asyncHandler(async (req, res) => {
      const { id } = documentIdParamsSchema.parse(req.params);
      const versionId =
        typeof req.query.versionId === 'string' ? req.query.versionId : undefined;
      const data = await documentsService.getDocumentPages(
        req.user!.id,
        id,
        versionId
      );
      res.json(data);
    })
  );

  router.delete(
    '/all',
    requireCsrf,
    asyncHandler(async (req, res) => {
      const result = await documentsService.deleteAllDocumentsForUser(
        req.user!.id
      );
      res.json({ ok: true, ...result });
    })
  );

  router.delete(
    '/:id',
    requireCsrf,
    asyncHandler(async (req, res) => {
      const { id } = documentIdParamsSchema.parse(req.params);
      const result = await documentsService.deleteDocument(req.user!.id, id);
      res.json({ ok: true, ...result });
    })
  );

  return router;
}
