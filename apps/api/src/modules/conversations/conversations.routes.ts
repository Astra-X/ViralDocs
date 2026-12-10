import { Router } from 'express';
import {
  conversationIdParamsSchema,
  createConversationSchema,
  listConversationsQuerySchema,
  sendMessageSchema,
  updateConversationSchema,
} from '@viraldocs/shared';
import { asyncHandler } from '../../lib/async-handler.js';
import { apiRateLimiter, requireAuth, requireCsrf } from '../../middleware/auth.js';
import type { ConversationsService } from './conversations.service.js';

export function createConversationsRouter(
  conversationsService: ConversationsService
): Router {
  const router = Router();

  router.use(requireAuth, apiRateLimiter);

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const query = listConversationsQuerySchema.parse(req.query);
      const result = await conversationsService.listConversations(
        req.user!.id,
        query.page,
        query.pageSize
      );
      res.json(result);
    })
  );

  router.post(
    '/',
    requireCsrf,
    asyncHandler(async (req, res) => {
      const input = createConversationSchema.parse(req.body ?? {});
      const conversation = await conversationsService.createConversation(
        req.user!.id,
        input
      );
      res.status(201).json({ conversation });
    })
  );

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const { id } = conversationIdParamsSchema.parse(req.params);
      const conversation = await conversationsService.getConversation(
        req.user!.id,
        id
      );
      res.json({ conversation });
    })
  );

  router.patch(
    '/:id',
    requireCsrf,
    asyncHandler(async (req, res) => {
      const { id } = conversationIdParamsSchema.parse(req.params);
      const input = updateConversationSchema.parse(req.body);
      const conversation = await conversationsService.updateConversation(
        req.user!.id,
        id,
        input
      );
      res.json({ conversation });
    })
  );

  router.delete(
    '/:id',
    requireCsrf,
    asyncHandler(async (req, res) => {
      const { id } = conversationIdParamsSchema.parse(req.params);
      const result = await conversationsService.deleteConversation(
        req.user!.id,
        id
      );
      res.json({ ok: true, ...result });
    })
  );

  router.post(
    '/:id/messages',
    requireCsrf,
    asyncHandler(async (req, res) => {
      const { id } = conversationIdParamsSchema.parse(req.params);
      const input = sendMessageSchema.parse(req.body);
      const result = await conversationsService.sendMessage(
        req.user!.id,
        id,
        input
      );
      res.status(201).json(result);
    })
  );

  /**
   * Server-Sent Events (SSE) endpoint that streams progress phases and progressive
   * answer chunks after citation validation completes.
   */
  router.post(
    '/:id/messages/stream',
    requireCsrf,
    asyncHandler(async (req, res) => {
      const { id } = conversationIdParamsSchema.parse(req.params);
      const input = sendMessageSchema.parse(req.body);

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const sendEvent = (event: string, data: unknown) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      try {
        const result = await conversationsService.sendMessage(
          req.user!.id,
          id,
          input,
          (stage) => sendEvent('status', { stage })
        );

        sendEvent('user_message', {
          message: result.userMessage,
          conversationTitle: result.conversationTitle,
        });

        // Stream validated answer text in smooth token slices
        const words = result.assistantMessage.content.split(/(\s+)/);
        const step = 4;
        for (let i = 0; i < words.length; i += step) {
          const delta = words.slice(i, i + step).join('');
          sendEvent('delta', { delta });
          await new Promise((r) => setTimeout(r, 8));
        }

        sendEvent('done', {
          assistantMessage: result.assistantMessage,
          conversationTitle: result.conversationTitle,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to process question';
        sendEvent('error', { message });
      } finally {
        res.end();
      }
    })
  );

  return router;
}
