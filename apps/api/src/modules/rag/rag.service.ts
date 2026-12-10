import { logger } from '../../lib/logger.js';
import { VIRALDOCS_SYSTEM_PROMPT } from '../ai/llm.service.js';
import type { ChatHistoryTurn, LLMProvider } from '../ai/llm.types.js';
import {
  validateCitationsAgainstChunks,
  type ValidatedAnswerResult,
} from './citation-validator.js';
import type { RetrievalService } from './retrieval.service.js';

export interface AskRagInput {
  userId: string;
  question: string;
  documentIds?: string[];
  history?: ChatHistoryTurn[];
}

export class RagService {
  constructor(
    private readonly retrievalService: RetrievalService,
    private readonly llmProvider: LLMProvider
  ) {}

  async answerQuestion(input: AskRagInput): Promise<ValidatedAnswerResult> {
    const retrieval = await this.retrievalService.retrieve({
      userId: input.userId,
      query: input.question,
      documentIds: input.documentIds,
    });

    if (!retrieval.hasActiveDocuments) {
      return {
        answer:
          'You do not have any processed documents ready yet. Upload a PDF or DOCX document and wait for ingestion to complete before asking questions.',
        abstained: true,
        citations: [],
      };
    }

    if (retrieval.chunks.length === 0) {
      logger.info('RAG abstained due to insufficient retrieval evidence', {
        userId: input.userId,
        candidatesEvaluated: retrieval.totalCandidatesEvaluated,
      });
      return {
        answer:
          'I cannot reliably answer this question from your uploaded documents because no sufficiently relevant supporting evidence was found.',
        abstained: true,
        citations: [],
      };
    }

    const rawLLM = await this.llmProvider.generateGroundedAnswer({
      systemPrompt: VIRALDOCS_SYSTEM_PROMPT,
      question: input.question,
      chunks: retrieval.chunks,
      history: input.history ?? [],
    });

    const validated = validateCitationsAgainstChunks(rawLLM, retrieval.chunks);

    logger.info('RAG answer generated and citations validated', {
      userId: input.userId,
      retrievedChunkCount: retrieval.chunks.length,
      validatedCitationCount: validated.citations.length,
      abstained: validated.abstained,
    });

    return validated;
  }
}
