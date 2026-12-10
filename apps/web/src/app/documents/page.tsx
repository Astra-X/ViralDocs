'use client';

import type { DocumentDetailDTO, DocumentDTO } from '@viraldocs/shared';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  History,
  MessageSquare,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { api, ApiClientError } from '@/lib/api-client';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function StatusPill({ status }: { status: string }) {
  if (status === 'READY') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EBF2EE] text-[#073B2F] text-xs font-medium">
        <CheckCircle2 className="h-3 w-3" />
        READY
      </span>
    );
  }
  if (status === 'FAILED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 text-xs font-medium">
        <AlertCircle className="h-3 w-3" />
        FAILED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-xs font-medium">
      <Clock className="h-3 w-3 animate-pulse" />
      {status}
    </span>
  );
}

export default function DocumentsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const [docs, setDocs] = useState<DocumentDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modals / Drawers
  const [historyDoc, setHistoryDoc] = useState<DocumentDetailDTO | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentDTO | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const loadDocuments = useCallback(async () => {
    try {
      const res = await api.documents.list({
        page,
        pageSize: 15,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
      });
      setDocs(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load document library.'
      );
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadDocuments();
  }, [authLoading, user, loadDocuments]);

  // Auto-poll while any document is uploading/processing
  useEffect(() => {
    const hasPending = docs.some(
      (d) =>
        d.latestVersion?.status === 'UPLOADED' ||
        d.latestVersion?.status === 'PROCESSING'
    );
    if (!hasPending) return;

    const timer = setInterval(() => {
      void loadDocuments();
      if (historyDoc) {
        void api.documents
          .get(historyDoc.id)
          .then(setHistoryDoc)
          .catch(() => undefined);
      }
    }, 1800);

    return () => clearInterval(timer);
  }, [docs, historyDoc, loadDocuments]);

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        await api.documents.upload(file);
      }
      setNotice(
        files.length === 1
          ? `Uploaded "${files[0].name}" and queued for ingestion.`
          : `Uploaded ${files.length} documents and queued for ingestion.`
      );
      await loadDocuments();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'File upload failed.'
      );
    } finally {
      setUploading(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    void handleUploadFiles(e.dataTransfer.files);
  };

  const handleOpenHistory = async (id: string) => {
    setError(null);
    try {
      const detail = await api.documents.get(id);
      setHistoryDoc(detail);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to fetch version history.'
      );
    }
  };

  const handleTriggerReplace = (docId: string) => {
    setReplaceTargetId(docId);
    replaceInputRef.current?.click();
  };

  const handleReplaceFile = async (file: File | undefined) => {
    if (!file || !replaceTargetId) return;
    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      const updated = await api.documents.replace(replaceTargetId, file);
      setNotice(
        `Uploaded version ${updated.latestVersion?.versionNumber ?? ''} for "${updated.title}". Active version remains protected until ingestion succeeds.`
      );
      if (historyDoc?.id === replaceTargetId) {
        setHistoryDoc(updated);
      }
      await loadDocuments();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Document replacement failed.'
      );
    } finally {
      setUploading(false);
      setReplaceTargetId(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleRetryVersion = async (docId: string, versionId: string) => {
    setError(null);
    try {
      const updated = await api.documents.retryVersion(docId, versionId);
      setHistoryDoc(updated);
      await loadDocuments();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to retry version.'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await api.documents.delete(deleteTarget.id);
      if (historyDoc?.id === deleteTarget.id) {
        setHistoryDoc(null);
      }
      setNotice(`Permanently deleted "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await loadDocuments();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Permanent deletion failed.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveRename = async (docId: string) => {
    if (!renameValue.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      await api.documents.rename(docId, renameValue.trim());
      setRenamingId(null);
      await loadDocuments();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Rename failed.');
    }
  };

  const handleAskAboutDoc = async (doc: DocumentDTO) => {
    try {
      const conv = await api.conversations.create({
        title: `Q&A: ${doc.title}`,
        documentIds: [doc.id],
      });
      router.push(`/chat?id=${conv.id}`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to create conversation.'
      );
    }
  };

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-[#E4EAE6]">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Document Library
            </h1>
            <p className="mt-1 text-sm text-[#77837D]">
              Upload PDF and DOCX documents, track ingestion, and manage version
              history.
            </p>
          </div>
          <div>
            <input
              ref={uploadInputRef}
              type="file"
              accept=".pdf,.docx"
              multiple
              className="hidden"
              onChange={(e) => void handleUploadFiles(e.target.files)}
            />
            <input
              ref={replaceInputRef}
              type="file"
              accept=".pdf,.docx"
              className="hidden"
              onChange={(e) => void handleReplaceFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#073B2F] hover:bg-[#05251E] disabled:opacity-60 text-white text-sm font-medium transition-colors"
            >
              <UploadCloud className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Upload PDF / DOCX'}
            </button>
          </div>
        </div>

        {/* Drag and drop zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => uploadInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              uploadInputRef.current?.click();
            }
          }}
          className={`mt-6 border border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
            dragging
              ? 'border-[#073B2F] bg-[#EBF2EE]'
              : 'border-[#C9D5CE] bg-white hover:border-[#073B2F]'
          }`}
        >
          <UploadCloud className="h-6 w-6 text-[#073B2F] mx-auto mb-2" />
          <p className="text-sm font-medium">
            Drag and drop PDF or DOCX files here, or click to browse
          </p>
          <p className="text-xs text-[#77837D] mt-1">
            Private encrypted storage • Signature-verified • Up to 25 MB per file
          </p>
        </div>

        {error && (
          <div className="mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 p-3.5 rounded-lg bg-[#EBF2EE] border border-[#C6D9CE] text-xs text-[#073B2F]">
            {notice}
          </div>
        )}

        {/* Filter toolbar */}
        <div className="mt-6 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-[#77837D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search documents..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-[#E4EAE6] text-sm focus:outline-none focus:border-[#073B2F]"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              aria-label="Filter by processing status"
              className="px-3 py-2 rounded-lg bg-white border border-[#E4EAE6] text-sm focus:outline-none focus:border-[#073B2F]"
            >
              <option value="">All statuses</option>
              <option value="READY">Ready</option>
              <option value="PROCESSING">Processing</option>
              <option value="UPLOADED">Uploaded</option>
              <option value="FAILED">Failed</option>
            </select>
            <button
              type="button"
              onClick={() => void loadDocuments()}
              aria-label="Refresh document list"
              className="p-2 rounded-lg bg-white border border-[#E4EAE6] hover:border-[#073B2F] text-[#172B25]"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Document table */}
        <div className="mt-4 bg-white border border-[#E4EAE6] rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-[#77837D]">
              Loading documents...
            </div>
          ) : docs.length === 0 ? (
            <div className="p-10 text-center">
              <FileText className="h-8 w-8 text-[#77837D] mx-auto mb-2" />
              <p className="text-sm font-medium">No documents found</p>
              <p className="text-xs text-[#77837D] mt-1">
                Upload a PDF or DOCX file above to begin indexing.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E4EAE6] bg-[#F7F9F7] text-[11px] font-semibold uppercase tracking-wider text-[#77837D]">
                    <th className="py-3 px-4">Document</th>
                    <th className="py-3 px-4">Version</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Pages / Chunks</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4EAE6] text-sm">
                  {docs.map((doc) => {
                    const active = doc.activeVersion;
                    const latest = doc.latestVersion;
                    const display = active ?? latest;
                    return (
                      <tr key={doc.id} className="hover:bg-[#F7F9F7]/60">
                        <td className="py-3.5 px-4 max-w-xs">
                          {renamingId === doc.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleSaveRename(doc.id);
                              }}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                type="text"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                autoFocus
                                className="px-2 py-1 text-sm border border-[#073B2F] rounded w-48 focus:outline-none"
                              />
                              <button
                                type="submit"
                                className="px-2 py-1 text-xs rounded bg-[#073B2F] text-white"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingId(null)}
                                className="px-2 py-1 text-xs rounded border border-[#E4EAE6]"
                              >
                                Cancel
                              </button>
                            </form>
                          ) : (
                            <div>
                              <Link
                                href={`/documents/${doc.id}`}
                                className="font-medium text-[#172B25] hover:text-[#073B2F] hover:underline block truncate"
                              >
                                {doc.title}
                              </Link>
                              <p className="text-xs text-[#77837D] truncate mt-0.5">
                                {display?.filename} •{' '}
                                {display ? formatBytes(display.fileSize) : ''}
                              </p>
                              {latest?.status === 'FAILED' && latest.errorMessage && (
                                <p className="text-[11px] text-red-700 mt-1 line-clamp-2">
                                  Latest v{latest.versionNumber}: {latest.errorMessage}
                                </p>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#77837D]">
                          {active ? (
                            <span className="font-medium text-[#172B25]">
                              v{active.versionNumber} active
                            </span>
                          ) : (
                            <span>v{latest?.versionNumber ?? 1}</span>
                          )}
                          {doc.versionCount > 1 && (
                            <span className="block text-[11px] text-[#77837D]">
                              {doc.versionCount} total versions
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusPill status={display?.status ?? 'UPLOADED'} />
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#77837D]">
                          {display?.pageCount ?? '—'} pages /{' '}
                          {display?.chunkCount ?? 0} chunks
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              href={`/documents/${doc.id}`}
                              title="Open viewer"
                              className="p-1.5 rounded-md hover:bg-[#EBF2EE] text-[#172B25] hover:text-[#073B2F]"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => void handleAskAboutDoc(doc)}
                              disabled={!active}
                              title="Chat with this document"
                              className="p-1.5 rounded-md hover:bg-[#EBF2EE] disabled:opacity-40 text-[#172B25] hover:text-[#073B2F]"
                            >
                              <MessageSquare className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(doc.id);
                                setRenameValue(doc.title);
                              }}
                              title="Rename title"
                              className="p-1.5 rounded-md hover:bg-[#EBF2EE] text-[#172B25] hover:text-[#073B2F]"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTriggerReplace(doc.id)}
                              title="Replace with new version"
                              className="p-1.5 rounded-md hover:bg-[#EBF2EE] text-[#172B25] hover:text-[#073B2F]"
                            >
                              <UploadCloud className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOpenHistory(doc.id)}
                              title="Version history"
                              className="p-1.5 rounded-md hover:bg-[#EBF2EE] text-[#172B25] hover:text-[#073B2F]"
                            >
                              <History className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(doc)}
                              title="Permanently delete"
                              className="p-1.5 rounded-md hover:bg-red-50 text-[#77837D] hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-xs text-[#77837D]">
            <span>
              Page {page} of {totalPages} ({total} documents)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-md bg-white border border-[#E4EAE6] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-md bg-white border border-[#E4EAE6] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Version history modal */}
      {historyDoc && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setHistoryDoc(null)}
        >
          <div
            className="bg-white border border-[#E4EAE6] rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#E4EAE6] flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold">
                  Version History — {historyDoc.title}
                </h2>
                <p className="text-xs text-[#77837D]">
                  Active version is highlighted. Failed replacements never disrupt
                  the working active version.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryDoc(null)}
                className="p-1.5 rounded-md hover:bg-[#F7F9F7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-3">
              {historyDoc.versions.map((v) => (
                <div
                  key={v.id}
                  className={`p-4 rounded-lg border ${
                    v.isActive
                      ? 'border-[#073B2F] bg-[#F7F9F7]'
                      : 'border-[#E4EAE6] bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">
                        v{v.versionNumber}
                      </span>
                      {v.isActive && (
                        <span className="px-2 py-0.5 rounded bg-[#073B2F] text-white text-[11px] font-medium">
                          ACTIVE
                        </span>
                      )}
                      <StatusPill status={v.status} />
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/documents/${historyDoc.id}?versionId=${v.id}`}
                        className="text-xs font-medium text-[#073B2F] hover:underline"
                      >
                        Inspect
                      </Link>
                      {v.status === 'FAILED' && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleRetryVersion(historyDoc.id, v.id)
                          }
                          className="px-2.5 py-1 rounded bg-[#073B2F] text-white text-xs font-medium"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[#77837D] mt-1.5">
                    {v.filename} • {formatBytes(v.fileSize)} •{' '}
                    {v.pageCount ?? '—'} pages • {v.chunkCount} chunks
                  </p>
                  {v.unsupportedPages.length > 0 && (
                    <p className="text-xs text-amber-800 mt-1">
                      Scanned/empty pages without OCR: {v.unsupportedPages.join(', ')}
                    </p>
                  )}
                  {v.errorMessage && (
                    <p className="text-xs text-red-700 mt-1">{v.errorMessage}</p>
                  )}
                </div>
              ))}
            </div>

            <div className="px-6 py-4 border-t border-[#E4EAE6] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => handleTriggerReplace(historyDoc.id)}
                className="px-4 py-2 rounded-lg bg-[#073B2F] hover:bg-[#05251E] text-white text-xs font-medium"
              >
                Upload new version
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent deletion confirmation modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white border border-[#E4EAE6] rounded-xl max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-[#172B25]">
              Permanently delete document?
            </h2>
            <p className="mt-2 text-sm text-[#77837D] leading-relaxed">
              This will permanently remove{' '}
              <span className="font-medium text-[#172B25]">
                {deleteTarget.title}
              </span>
              , all stored file versions, extracted text chunks, vector embeddings,
              and linked citations. This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#E4EAE6] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-medium"
              >
                {deleting ? 'Deleting...' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
