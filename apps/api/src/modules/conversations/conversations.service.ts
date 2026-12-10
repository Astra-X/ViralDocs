import type {
  CitationDTO,
  ConversationDetailDTO,
  ConversationDTO,
  CreateConversationInput,
  MessageDTO,
  MessageRole,
  PaginatedResponse,
  SendMessageInput,
  UpdateConversationInput,
} from '@viraldocs/shared';
import { withSystemDb, withTenantDb } from '../../db/prisma.js';
import { ForbiddenError, NotFoundError } from '../../lib/errors.js';
import type { ChatHistoryTurn } from '../ai/llm.types.js';
import type { RagService } from '../rag/rag.service.js';

function deriveTitleFromQuestion(question: string): string {
  const cleaned = question.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 60) return cleaned;
  return `${cleaned.slice(0, 57)}...`;
}

function toCitationDTO(c: {
  id: string;
  citationIndex: number;
  documentId: string;
  documentVersionId: string;
  chunkId: string;
  pageNumber: number;
  excerpt: string;
  similarityScore: number;
  document: { title: string };
  documentVersion: { versionNumber: number };
  chunk: { chunkIndex: number };
}): CitationDTO {
  return {
    id: c.id,
    citationIndex: c.citationIndex,
    documentId: c.documentId,
    documentTitle: c.document.title,
    documentVersionId: c.documentVersionId,
    versionNumber: c.documentVersion.versionNumber,
    pageNumber: c.pageNumber,
    chunkId: c.chunkId,
    chunkIndex: c.chunk.chunkIndex,
    excerpt: c.excerpt,
    similarityScore: c.similarityScore,
  };
}

function toMessageDTO(m: {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  abstained: boolean;
  createdAt: Date;
  citations: Array<{
    id: string;
    citationIndex: number;
    documentId: string;
    documentVersionId: string;
    chunkId: string;
    pageNumber: number;
    excerpt: string;
    similarityScore: number;
    document: { title: string };
    documentVersion: { versionNumber: number };
    chunk: { chunkIndex: number };
  }>;
}): MessageDTO {
  return {
    id: m.id,
    conversationId: m.conversationId,
    role: m.role as MessageRole,
    content: m.content,
    abstained: m.abstained,
    citations: [...m.citations]
      .sort((a, b) => a.citationIndex - b.citationIndex)
      .map(toCitationDTO),
    createdAt: m.createdAt.toISOString(),
  };
}

export class ConversationsService {
  constructor(private readonly ragService: RagService) {}

  private async verifyOwnedDocumentIds(
    userId: string,
    documentIds: string[]
  ): Promise<string[]> {
    if (documentIds.length === 0) return [];
    const uniqueIds = [...new Set(documentIds)];
    const owned = await withTenantDb(userId, (tx) =>
      tx.document.findMany({
        where: { userId, id: { in: uniqueIds } },
        select: { id: true },
      })
    );

    if (owned.length !== uniqueIds.length) {
      throw new ForbiddenError(
        'One or more selected documents do not exist or belong to another account'
      );
    }
    return uniqueIds;
  }

  async createConversation(
    userId: string,
    input: CreateConversationInput
  ): Promise<ConversationDTO> {
    const documentIds = await this.verifyOwnedDocumentIds(
      userId,
      input.documentIds ?? []
    );

    const created = await withTenantDb(userId, (tx) =>
      tx.conversation.create({
        data: {
          userId,
          title: input.title?.trim() || 'New conversation',
          documentIds,
        },
        include: {
          _count: { select: { messages: true } },
        },
      })
    );

    return {
      id: created.id,
      title: created.title,
      documentIds: created.documentIds,
      messageCount: created._count.messages,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async listConversations(
    userId: string,
    page: number,
    pageSize: number
  ): Promise<PaginatedResponse<ConversationDTO>> {
    const skip = (page - 1) * pageSize;

    const [total, items] = await withTenantDb(userId, async (tx) => {
      const count = await tx.conversation.count({ where: { userId } });
      const rows = await tx.conversation.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: pageSize,
        include: {
          _count: { select: { messages: true } },
        },
      });
      return [count, rows] as const;
    });

    return {
      items: items.map((c) => ({
        id: c.id,
        title: c.title,
        documentIds: c.documentIds,
        messageCount: c._count.messages,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getConversation(
    userId: string,
    conversationId: string
  ): Promise<ConversationDetailDTO> {
    const conv = await withTenantDb(userId, (tx) =>
      tx.conversation.findFirst({
        where: { id: conversationId, userId },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
            include: {
              citations: {
                orderBy: { citationIndex: 'asc' },
                include: {
                  document: { select: { title: true } },
                  documentVersion: { select: { versionNumber: true } },
                  chunk: { select: { chunkIndex: true } },
                },
              },
            },
          },
        },
      })
    );

    if (!conv) {
      throw new NotFoundError('Conversation not found');
    }

    return {
      id: conv.id,
      title: conv.title,
      documentIds: conv.documentIds,
      messageCount: conv.messages.length,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
      messages: conv.messages.map(toMessageDTO),
    };
  }

  async updateConversation(
    userId: string,
    conversationId: string,
    input: UpdateConversationInput
  ): Promise<ConversationDTO> {
    const documentIds =
      input.documentIds !== undefined
        ? await this.verifyOwnedDocumentIds(userId, input.documentIds)
        : undefined;

    const updated = await withTenantDb(userId, async (tx) => {
      const existing = await tx.conversation.findFirst({
        where: { id: conversationId, userId },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundError('Conversation not found');
      }

      return tx.conversation.update({
        where: { id: conversationId },
        data: {
          ...(input.title !== undefined ? { title: input.title.trim() } : {}),
          ...(documentIds !== undefined ? { documentIds } : {}),
        },
        include: {
          _count: { select: { messages: true } },
        },
      });
    });

    return {
      id: updated.id,
      title: updated.title,
      documentIds: updated.documentIds,
      messageCount: updated._count.messages,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async deleteConversation(
    userId: string,
    conversationId: string
  ): Promise<{ deleted: boolean }> {
    const existing = await withSystemDb((tx) =>
      tx.conversation.findUnique({
        where: { id: conversationId },
        select: { id: true, userId: true },
      })
    );

    if (!existing) {
      return { deleted: false };
    }
    if (existing.userId !== userId) {
      throw new NotFoundError('Conversation not found');
    }

    await withTenantDb(userId, (tx) =>
      tx.conversation.deleteMany({
        where: { id: conversationId, userId },
      })
    );

    return { deleted: true };
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    input: SendMessageInput,
    onStage?: (stage: 'retrieving' | 'generating' | 'validating') => void
  ): Promise<{
    userMessage: MessageDTO;
    assistantMessage: MessageDTO;
    conversationTitle: string;
  }> {
    const validatedDocIds =
      input.documentIds !== undefined
        ? await this.verifyOwnedDocumentIds(userId, input.documentIds)
        : undefined;

    const { conv, recentMessages, userMsg, nextTitle } = await withTenantDb(
      userId,
      async (tx) => {
        const found = await tx.conversation.findFirst({
          where: { id: conversationId, userId },
        });
        if (!found) {
          throw new NotFoundError('Conversation not found');
        }

        const historyRows = await tx.message.findMany({
          where: { conversationId, userId },
          orderBy: { createdAt: 'desc' },
          take: 6,
          select: { role: true, content: true },
        });

        const shouldAutoTitle =
          historyRows.length === 0 && found.title === 'New conversation';
        const computedTitle = shouldAutoTitle
          ? deriveTitleFromQuestion(input.content)
          : found.title;

        const createdUserMsg = await tx.message.create({
          data: {
            conversationId,
            userId,
            role: 'user',
            content: input.content,
            abstained: false,
          },
        });

        await tx.conversation.update({
          where: { id: conversationId },
          data: {
            title: computedTitle,
            ...(validatedDocIds !== undefined
              ? { documentIds: validatedDocIds }
              : {}),
            updatedAt: new Date(),
          },
        });

        return {
          conv: found,
          recentMessages: [...historyRows].reverse(),
          userMsg: createdUserMsg,
          nextTitle: computedTitle,
        };
      }
    );

    const effectiveDocIds = validatedDocIds ?? conv.documentIds;
    const history: ChatHistoryTurn[] = recentMessages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    onStage?.('retrieving');
    onStage?.('generating');

    const ragResult = await this.ragService.answerQuestion({
      userId,
      question: input.content,
      documentIds: effectiveDocIds,
      history,
    });

    onStage?.('validating');

    const assistantMsg = await withTenantDb(userId, async (tx) => {
      const created = await tx.message.create({
        data: {
          conversationId,
          userId,
          role: 'assistant',
          content: ragResult.answer,
          abstained: ragResult.abstained,
          citations: {
            create: ragResult.citations.map((c) => ({
              userId,
              documentId: c.documentId,
              documentVersionId: c.documentVersionId,
              chunkId: c.chunkId,
              citationIndex: c.citationIndex,
              pageNumber: c.pageNumber,
              excerpt: c.excerpt,
              similarityScore: c.similarityScore,
            })),
          },
        },
        include: {
          citations: {
            orderBy: { citationIndex: 'asc' },
            include: {
              document: { select: { title: true } },
              documentVersion: { select: { versionNumber: true } },
              chunk: { select: { chunkIndex: true } },
            },
          },
        },
      });

      await tx.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      });

      return created;
    });

    return {
      userMessage: toMessageDTO({ ...userMsg, citations: [] }),
      assistantMessage: toMessageDTO(assistantMsg),
      conversationTitle: nextTitle,
    };
  }
}
