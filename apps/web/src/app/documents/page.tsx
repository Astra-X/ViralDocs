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
  ShieldCheck,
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
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E8F1EC] border border-[#CBE0D4] text-[#073B2F] text-[11px] font-semibold">
        <CheckCircle2 className="h-3 w-3 text-[#0E6B53]" />
        READY
      </span>
    );
  }
  if (status === 'FAILED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold">
        <AlertCircle className="h-3 w-3" />
        FAILED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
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
      {/* Portal Page Header */}
      <header className="bg-white border-b border-[#DCE4DF]">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#0E6B53]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Private Vault • {total} Document(s)
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#13251F]">
              Document Library
            </h1>
            <p className="mt-0.5 text-sm text-[#5F716A]">
              Ingest PDF and DOCX files, inspect page extractions, and control active versions.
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
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#073B2F] hover:bg-[#052920] disabled:opacity-60 text-white text-sm font-semibold transition-colors shadow-sm"
            >
              <UploadCloud className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Upload PDF / DOCX'}
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        {/* Dropzone */}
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
          className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
            dragging
              ? 'border-[#073B2F] bg-[#E8F1EC] scale-[0.995]'
              : 'border-[#C6D3CB] bg-white hover:border-[#073B2F] hover:bg-[#F8FAF9]'
          }`}
        >
          <div className="h-11 w-11 rounded-2xl bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center mx-auto mb-3">
            <UploadCloud className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-[#13251F]">
            Drag and drop PDF or DOCX files here, or click to browse
          </p>
          <p className="text-xs text-[#5F716A] mt-1">
            Signature-verified ingestion • Private tenant storage • Up to 25 MB per file
          </p>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-4 rounded-xl bg-[#E8F1EC] border border-[#C1D8CB] text-xs font-medium text-[#073B2F]">
            {notice}
          </div>
        )}

        {/* Filter Toolbar */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-[#5F716A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search documents by title or filename..."
              className="portal-input pl-10"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              aria-label="Filter by processing status"
              className="px-3.5 py-2.5 rounded-xl bg-white border border-[#DCE4DF] text-sm font-medium text-[#13251F] focus:outline-none focus:border-[#073B2F]"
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
              className="p-2.5 rounded-xl bg-white border border-[#DCE4DF] hover:border-[#073B2F] text-[#13251F] transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Document Table */}
        <div className="portal-card overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-sm text-[#5F716A]">
              Loading document library...
            </div>
          ) : docs.length === 0 ? (
            <div className="p-12 text-center">
              <div className="h-12 w-12 rounded-2xl bg-[#F4F7F5] text-[#5F716A] flex items-center justify-center mx-auto mb-3">
                <FileText className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-[#13251F]">
                No documents found
              </p>
              <p className="text-xs text-[#5F716A] mt-1">
                Upload a PDF or DOCX above to begin indexing.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE4DF] bg-[#F8FAF9] text-[11px] font-semibold uppercase tracking-wider text-[#5F716A]">
                    <th className="py-3.5 px-5">Document</th>
                    <th className="py-3.5 px-4">Active Version</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Index Coverage</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEEA] text-sm">
                  {docs.map((doc) => {
                    const active = doc.activeVersion;
                    const latest = doc.latestVersion;
                    const display = active ?? latest;
                    return (
                      <tr
                        key={doc.id}
                        className="hover:bg-[#F8FAF9]/80 transition-colors"
                      >
                        <td className="py-4 px-5 max-w-xs">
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
                                className="px-2.5 py-1.5 text-sm border border-[#073B2F] rounded-lg w-48 focus:outline-none"
                              />
                              <button
                                type="submit"
                                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[#073B2F] text-white"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingId(null)}
                                className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCE4DF]"
                              >
                                Cancel
                              </button>
                            </form>
                          ) : (
                            <div className="flex items-start gap-3">
                              <div className="h-9 w-9 rounded-xl bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center shrink-0 mt-0.5">
                                <FileText className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <Link
                                  href={`/documents/${doc.id}`}
                                  className="font-semibold text-[#13251F] hover:text-[#073B2F] hover:underline block truncate"
                                >
                                  {doc.title}
                                </Link>
                                <p className="text-xs text-[#5F716A] truncate mt-0.5">
                                  {display?.filename} •{' '}
                                  {display ? formatBytes(display.fileSize) : ''}
                                </p>
                                {latest?.status === 'FAILED' && latest.errorMessage && (
                                  <p className="text-[11px] text-red-700 mt-1 line-clamp-2">
                                    v{latest.versionNumber}: {latest.errorMessage}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-4 text-xs">
                          {active ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F4F7F5] border border-[#DCE4DF] font-semibold text-[#13251F]">
                              v{active.versionNumber} active
                            </span>
                          ) : (
                            <span className="text-[#5F716A]">
                              v{latest?.versionNumber ?? 1}
                            </span>
                          )}
                          {doc.versionCount > 1 && (
                            <span className="block text-[11px] text-[#5F716A] mt-1">
                              {doc.versionCount} total versions
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4">
                          <StatusPill status={display?.status ?? 'UPLOADED'} />
                        </td>
                        <td className="py-4 px-4 text-xs text-[#5F716A]">
                          <span className="font-medium text-[#13251F]">
                            {display?.pageCount ?? '—'}
                          </span>{' '}
                          pages •{' '}
                          <span className="font-medium text-[#13251F]">
                            {display?.chunkCount ?? 0}
                          </span>{' '}
                          chunks
                        </td>
                        <td className="py-4 px-5">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              href={`/documents/${doc.id}`}
                              title="Open source viewer"
                              className="p-2 rounded-lg hover:bg-[#E8F1EC] text-[#13251F] hover:text-[#073B2F] transition-colors"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => void handleAskAboutDoc(doc)}
                              disabled={!active}
                              title="Ask AI about this document"
                              className="p-2 rounded-lg hover:bg-[#E8F1EC] disabled:opacity-35 text-[#13251F] hover:text-[#073B2F] transition-colors"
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
                              className="p-2 rounded-lg hover:bg-[#E8F1EC] text-[#13251F] hover:text-[#073B2F] transition-colors"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTriggerReplace(doc.id)}
                              title="Upload replacement version"
                              className="p-2 rounded-lg hover:bg-[#E8F1EC] text-[#13251F] hover:text-[#073B2F] transition-colors"
                            >
                              <UploadCloud className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOpenHistory(doc.id)}
                              title="Version history"
                              className="p-2 rounded-lg hover:bg-[#E8F1EC] text-[#13251F] hover:text-[#073B2F] transition-colors"
                            >
                              <History className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(doc)}
                              title="Permanently delete"
                              className="p-2 rounded-lg hover:bg-red-50 text-[#5F716A] hover:text-red-700 transition-colors"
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
          <div className="flex items-center justify-between text-xs text-[#5F716A]">
            <span>
              Page {page} of {totalPages} ({total} documents)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3.5 py-2 rounded-xl bg-white border border-[#DCE4DF] font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3.5 py-2 rounded-xl bg-white border border-[#DCE4DF] font-medium disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Version History Modal */}
      {historyDoc && (
        <div
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setHistoryDoc(null)}
        >
          <div
            className="portal-card max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#DCE4DF] bg-[#F8FAF9] flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#13251F]">
                  Version History — {historyDoc.title}
                </h2>
                <p className="text-xs text-[#5F716A] mt-0.5">
                  Failed replacements never disrupt the active indexed version.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryDoc(null)}
                className="p-1.5 rounded-lg hover:bg-white border border-transparent hover:border-[#DCE4DF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-3">
              {historyDoc.versions.map((v) => (
                <div
                  key={v.id}
                  className={`p-4 rounded-xl border ${
                    v.isActive
                      ? 'border-[#073B2F] bg-[#F4F7F5]'
                      : 'border-[#DCE4DF] bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">
                        v{v.versionNumber}
                      </span>
                      {v.isActive && (
                        <span className="px-2 py-0.5 rounded-full bg-[#073B2F] text-white text-[10px] font-semibold uppercase tracking-wider">
                          ACTIVE
                        </span>
                      )}
                      <StatusPill status={v.status} />
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Link
                        href={`/documents/${historyDoc.id}?versionId=${v.id}`}
                        className="text-xs font-semibold text-[#073B2F] hover:underline"
                      >
                        Inspect
                      </Link>
                      {v.status === 'FAILED' && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleRetryVersion(historyDoc.id, v.id)
                          }
                          className="px-3 py-1 rounded-lg bg-[#073B2F] text-white text-xs font-semibold"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[#5F716A] mt-2">
                    {v.filename} • {formatBytes(v.fileSize)} •{' '}
                    {v.pageCount ?? '—'} pages • {v.chunkCount} chunks
                  </p>
                  {v.unsupportedPages.length > 0 && (
                    <p className="text-xs text-amber-800 mt-1.5">
                      Scanned/empty pages without OCR: {v.unsupportedPages.join(', ')}
                    </p>
                  )}
                  {v.errorMessage && (
                    <p className="text-xs text-red-700 mt-1.5">{v.errorMessage}</p>
                  )}
                </div>
              ))}
            </div>

            <div className="px-6 py-4 border-t border-[#DCE4DF] bg-[#F8FAF9] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => handleTriggerReplace(historyDoc.id)}
                className="px-4 py-2 rounded-xl bg-[#073B2F] hover:bg-[#052920] text-white text-xs font-semibold"
              >
                Upload new version
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Deletion Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="portal-card max-w-md w-full p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-[#13251F]">
              Permanently delete document?
            </h2>
            <p className="mt-2 text-sm text-[#5F716A] leading-relaxed">
              This will permanently erase{' '}
              <span className="font-semibold text-[#13251F]">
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
                className="px-4 py-2 rounded-xl border border-[#DCE4DF] text-xs font-semibold text-[#13251F]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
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
