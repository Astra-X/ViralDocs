import bcrypt from 'bcryptjs';
import type {
  ChangePasswordInput,
  DeleteAccountInput,
  LoginInput,
  RegisterInput,
  UserDTO,
} from '@viraldocs/shared';
import { getPrisma, withTenantDb } from '../../db/prisma.js';
import { ConflictError, UnauthorizedError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import type { StorageProvider } from '../storage/storage.types.js';

const BCRYPT_ROUNDS = 12;

function toUserDTO(user: {
  id: string;
  email: string;
  name: string;
  createdAt: Date;
}): UserDTO {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt.toISOString(),
  };
}

export class AuthService {
  constructor(private readonly storage: StorageProvider) {}

  async register(input: RegisterInput): Promise<UserDTO> {
    const prisma = getPrisma();
    const normalizedEmail = input.email.trim().toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name: input.name.trim(),
        passwordHash,
      },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
      },
    });

    logger.info('User registered', { userId: user.id });
    return toUserDTO(user);
  }

  async login(input: LoginInput): Promise<UserDTO> {
    const prisma = getPrisma();
    const normalizedEmail = input.email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    logger.info('User logged in', { userId: user.id });
    return toUserDTO(user);
  }

  async getCurrentUser(userId: string): Promise<UserDTO> {
    const prisma = getPrisma();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedError('User account no longer exists');
    }

    return toUserDTO(user);
  }

  async changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
    const prisma = getPrisma();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });

    if (!user) {
      throw new UnauthorizedError('User account not found');
    }

    const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Current password is incorrect');
    }

    const newHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });

    logger.info('User password changed', { userId });
  }

  /**
   * Permanently deletes the user's account, stored document files,
   * and all database records. Verifies storage deletion before finalizing
   * or reports failure cleanly.
   */
  async deleteAccount(userId: string, input: DeleteAccountInput): Promise<void> {
    const prisma = getPrisma();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });

    if (!user) {
      throw new UnauthorizedError('User account not found');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Password confirmation is incorrect');
    }

    const versions = await withTenantDb(userId, (tx) =>
      tx.documentVersion.findMany({
        where: { userId },
        select: { storageKey: true },
      })
    );

    // Delete stored original files first; abort DB wipe if storage cleanup fails
    // so we never claim permanent deletion while orphaned files remain.
    for (const version of versions) {
      await this.storage.delete(version.storageKey);
    }

    await prisma.user.delete({
      where: { id: userId },
    });

    logger.info('User account and all associated data permanently deleted', { userId });
  }
}
