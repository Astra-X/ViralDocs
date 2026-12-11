import path from 'node:path';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { startEmbeddedPostgres, type EmbeddedPgHandle } from './db/embedded-pg.js';
import { disconnectPrisma, resetPrismaClient } from './db/prisma.js';
import { logger } from './lib/logger.js';

async function bootstrap(): Promise<void> {
  let embeddedPg: EmbeddedPgHandle | null = null;

  const shouldUseEmbedded =
    env.USE_EMBEDDED_DB ||
    (!env.DATABASE_URL && env.NODE_ENV === 'development');

  if (shouldUseEmbedded) {
    const dataDir = path.join(env.REPO_ROOT, '.viraldocs-pg');
    embeddedPg = await startEmbeddedPostgres({ dataDir });
    await resetPrismaClient(embeddedPg.url);
    logger.warn(
      'Running with embedded local PGlite + pgvector database. Configure DATABASE_URL for Neon PostgreSQL.'
    );
  } else if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production.');
  }

  const { app, ingestionWorker } = createApp();
  ingestionWorker.start();

  const server = app.listen(env.PORT, () => {
    logger.info('ViralDocs API server listening', {
      port: env.PORT,
      env: env.NODE_ENV,
      corsOrigin: env.CORS_ORIGIN,
    });
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down ViralDocs API gracefully', { signal });
    server.close();
    server.closeAllConnections?.();
    await ingestionWorker.stop();
    await disconnectPrisma();
    if (embeddedPg) {
      await embeddedPg.stop();
    }
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

bootstrap().catch((err) => {
  const errorMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null
        ? JSON.stringify(err)
        : String(err);
  logger.error('Failed to start ViralDocs API server', {
    errorMessage,
  });
  process.exit(1);
});
