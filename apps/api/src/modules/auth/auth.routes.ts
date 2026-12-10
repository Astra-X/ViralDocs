import { Router } from 'express';
import {
  changePasswordSchema,
  deleteAccountSchema,
  loginSchema,
  registerSchema,
} from '@viraldocs/shared';
import {
  authRateLimiter,
  clearAuthCookies,
  CSRF_COOKIE_NAME,
  generateCsrfToken,
  requireAuth,
  requireCsrf,
  setAuthCookies,
  setCsrfCookie,
  signAuthToken,
} from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import type { AuthService } from './auth.service.js';

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();

  router.get('/csrf', (req, res) => {
    const existing = req.cookies?.[CSRF_COOKIE_NAME];
    const csrfToken =
      typeof existing === 'string' && existing.length >= 16
        ? existing
        : generateCsrfToken();
    setCsrfCookie(res, csrfToken);
    res.json({ csrfToken });
  });

  router.post(
    '/register',
    authRateLimiter,
    asyncHandler(async (req, res) => {
      const input = registerSchema.parse(req.body);
      const user = await authService.register(input);
      const token = signAuthToken({ sub: user.id, email: user.email });
      const csrfToken = generateCsrfToken();
      setAuthCookies(res, token, csrfToken);
      res.status(201).json({ user, csrfToken });
    })
  );

  router.post(
    '/login',
    authRateLimiter,
    asyncHandler(async (req, res) => {
      const input = loginSchema.parse(req.body);
      const user = await authService.login(input);
      const token = signAuthToken({ sub: user.id, email: user.email });
      const csrfToken = generateCsrfToken();
      setAuthCookies(res, token, csrfToken);
      res.json({ user, csrfToken });
    })
  );

  router.post('/logout', requireAuth, requireCsrf, (_req, res) => {
    clearAuthCookies(res);
    res.json({ ok: true });
  });

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = await authService.getCurrentUser(req.user!.id);
      const existing = req.cookies?.[CSRF_COOKIE_NAME];
      const csrfToken =
        typeof existing === 'string' && existing.length >= 16
          ? existing
          : generateCsrfToken();
      setCsrfCookie(res, csrfToken);
      res.json({ user, csrfToken });
    })
  );

  router.patch(
    '/password',
    requireAuth,
    requireCsrf,
    asyncHandler(async (req, res) => {
      const input = changePasswordSchema.parse(req.body);
      await authService.changePassword(req.user!.id, input);
      res.json({ ok: true });
    })
  );

  router.delete(
    '/account',
    requireAuth,
    requireCsrf,
    asyncHandler(async (req, res) => {
      const input = deleteAccountSchema.parse(req.body);
      await authService.deleteAccount(req.user!.id, input);
      clearAuthCookies(res);
      res.json({ ok: true });
    })
  );

  return router;
}
