import { z } from 'zod';
import { paginationQuerySchema } from './document.js';

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  documentIds: z.array(z.string().uuid()).max(50).optional().default([]),
});

export const updateConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  documentIds: z.array(z.string().uuid()).max(50).optional(),
});

export const sendMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Question cannot be empty')
    .max(4000, 'Question must be under 4000 characters'),
  documentIds: z.array(z.string().uuid()).max(50).optional(),
});

export const conversationIdParamsSchema = z.object({
  id: z.string().uuid('Invalid conversation ID'),
});

export const listConversationsQuerySchema = paginationQuerySchema;

export const llmCitationClaimSchema = z.object({
  chunkId: z.string().min(1),
  documentId: z.string().min(1),
  documentVersionId: z.string().min(1),
  pageNumber: z.number().int().min(1),
  excerpt: z.string().min(1).max(1000),
});

export const structuredLLMResponseSchema = z.object({
  answer: z.string().min(1),
  abstained: z.boolean(),
  citations: z.array(llmCitationClaimSchema).default([]),
});

export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export type UpdateConversationInput = z.infer<typeof updateConversationSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type StructuredLLMResponse = z.infer<typeof structuredLLMResponseSchema>;
