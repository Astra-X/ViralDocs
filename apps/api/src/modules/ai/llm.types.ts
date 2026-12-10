import type { StructuredLLMResponse } from '@viraldocs/shared';
import type { RetrievedChunk } from '../rag/retrieval.service.js';

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface LLMGenerateInput {
  systemPrompt: string;
  question: string;
  chunks: RetrievedChunk[];
  history: ChatHistoryTurn[];
}

export interface LLMProvider {
  readonly providerName: string;
  readonly model: string;
  generateGroundedAnswer(input: LLMGenerateInput): Promise<StructuredLLMResponse>;
}

export class LLMProviderError extends Error {
  public readonly retryable: boolean;
  public readonly statusCode?: number;

  constructor(message: string, retryable: boolean, statusCode?: number) {
    super(message);
    this.name = 'LLMProviderError';
    this.retryable = retryable;
    this.statusCode = statusCode;
  }
}
