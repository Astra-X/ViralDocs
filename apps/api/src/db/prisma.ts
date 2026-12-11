import { Prisma, PrismaClient } from '@prisma/client';

let prismaInstance: PrismaClient | null = null;

export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL is required in production.');
    }
    prismaInstance = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }
  return prismaInstance;
}

export async function resetPrismaClient(newUrl?: string): Promise<PrismaClient> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
  if (newUrl) {
    process.env.DATABASE_URL = newUrl;
  }
  prismaInstance = new PrismaClient({
    datasources: newUrl ? { db: { url: newUrl } } : undefined,
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
  await prismaInstance.$connect();
  return prismaInstance;
}

export async function disconnectPrisma(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}

export type DbTx = Prisma.TransactionClient;

/**
 * Executes a callback inside a PostgreSQL transaction with Row-Level Security
 * scoped to the authenticated user ID (`app.current_user_id`).
 * Uses `set_config(..., true)` (transaction-local) for connection-pool safety.
 */
export async function withTenantDb<T>(
  userId: string,
  fn: (tx: DbTx) => Promise<T>
): Promise<T> {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', '', true)`;
    await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
    return fn(tx);
  });
}

/**
 * Executes a callback inside a PostgreSQL transaction with RLS bypass enabled
 * for system-level operations (background ingestion worker, health checks).
 */
export async function withSystemDb<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_user_id', '', true)`;
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', true)`;
    return fn(tx);
  });
}
