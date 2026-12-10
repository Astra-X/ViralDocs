import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp, type CreatedApp } from '../app.js';
import { startEmbeddedPostgres, type EmbeddedPgHandle } from '../db/embedded-pg.js';
import { disconnectPrisma, resetPrismaClient } from '../db/prisma.js';
import { DeterministicMockEmbeddingProvider } from '../modules/ai/embedding.service.js';
import { GroundedMockLLMProvider } from '../modules/ai/llm.service.js';
import { LocalDiskStorageProvider } from '../modules/storage/local-storage.provider.js';

export interface TestContext {
  pg: EmbeddedPgHandle;
  storageDir: string;
  created: CreatedApp;
  cleanup: () => Promise<void>;
}

export async function createTestContext(): Promise<TestContext> {
  process.env.NODE_ENV = 'test';
  const pg = await startEmbeddedPostgres();
  await resetPrismaClient(pg.url);

  const storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'viraldocs-test-'));
  const storage = new LocalDiskStorageProvider(storageDir);
  const embeddingProvider = new DeterministicMockEmbeddingProvider(1536);
  const llmProvider = new GroundedMockLLMProvider();

  const created = createApp({
    storage,
    embeddingProvider,
    llmProvider,
  });

  return {
    pg,
    storageDir,
    created,
    cleanup: async () => {
      await created.ingestionWorker.stop();
      await disconnectPrisma();
      await pg.stop();
      await fs.rm(storageDir, { recursive: true, force: true });
    },
  };
}

export interface TestSession {
  agent: ReturnType<typeof request.agent>;
  userId: string;
  email: string;
  csrfToken: string;
}

export async function registerTestUser(
  app: CreatedApp['app'],
  user: { email: string; name: string; password: string }
): Promise<TestSession> {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send(user);
  if (res.status !== 201) {
    throw new Error(
      `Failed to register test user (${res.status}): ${JSON.stringify(res.body)}`
    );
  }
  return {
    agent,
    userId: res.body.user.id,
    email: res.body.user.email,
    csrfToken: res.body.csrfToken,
  };
}
