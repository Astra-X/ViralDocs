'use client';

import type { DocumentDetailDTO } from '@viraldocs/shared';
import {
  ArrowLeft,
  Download,
  FileText,
  Highlighter,
  Layers,
  MessageSquare,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { PdfCanvasViewer } from '@/components/pdf-canvas-viewer';
import { api, ApiClientError } from '@/lib/api-client';

function highlightExcerptInText(text: string, excerpt: string) {
  if (!excerpt.trim()) return text;
  const probe = excerpt.trim().slice(0, 120);
  const idx = text.toLowerCase().indexOf(probe.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-amber-200 text-[#172B25] px-0.5 rounded">
        {text.slice(idx, idx + probe.length)}
      </mark>
      {text.slice(idx + probe.length)}
    </>
  );
}

function DocumentViewerInner() {
  const { user, loading: authLoading } = useAuth();
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const documentId = params.id;
  const initialVersionId = searchParams.get('versionId') ?? undefined;
  const initialPage = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const citedExcerpt = searchParams.get('excerpt') ?? '';

  const [doc, setDoc] = useState<DocumentDetailDTO | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | undefined>(
    initialVersionId
  );
  const [pageNumber, setPageNumber] = useState<number>(initialPage);
  const [pagesData, setPagesData] = useState<
    Array<{
      pageNumber: number;
      chunks: Array<{
        id: string;
        chunkIndex: number;
        content: string;
        isTable: boolean;
      }>;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDocumentAndPages = useCallback(
    async (verId?: string) => {
      setLoading(true);
      setError(null);
      try {
        const detail = await api.documents.get(documentId);
        setDoc(detail);

        const targetVerId =
          verId ??
          detail.currentVersionId ??
          detail.latestVersion?.id ??
          undefined;
        setSelectedVersionId(targetVerId);

        if (targetVerId) {
          const pagesRes = await api.documents.getPages(documentId, targetVerId);
          setPagesData(pagesRes.pages);
        }
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load document.'
        );
      } finally {
        setLoading(false);
      }
    },
    [documentId]
  );

  useEffect(() => {
    if (authLoading || !user) return;
    void loadDocumentAndPages(initialVersionId);
  }, [authLoading, user, loadDocumentAndPages, initialVersionId]);

  const activeVersion = useMemo(() => {
    if (!doc) return null;
    return (
      doc.versions.find((v) => v.id === selectedVersionId) ??
      doc.activeVersion ??
      doc.latestVersion
    );
  }, [doc, selectedVersionId]);

  const currentPageChunks = useMemo(() => {
    return (
      pagesData.find((p) => p.pageNumber === pageNumber)?.chunks ?? []
    );
  }, [pagesData, pageNumber]);

  const handleVersionChange = async (newVerId: string) => {
    setSelectedVersionId(newVerId);
    setPageNumber(1);
    try {
      const pagesRes = await api.documents.getPages(documentId, newVerId);
      setPagesData(pagesRes.pages);
    } catch {
      setPagesData([]);
    }
  };

  const handleAskAboutDoc = async () => {
    if (!doc) return;
    const conv = await api.conversations.create({
      title: `Q&A: ${doc.title}`,
      documentIds: [doc.id],
    });
    router.push(`/chat?id=${conv.id}`);
  };

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-6 py-6">
        {/* Top bar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-[#E4EAE6]">
          <div className="flex items-start gap-3">
            <Link
              href="/documents"
              className="mt-1 p-1.5 rounded-lg border border-[#E4EAE6] bg-white hover:border-[#073B2F]"
              aria-label="Back to documents"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">
                {doc?.title ?? 'Document Viewer'}
              </h1>
              {activeVersion && (
                <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-[#77837D]">
                  <span>{activeVersion.filename}</span>
                  <span>•</span>
                  <span
                    className={`px-2 py-0.5 rounded font-medium ${
                      activeVersion.isActive
                        ? 'bg-[#EBF2EE] text-[#073B2F]'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    v{activeVersion.versionNumber}{' '}
                    {activeVersion.isActive ? '(Active)' : '(Inactive)'}
                  </span>
                  <span>•</span>
                  <span>{activeVersion.status}</span>
                </div>
              )}
            </div>
          </div>

          {doc && activeVersion && (
            <div className="flex flex-wrap items-center gap-2.5">
              {doc.versions.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <Layers className="h-4 w-4 text-[#77837D]" />
                  <select
                    value={activeVersion.id}
                    onChange={(e) => void handleVersionChange(e.target.value)}
                    aria-label="Select document version"
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#E4EAE6] text-xs font-medium"
                  >
                    {doc.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        v{v.versionNumber} {v.isActive ? '(Active)' : `(${v.status})`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <a
                href={api.documents.getFileUrl(doc.id, {
                  versionId: activeVersion.id,
                  download: true,
                })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#E4EAE6] hover:border-[#073B2F] text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" />
                Download original
              </a>

              <button
                type="button"
                onClick={() => void handleAskAboutDoc()}
                disabled={!doc.activeVersion}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#073B2F] hover:bg-[#05251E] disabled:opacity-50 text-white text-xs font-medium"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Ask AI
              </button>
            </div>
          )}
        </div>

        {/* Cited Passage Banner */}
        {citedExcerpt && (
          <div className="mt-4 p-4 rounded-xl bg-[#EBF2EE] border border-[#C6D9CE] flex items-start gap-3">
            <Highlighter className="h-4 w-4 text-[#073B2F] shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-semibold text-[#073B2F]">
                Cited Supporting Passage (Page {initialPage}
                {activeVersion ? `, v${activeVersion.versionNumber}` : ''})
              </p>
              <p className="mt-1 text-[#172B25] leading-relaxed">
                &ldquo;{citedExcerpt}&rdquo;
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-6 p-10 text-center text-sm text-[#77837D] bg-white border border-[#E4EAE6] rounded-xl">
            Loading document...
          </div>
        ) : doc && activeVersion ? (
          <div className="mt-6 grid lg:grid-cols-12 gap-6 items-start">
            {/* Primary Preview (PDF Canvas or DOCX Structured Preview) */}
            <div className="lg:col-span-7">
              {activeVersion.mimeType === 'application/pdf' ? (
                <PdfCanvasViewer
                  fileUrl={api.documents.getFileUrl(doc.id, {
                    versionId: activeVersion.id,
                  })}
                  pageNumber={pageNumber}
                  onPageChange={setPageNumber}
                  highlightExcerpt={citedExcerpt}
                />
              ) : (
                <div className="bg-white border border-[#E4EAE6] rounded-xl p-6">
                  <div className="flex items-center justify-between pb-4 border-b border-[#E4EAE6]">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <FileText className="h-4 w-4 text-[#073B2F]" />
                      DOCX Structured Page View
                    </div>
                    {pagesData.length > 1 && (
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          disabled={pageNumber <= 1}
                          onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                          className="px-2.5 py-1 rounded border border-[#E4EAE6] disabled:opacity-40"
                        >
                          Prev
                        </button>
                        <span>
                          Section {pageNumber} / {pagesData.length}
                        </span>
                        <button
                          type="button"
                          disabled={pageNumber >= pagesData.length}
                          onClick={() =>
                            setPageNumber((p) => Math.min(pagesData.length, p + 1))
                          }
                          className="px-2.5 py-1 rounded border border-[#E4EAE6] disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="mt-4 space-y-4">
                    {currentPageChunks.length === 0 ? (
                      <p className="text-sm text-[#77837D]">
                        No extracted passages available for this section.
                      </p>
                    ) : (
                      currentPageChunks.map((c) => (
                        <div
                          key={c.id}
                          className={`p-4 rounded-lg border text-sm leading-relaxed whitespace-pre-wrap ${
                            c.isTable
                              ? 'bg-[#F7F9F7] border-[#D7E2DC] font-mono text-xs'
                              : 'bg-white border-[#E4EAE6]'
                          }`}
                        >
                          {highlightExcerptInText(c.content, citedExcerpt)}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Extracted Page Passages & Verification Inspector */}
            <div className="lg:col-span-5 bg-white border border-[#E4EAE6] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E4EAE6] bg-[#F7F9F7] flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#77837D]">
                  Extracted Text & Tables — Page {pageNumber}
                </h2>
                {pagesData.length > 0 && (
                  <select
                    value={pageNumber}
                    onChange={(e) => setPageNumber(Number(e.target.value))}
                    aria-label="Jump to extracted page"
                    className="px-2 py-1 rounded border border-[#E4EAE6] bg-white text-xs"
                  >
                    {pagesData.map((p) => (
                      <option key={p.pageNumber} value={p.pageNumber}>
                        Page {p.pageNumber}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto">
                {currentPageChunks.length === 0 ? (
                  <p className="text-xs text-[#77837D]">
                    {activeVersion.status === 'READY'
                      ? 'No indexed text chunks on this page.'
                      : `Document version status is ${activeVersion.status}.`}
                  </p>
                ) : (
                  currentPageChunks.map((chunk) => (
                    <div
                      key={chunk.id}
                      className="p-3.5 rounded-lg border border-[#E4EAE6] bg-[#F7F9F7]/50"
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#77837D] mb-1.5">
                        <span>Chunk #{chunk.chunkIndex + 1}</span>
                        {chunk.isTable && (
                          <span className="px-1.5 py-0.5 rounded bg-[#EBF2EE] text-[#073B2F] font-medium">
                            Table
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-xs leading-relaxed whitespace-pre-wrap ${
                          chunk.isTable ? 'font-mono' : ''
                        }`}
                      >
                        {highlightExcerptInText(chunk.content, citedExcerpt)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function DocumentViewerPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F9F7] text-sm text-[#77837D]">
          Loading viewer...
        </div>
      }
    >
      <DocumentViewerInner />
    </Suspense>
  );
}
