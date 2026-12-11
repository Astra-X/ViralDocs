import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { getPrisma } from './db/prisma.js';
import { errorHandler, NotFoundError } from './lib/errors.js';
import { createEmbeddingProvider } from './modules/ai/embedding.service.js';
import type { EmbeddingProvider } from './modules/ai/embedding.types.js';
import { createLLMProvider } from './modules/ai/llm.service.js';
import type { LLMProvider } from './modules/ai/llm.types.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { createConversationsRouter } from './modules/conversations/conversations.routes.js';
import { ConversationsService } from './modules/conversations/conversations.service.js';
import { createDocumentsRouter } from './modules/documents/documents.routes.js';
import { DocumentsService } from './modules/documents/documents.service.js';
import { IngestionWorker } from './modules/ingestion/ingestion.worker.js';
import { RagService } from './modules/rag/rag.service.js';
import { RetrievalService } from './modules/rag/retrieval.service.js';
import { createStorageProvider } from './modules/storage/storage.factory.js';
import type { StorageProvider } from './modules/storage/storage.types.js';

export interface AppDependencies {
  storage?: StorageProvider;
  embeddingProvider?: EmbeddingProvider;
  llmProvider?: LLMProvider;
}

export interface CreatedApp {
  app: Express;
  storage: StorageProvider;
  embeddingProvider: EmbeddingProvider;
  llmProvider: LLMProvider;
  ingestionWorker: IngestionWorker;
}

export function createApp(deps: AppDependencies = {}): CreatedApp {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = new Set(
    env.CORS_ORIGIN.split(',')
      .map((o) => o.trim())
      .filter(Boolean)
  );
  for (const host of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    if (host) {
      allowedOrigins.add(`https://${host}`);
    }
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by CORS'));
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const storage = deps.storage ?? createStorageProvider();
  const embeddingProvider = deps.embeddingProvider ?? createEmbeddingProvider();
  const llmProvider = deps.llmProvider ?? createLLMProvider();

  const ingestionWorker = new IngestionWorker(storage, embeddingProvider);
  const authService = new AuthService(storage);
  const documentsService = new DocumentsService(storage, ingestionWorker);
  const retrievalService = new RetrievalService(embeddingProvider);
  const ragService = new RagService(retrievalService, llmProvider);
  const conversationsService = new ConversationsService(ragService);

  app.get('/health', async (_req, res) => {
    try {
      await getPrisma().$queryRaw`SELECT 1`;
      res.json({
        status: 'ok',
        service: 'viraldocs-api',
        storage: storage.kind,
        embeddingProvider: embeddingProvider.providerName,
        llmProvider: llmProvider.providerName,
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        service: 'viraldocs-api',
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.use('/api/auth', createAuthRouter(authService));
  app.use('/api/documents', createDocumentsRouter(documentsService));
  app.use('/api/conversations', createConversationsRouter(conversationsService));

  app.use((_req, _res, next) => {
    next(new NotFoundError('API endpoint not found'));
  });

  app.use(errorHandler);

  return {
    app,
    storage,
    embeddingProvider,
    llmProvider,
    ingestionWorker,
  };
}
