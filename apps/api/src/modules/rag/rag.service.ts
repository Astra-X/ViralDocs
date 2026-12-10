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

const PURE_GREETING_PATTERN =
  /^(?:hey|hi|hello|hiya|yo|howdy|greetings|good\s+(?:morning|afternoon|evening)|how\s+are\s+you|what'?s\s+up|sup)(?:\s+(?:there|everyone|team|viraldocs|assistant|bot))?[\s!.,?]*$/i;

const PURE_THANKS_OR_FAREWELL_PATTERN =
  /^(?:thanks(?:\s+a\s+lot|\s+so\s+much)?|thank\s+you(?:\s+very\s+much)?|ty|cheers|bye|goodbye|see\s+you)[\s!.,?]*$/i;

function matchConversationalMessage(question: string): string | null {
  const trimmed = question.trim();
  if (!trimmed) return null;

  if (PURE_THANKS_OR_FAREWELL_PATTERN.test(trimmed)) {
    return "You're welcome! Let me know if you have any other questions about your uploaded documents.";
  }

  if (PURE_GREETING_PATTERN.test(trimmed)) {
    return "Hello! I'm ViralDocs, your document-grounded assistant. Ask me any question about your uploaded documents and I'll answer with verifiable page citations.";
  }

  return null;
}

export class RagService {
  constructor(
    private readonly retrievalService: RetrievalService,
    private readonly llmProvider: LLMProvider
  ) {}

  async answerQuestion(input: AskRagInput): Promise<ValidatedAnswerResult> {
    const conversationalReply = matchConversationalMessage(input.question);
    if (conversationalReply) {
      return {
        answer: conversationalReply,
        abstained: false,
        citations: [],
      };
    }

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
