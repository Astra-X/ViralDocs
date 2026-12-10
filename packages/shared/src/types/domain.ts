export type DocumentStatus = 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED';

export type SupportedMimeType =
  | 'application/pdf'
  | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export type OcrStatus = 'NOT_NEEDED' | 'APPLIED' | 'UNSUPPORTED_SCANNED_PAGES';

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface DocumentVersionDTO {
  id: string;
  documentId: string;
  versionNumber: number;
  filename: string;
  mimeType: SupportedMimeType;
  fileSize: number;
  status: DocumentStatus;
  pageCount: number | null;
  chunkCount: number;
  ocrStatus: OcrStatus;
  unsupportedPages: number[];
  errorMessage: string | null;
  isActive: boolean;
  createdAt: string;
  processedAt: string | null;
}

export interface DocumentDTO {
  id: string;
  title: string;
  currentVersionId: string | null;
  activeVersion: DocumentVersionDTO | null;
  latestVersion: DocumentVersionDTO | null;
  versionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDetailDTO extends DocumentDTO {
  versions: DocumentVersionDTO[];
}

export interface CitationDTO {
  id: string;
  citationIndex: number;
  documentId: string;
  documentTitle: string;
  documentVersionId: string;
  versionNumber: number;
  pageNumber: number;
  chunkId: string;
  chunkIndex: number;
  excerpt: string;
  similarityScore: number;
}

export type MessageRole = 'user' | 'assistant';

export interface MessageDTO {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  citations: CitationDTO[];
  abstained: boolean;
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  title: string;
  documentIds: string[];
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationDetailDTO extends ConversationDTO {
  messages: MessageDTO[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface DashboardStatsDTO {
  totalDocuments: number;
  readyDocuments: number;
  processingDocuments: number;
  failedDocuments: number;
  totalChunks: number;
  totalConversations: number;
  totalMessages: number;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
