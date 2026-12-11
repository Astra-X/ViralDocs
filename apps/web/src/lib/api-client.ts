import type {
  ConversationDetailDTO,
  ConversationDTO,
  DashboardStatsDTO,
  DocumentDetailDTO,
  DocumentDTO,
  MessageDTO,
  PaginatedResponse,
  UserDTO,
} from '@viraldocs/shared';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '') ||
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:4000');

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let memoryCsrfToken: string | null = null;

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith('viraldocs_csrf='));
  return match ? decodeURIComponent(match.split('=')[1] ?? '') : null;
}

export function setMemoryCsrfToken(token: string | null): void {
  memoryCsrfToken = token;
}

async function ensureCsrfToken(): Promise<string> {
  if (memoryCsrfToken) return memoryCsrfToken;
  const fromCookie = readCsrfCookie();
  if (fromCookie) {
    memoryCsrfToken = fromCookie;
    return fromCookie;
  }
  const res = await fetch(`${API_BASE_URL}/api/auth/csrf`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!res.ok) {
    throw new ApiClientError(res.status, 'CSRF_ERROR', 'Unable to obtain CSRF token');
  }
  const data = (await res.json()) as { csrfToken: string };
  memoryCsrfToken = data.csrfToken;
  return data.csrfToken;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipCsrf?: boolean } = {}
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const isStateChanging = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  const headers = new Headers(options.headers);
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  if (isStateChanging && !options.skipCsrf) {
    const csrf = await ensureCsrfToken();
    headers.set('X-CSRF-Token', csrf);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let payload: { error?: { code?: string; message?: string; details?: unknown } } = {};
    try {
      payload = await res.json();
    } catch {
      // Non-JSON response
    }
    throw new ApiClientError(
      res.status,
      payload.error?.code ?? 'REQUEST_FAILED',
      payload.error?.message ?? `Request failed with status ${res.status}`,
      payload.error?.details
    );
  }

  return res.json() as Promise<T>;
}

export const api = {
  auth: {
    async register(input: {
      email: string;
      name: string;
      password: string;
    }): Promise<{ user: UserDTO; csrfToken: string }> {
      const data = await apiFetch<{ user: UserDTO; csrfToken: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify(input),
          skipCsrf: true,
        }
      );
      setMemoryCsrfToken(data.csrfToken);
      return data;
    },

    async login(input: {
      email: string;
      password: string;
    }): Promise<{ user: UserDTO; csrfToken: string }> {
      const data = await apiFetch<{ user: UserDTO; csrfToken: string }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify(input),
          skipCsrf: true,
        }
      );
      setMemoryCsrfToken(data.csrfToken);
      return data;
    },

    async logout(): Promise<void> {
      await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
      setMemoryCsrfToken(null);
    },

    async me(): Promise<{ user: UserDTO; csrfToken: string }> {
      const data = await apiFetch<{ user: UserDTO; csrfToken: string }>(
        '/api/auth/me'
      );
      setMemoryCsrfToken(data.csrfToken);
      return data;
    },

    async changePassword(input: {
      currentPassword: string;
      newPassword: string;
    }): Promise<void> {
      await apiFetch<{ ok: boolean }>('/api/auth/password', {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    },

    async deleteAccount(password: string): Promise<void> {
      await apiFetch<{ ok: boolean }>('/api/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password }),
      });
      setMemoryCsrfToken(null);
    },
  },

  documents: {
    async stats(): Promise<DashboardStatsDTO> {
      const data = await apiFetch<{ stats: DashboardStatsDTO }>(
        '/api/documents/stats'
      );
      return data.stats;
    },

    async list(params?: {
      page?: number;
      pageSize?: number;
      search?: string;
      status?: string;
    }): Promise<PaginatedResponse<DocumentDTO>> {
      const qs = new URLSearchParams();
      if (params?.page) qs.set('page', String(params.page));
      if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
      if (params?.search) qs.set('search', params.search);
      if (params?.status) qs.set('status', params.status);
      const query = qs.toString();
      return apiFetch<PaginatedResponse<DocumentDTO>>(
        `/api/documents${query ? `?${query}` : ''}`
      );
    },

    async get(id: string): Promise<DocumentDetailDTO> {
      const data = await apiFetch<{ document: DocumentDetailDTO }>(
        `/api/documents/${id}`
      );
      return data.document;
    },

    async upload(file: File, title?: string): Promise<DocumentDetailDTO> {
      const form = new FormData();
      form.append('file', file);
      if (title?.trim()) {
        form.append('title', title.trim());
      }
      const data = await apiFetch<{ document: DocumentDetailDTO }>(
        '/api/documents',
        {
          method: 'POST',
          body: form,
        }
      );
      return data.document;
    },

    async replace(id: string, file: File): Promise<DocumentDetailDTO> {
      const form = new FormData();
      form.append('file', file);
      const data = await apiFetch<{ document: DocumentDetailDTO }>(
        `/api/documents/${id}/replace`,
        {
          method: 'POST',
          body: form,
        }
      );
      return data.document;
    },

    async rename(id: string, title: string): Promise<DocumentDetailDTO> {
      const data = await apiFetch<{ document: DocumentDetailDTO }>(
        `/api/documents/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ title }),
        }
      );
      return data.document;
    },

    async retryVersion(id: string, versionId: string): Promise<DocumentDetailDTO> {
      const data = await apiFetch<{ document: DocumentDetailDTO }>(
        `/api/documents/${id}/versions/${versionId}/retry`,
        { method: 'POST' }
      );
      return data.document;
    },

    async delete(id: string): Promise<{ deleted: boolean }> {
      return apiFetch<{ ok: boolean; deleted: boolean }>(
        `/api/documents/${id}`,
        { method: 'DELETE' }
      );
    },

    async deleteAll(): Promise<{ deletedCount: number }> {
      return apiFetch<{ ok: boolean; deletedCount: number }>(
        '/api/documents/all',
        { method: 'DELETE' }
      );
    },

    async getPages(
      id: string,
      versionId?: string
    ): Promise<{
      documentId: string;
      versionId: string;
      versionNumber: number;
      pages: Array<{
        pageNumber: number;
        chunks: Array<{
          id: string;
          chunkIndex: number;
          content: string;
          isTable: boolean;
        }>;
      }>;
    }> {
      const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
      return apiFetch(`/api/documents/${id}/pages${qs}`);
    },

    getFileUrl(id: string, options?: { versionId?: string; download?: boolean }): string {
      const qs = new URLSearchParams();
      if (options?.versionId) qs.set('versionId', options.versionId);
      if (options?.download) qs.set('download', 'true');
      const query = qs.toString();
      return `${API_BASE_URL}/api/documents/${id}/file${query ? `?${query}` : ''}`;
    },
  },

  conversations: {
    async list(
      page = 1,
      pageSize = 30
    ): Promise<PaginatedResponse<ConversationDTO>> {
      return apiFetch<PaginatedResponse<ConversationDTO>>(
        `/api/conversations?page=${page}&pageSize=${pageSize}`
      );
    },

    async create(input?: {
      title?: string;
      documentIds?: string[];
    }): Promise<ConversationDTO> {
      const data = await apiFetch<{ conversation: ConversationDTO }>(
        '/api/conversations',
        {
          method: 'POST',
          body: JSON.stringify(input ?? {}),
        }
      );
      return data.conversation;
    },

    async get(id: string): Promise<ConversationDetailDTO> {
      const data = await apiFetch<{ conversation: ConversationDetailDTO }>(
        `/api/conversations/${id}`
      );
      return data.conversation;
    },

    async update(
      id: string,
      input: { title?: string; documentIds?: string[] }
    ): Promise<ConversationDTO> {
      const data = await apiFetch<{ conversation: ConversationDTO }>(
        `/api/conversations/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(input),
        }
      );
      return data.conversation;
    },

    async delete(id: string): Promise<void> {
      await apiFetch(`/api/conversations/${id}`, { method: 'DELETE' });
    },

    async streamMessage(
      conversationId: string,
      input: { content: string; documentIds?: string[] },
      handlers: {
        onStatus?: (stage: string) => void;
        onUserMessage?: (msg: MessageDTO, title: string) => void;
        onDelta?: (delta: string) => void;
        onDone?: (assistantMsg: MessageDTO, title: string) => void;
      }
    ): Promise<void> {
      const csrf = await ensureCsrfToken();
      const res = await fetch(
        `${API_BASE_URL}/api/conversations/${conversationId}/messages/stream`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrf,
          },
          body: JSON.stringify(input),
        }
      );

      if (!res.ok || !res.body) {
        let message = `Request failed (${res.status})`;
        try {
          const errJson = await res.json();
          message = errJson.error?.message ?? message;
        } catch {
          // ignore
        }
        throw new ApiClientError(res.status, 'STREAM_ERROR', message);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventType = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataStr += line.slice(5).trim();
            }
          }
          if (!dataStr) continue;
          const payload = JSON.parse(dataStr);

          if (eventType === 'status') {
            handlers.onStatus?.(payload.stage);
          } else if (eventType === 'user_message') {
            handlers.onUserMessage?.(payload.message, payload.conversationTitle);
          } else if (eventType === 'delta') {
            handlers.onDelta?.(payload.delta);
          } else if (eventType === 'done') {
            handlers.onDone?.(payload.assistantMessage, payload.conversationTitle);
          } else if (eventType === 'error') {
            throw new ApiClientError(500, 'STREAM_FAILED', payload.message);
          }
        }
      }
    },
  },
};
