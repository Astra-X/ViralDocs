import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

export interface EmbeddedPgHandle {
  url: string;
  stop: () => Promise<void>;
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Unable to allocate free port')));
        return;
      }
      const { port } = addr;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function applySqlMigrations(db: PGlite): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS "_viraldocs_embedded_migrations" (
      "name" TEXT PRIMARY KEY,
      "applied_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const migrationsDir = path.join(env.REPO_ROOT, 'prisma', 'migrations');
  const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
  const migrationDirs = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const dirName of migrationDirs) {
    const existing = await db.query<{ name: string }>(
      `SELECT "name" FROM "_viraldocs_embedded_migrations" WHERE "name" = $1`,
      [dirName]
    );
    if (existing.rows.length > 0) {
      continue;
    }

    const sqlPath = path.join(migrationsDir, dirName, 'migration.sql');
    const sql = await fs.readFile(sqlPath, 'utf8');
    await db.exec(sql);
    await db.query(
      `INSERT INTO "_viraldocs_embedded_migrations" ("name") VALUES ($1)`,
      [dirName]
    );
  }
}

/**
 * Starts an in-process PostgreSQL + pgvector TCP server backed by PGlite.
 * Used for automated Vitest integration tests and optional local development
 * when Neon PostgreSQL is not yet configured.
 */
export async function startEmbeddedPostgres(options?: {
  dataDir?: string;
  port?: number;
}): Promise<EmbeddedPgHandle> {
  const port = options?.port ?? (await getFreePort());
  let db = new PGlite({
    ...(options?.dataDir ? { dataDir: options.dataDir } : {}),
    extensions: { vector },
  });

  try {
    await db.waitReady;
  } catch (err) {
    if (!options?.dataDir) {
      throw err;
    }
    const backupDir = `${options.dataDir}.corrupt-${Date.now()}`;
    logger.error(
      'Embedded PGlite data directory failed to initialize (corrupted WAL or abrupt shutdown); backing up and reinitializing',
      {
        dataDir: options.dataDir,
        backupDir,
        errorMessage: err instanceof Error ? err.message : String(err),
      }
    );
    await db.close().catch(() => undefined);
    await fs.rename(options.dataDir, backupDir).catch(async () => {
      await fs.rm(options.dataDir!, { recursive: true, force: true });
    });
    db = new PGlite({
      dataDir: options.dataDir,
      extensions: { vector },
    });
    await db.waitReady;
  }

  await applySqlMigrations(db);

  const server = new PGLiteSocketServer({
    db,
    host: '127.0.0.1',
    port,
    maxConnections: 10,
  });

  await server.start();
  const url = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable&connection_limit=5`;

  logger.info('Embedded PGlite + pgvector server started', {
    port,
    persistent: Boolean(options?.dataDir),
  });

  return {
    url,
    stop: async () => {
      await server.stop();
      await db.close();
    },
  };
}
