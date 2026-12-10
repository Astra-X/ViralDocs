export interface EmbeddingProvider {
  readonly providerName: string;
  readonly model: string;
  readonly dimensions: number;
  embedBatch(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}

export class EmbeddingProviderError extends Error {
  public readonly retryable: boolean;
  public readonly statusCode?: number;

  constructor(message: string, retryable: boolean, statusCode?: number) {
    super(message);
    this.name = 'EmbeddingProviderError';
    this.retryable = retryable;
    this.statusCode = statusCode;
  }
}
