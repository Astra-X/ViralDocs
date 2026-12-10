'use client';

import type { DocumentDetailDTO } from '@viraldocs/shared';
import {
  ArrowLeft,
  Download,
  FileText,
  Highlighter,
  Layers,
  MessageSquare,
  ShieldCheck,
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
      <mark className="bg-amber-200/90 text-[#13251F] px-1 rounded">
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
      {/* Top Document Inspector Bar */}
      <header className="bg-white border-b border-[#DCE4DF]">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <Link
              href="/documents"
              className="mt-0.5 p-2 rounded-xl border border-[#DCE4DF] bg-[#F8FAF9] hover:border-[#073B2F] text-[#13251F] transition-colors"
              aria-label="Back to documents"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#0E6B53]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Source Inspector
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-[#13251F] mt-0.5">
                {doc?.title ?? 'Document Viewer'}
              </h1>
              {activeVersion && (
                <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-[#5F716A]">
                  <span>{activeVersion.filename}</span>
                  <span>•</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold ${
                      activeVersion.isActive
                        ? 'bg-[#E8F1EC] text-[#073B2F]'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    v{activeVersion.versionNumber}{' '}
                    {activeVersion.isActive ? '(Active)' : '(Inactive)'}
                  </span>
                  <span>•</span>
                  <span className="font-medium">{activeVersion.status}</span>
                </div>
              )}
            </div>
          </div>

          {doc && activeVersion && (
            <div className="flex flex-wrap items-center gap-2.5">
              {doc.versions.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <Layers className="h-4 w-4 text-[#5F716A]" />
                  <select
                    value={activeVersion.id}
                    onChange={(e) => void handleVersionChange(e.target.value)}
                    aria-label="Select document version"
                    className="px-3 py-2 rounded-xl bg-white border border-[#DCE4DF] text-xs font-semibold text-[#13251F]"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#DCE4DF] hover:border-[#073B2F] text-xs font-semibold text-[#13251F] transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Download original
              </a>

              <button
                type="button"
                onClick={() => void handleAskAboutDoc()}
                disabled={!doc.activeVersion}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073B2F] hover:bg-[#052920] disabled:opacity-50 text-white text-xs font-semibold transition-colors shadow-sm"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Ask AI
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-5">
        {/* Cited Passage Banner */}
        {citedExcerpt && (
          <div className="p-4 rounded-2xl bg-[#E8F1EC] border border-[#BFD6C9] flex items-start gap-3">
            <div className="h-8 w-8 rounded-xl bg-[#073B2F] text-white flex items-center justify-center shrink-0">
              <Highlighter className="h-4 w-4" />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-[#073B2F]">
                Cited Supporting Passage (Page {initialPage}
                {activeVersion ? `, v${activeVersion.versionNumber}` : ''})
              </p>
              <p className="mt-1 text-[#13251F] leading-relaxed">
                &ldquo;{citedExcerpt}&rdquo;
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {loading ? (
          <div className="portal-card p-12 text-center text-sm text-[#5F716A]">
            Loading document and extracted passages...
          </div>
        ) : doc && activeVersion ? (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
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
                <div className="portal-card p-6">
                  <div className="flex items-center justify-between pb-4 border-b border-[#DCE4DF]">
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
                          className="px-2.5 py-1 rounded-lg border border-[#DCE4DF] disabled:opacity-40"
                        >
                          Prev
                        </button>
                        <span className="font-medium">
                          Section {pageNumber} / {pagesData.length}
                        </span>
                        <button
                          type="button"
                          disabled={pageNumber >= pagesData.length}
                          onClick={() =>
                            setPageNumber((p) => Math.min(pagesData.length, p + 1))
                          }
                          className="px-2.5 py-1 rounded-lg border border-[#DCE4DF] disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="mt-4 space-y-4">
                    {currentPageChunks.length === 0 ? (
                      <p className="text-sm text-[#5F716A]">
                        No extracted passages available for this section.
                      </p>
                    ) : (
                      currentPageChunks.map((c) => (
                        <div
                          key={c.id}
                          className={`p-4 rounded-xl border text-sm leading-relaxed whitespace-pre-wrap ${
                            c.isTable
                              ? 'bg-[#F8FAF9] border-[#CEDAD3] font-mono text-xs'
                              : 'bg-white border-[#DCE4DF]'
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
            <div className="lg:col-span-5 portal-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#DCE4DF] bg-[#F8FAF9] flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5F716A]">
                  Extracted Chunks — Page {pageNumber}
                </h2>
                {pagesData.length > 0 && (
                  <select
                    value={pageNumber}
                    onChange={(e) => setPageNumber(Number(e.target.value))}
                    aria-label="Jump to extracted page"
                    className="px-2.5 py-1 rounded-lg border border-[#DCE4DF] bg-white text-xs font-medium"
                  >
                    {pagesData.map((p) => (
                      <option key={p.pageNumber} value={p.pageNumber}>
                        Page {p.pageNumber}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="p-4 space-y-3 max-h-[72vh] overflow-y-auto">
                {currentPageChunks.length === 0 ? (
                  <p className="text-xs text-[#5F716A] p-2">
                    {activeVersion.status === 'READY'
                      ? 'No indexed text chunks on this page.'
                      : `Document version status is ${activeVersion.status}.`}
                  </p>
                ) : (
                  currentPageChunks.map((chunk) => (
                    <div
                      key={chunk.id}
                      className="p-4 rounded-xl border border-[#DCE4DF] bg-[#F8FAF9]"
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#5F716A] mb-2">
                        <span className="font-semibold text-[#13251F]">
                          Chunk #{chunk.chunkIndex + 1}
                        </span>
                        {chunk.isTable && (
                          <span className="px-2 py-0.5 rounded-full bg-[#E8F1EC] text-[#073B2F] font-semibold">
                            Table
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-xs leading-relaxed whitespace-pre-wrap text-[#13251F] ${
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
        <div className="min-h-screen flex items-center justify-center bg-[#F4F7F5] text-sm text-[#5F716A]">
          Loading source inspector...
        </div>
      }
    >
      <DocumentViewerInner />
    </Suspense>
  );
}
