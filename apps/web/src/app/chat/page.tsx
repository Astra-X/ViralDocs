'use client';

import type {
  CitationDTO,
  ConversationDTO,
  DocumentDTO,
  MessageDTO,
} from '@viraldocs/shared';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  History,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { PdfCanvasViewer } from '@/components/pdf-canvas-viewer';
import { api, ApiClientError } from '@/lib/api-client';

type PreviewTab = 'page' | 'text';

interface PageChunk {
  id: string;
  chunkIndex: number;
  content: string;
  isTable: boolean;
}

interface DocumentPageItem {
  pageNumber: number;
  chunks: PageChunk[];
}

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

function ChatWorkspaceInner() {
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const urlConvId = searchParams.get('id');

  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(urlConvId);
  const [activeTitle, setActiveTitle] = useState<string>('New conversation');
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [scopedDocIds, setScopedDocIds] = useState<string[]>([]);
  const [readyDocs, setReadyDocs] = useState<DocumentDTO[]>([]);
  const [showDocPicker, setShowDocPicker] = useState(false);
  const [showMobileThreads, setShowMobileThreads] = useState(false);
  const [showMobilePreview, setShowMobilePreview] = useState(false);

  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [streamStage, setStreamStage] = useState<string | null>(null);
  const [streamingAnswer, setStreamingAnswer] = useState<string>('');
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [selectedCitationId, setSelectedCitationId] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('page');
  const [previewPage, setPreviewPage] = useState<number>(1);
  const [previewPagesData, setPreviewPagesData] = useState<DocumentPageItem[]>([]);
  const [loadingPreviewPages, setLoadingPreviewPages] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadSidebarAndDocs = useCallback(async () => {
    const [convRes, docsRes] = await Promise.all([
      api.conversations.list(1, 50),
      api.documents.list({ page: 1, pageSize: 100, status: 'READY' }),
    ]);
    setConversations(convRes.items);
    setReadyDocs(docsRes.items.filter((d) => d.activeVersion !== null));
    return convRes.items;
  }, []);

  const loadConversation = useCallback(async (id: string) => {
    setError(null);
    const detail = await api.conversations.get(id);
    setActiveConvId(detail.id);
    setActiveTitle(detail.title);
    setScopedDocIds(detail.documentIds);
    setMessages(detail.messages);
    const lastCited = [...detail.messages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.citations.length > 0);
    setSelectedMessageId(lastCited?.id ?? null);
    setSelectedCitationId(lastCited?.citations[0]?.id ?? null);
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    async function init() {
      try {
        const list = await loadSidebarAndDocs();
        if (urlConvId) {
          await loadConversation(urlConvId);
        } else if (list.length > 0) {
          await loadConversation(list[0].id);
        }
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load chat workspace.'
        );
      }
    }
    void init();
  }, [authLoading, user, urlConvId, loadSidebarAndDocs, loadConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingAnswer, pendingQuestion]);

  const handleNewConversation = async () => {
    setError(null);
    try {
      const created = await api.conversations.create({});
      setConversations((prev) => [created, ...prev]);
      setActiveConvId(created.id);
      setActiveTitle(created.title);
      setScopedDocIds([]);
      setMessages([]);
      setSelectedMessageId(null);
      setSelectedCitationId(null);
      setShowMobileThreads(false);
      router.replace(`/chat?id=${created.id}`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to create conversation.'
      );
    }
  };

  const handleSelectConversation = async (id: string) => {
    setShowMobileThreads(false);
    router.replace(`/chat?id=${id}`);
    await loadConversation(id);
  };

  const handleDeleteConversation = async (id: string) => {
    setError(null);
    try {
      await api.conversations.delete(id);
      const remaining = conversations.filter((c) => c.id !== id);
      setConversations(remaining);
      if (activeConvId === id) {
        if (remaining.length > 0) {
          await handleSelectConversation(remaining[0].id);
        } else {
          setActiveConvId(null);
          setMessages([]);
          setSelectedMessageId(null);
          setSelectedCitationId(null);
          router.replace('/chat');
        }
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to delete conversation.'
      );
    }
  };

  const handleToggleDocScope = async (docId: string) => {
    const next = scopedDocIds.includes(docId)
      ? scopedDocIds.filter((id) => id !== docId)
      : [...scopedDocIds, docId];
    setScopedDocIds(next);

    if (activeConvId) {
      try {
        await api.conversations.update(activeConvId, { documentIds: next });
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConvId ? { ...c, documentIds: next } : c
          )
        );
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to update document filter.'
        );
      }
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    setPendingQuestion(trimmed);
    setStreamingAnswer('');
    setStreamStage('retrieving');
    setQuestion('');

    try {
      let targetConvId = activeConvId;
      if (!targetConvId) {
        const created = await api.conversations.create({
          documentIds: scopedDocIds,
        });
        targetConvId = created.id;
        setActiveConvId(created.id);
        setConversations((prev) => [created, ...prev]);
        router.replace(`/chat?id=${created.id}`);
      }

      await api.conversations.streamMessage(
        targetConvId,
        { content: trimmed, documentIds: scopedDocIds },
        {
          onStatus: (stage) => setStreamStage(stage),
          onUserMessage: (userMsg, title) => {
            setPendingQuestion(null);
            setActiveTitle(title);
            setMessages((prev) => [...prev, userMsg]);
            setConversations((prev) =>
              prev.map((c) =>
                c.id === targetConvId ? { ...c, title } : c
              )
            );
          },
          onDelta: (delta) => {
            setStreamingAnswer((prev) => prev + delta);
          },
          onDone: (assistantMsg, title) => {
            setStreamingAnswer('');
            setStreamStage(null);
            setActiveTitle(title);
            setMessages((prev) => [...prev, assistantMsg]);
            if (assistantMsg.citations.length > 0) {
              setSelectedMessageId(assistantMsg.id);
              setSelectedCitationId(assistantMsg.citations[0].id);
            }
            void loadSidebarAndDocs();
          },
        }
      );
    } catch (err) {
      setPendingQuestion(null);
      setStreamingAnswer('');
      setStreamStage(null);
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to generate answer.'
      );
    } finally {
      setSending(false);
    }
  };

  const activeMessageForCitations = useMemo(() => {
    if (selectedMessageId) {
      const found = messages.find((m) => m.id === selectedMessageId);
      if (found && found.citations.length > 0) return found;
    }
    return (
      [...messages]
        .reverse()
        .find((m) => m.role === 'assistant' && m.citations.length > 0) ?? null
    );
  }, [messages, selectedMessageId]);

  const activeCitations: CitationDTO[] = useMemo(
    () => activeMessageForCitations?.citations ?? [],
    [activeMessageForCitations]
  );

  const activeCitation: CitationDTO | null = useMemo(() => {
    if (activeCitations.length === 0) return null;
    return (
      activeCitations.find((c) => c.id === selectedCitationId) ??
      activeCitations[0]
    );
  }, [activeCitations, selectedCitationId]);

  const activeCitationMimeType = useMemo(() => {
    if (!activeCitation) return null;
    const matchedDoc = readyDocs.find((d) => d.id === activeCitation.documentId);
    return (
      matchedDoc?.activeVersion?.mimeType ??
      matchedDoc?.latestVersion?.mimeType ??
      'application/pdf'
    );
  }, [activeCitation, readyDocs]);

  const isActiveCitationPdf = activeCitationMimeType === 'application/pdf';

  useEffect(() => {
    if (!activeCitation) {
      setPreviewPagesData([]);
      return;
    }

    setPreviewPage(activeCitation.pageNumber);
    if (!isActiveCitationPdf) {
      setPreviewTab('text');
    }

    let cancelled = false;
    async function loadChunks() {
      if (!activeCitation) return;
      setLoadingPreviewPages(true);
      try {
        const res = await api.documents.getPages(
          activeCitation.documentId,
          activeCitation.documentVersionId
        );
        if (!cancelled) {
          setPreviewPagesData(res.pages);
        }
      } catch {
        if (!cancelled) {
          setPreviewPagesData([]);
        }
      } finally {
        if (!cancelled) {
          setLoadingPreviewPages(false);
        }
      }
    }

    void loadChunks();
    return () => {
      cancelled = true;
    };
  }, [activeCitation, isActiveCitationPdf]);

  const currentPreviewPageChunks = useMemo(() => {
    return (
      previewPagesData.find((p) => p.pageNumber === previewPage)?.chunks ?? []
    );
  }, [previewPagesData, previewPage]);

  const handleSelectReference = (messageId: string, citationId: string) => {
    setSelectedMessageId(messageId);
    setSelectedCitationId(citationId);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setShowMobilePreview(true);
    }
  };

  const renderThreadsList = () => (
    <>
      <div className="p-4 border-b border-[#DCE4DF]">
        <button
          type="button"
          onClick={() => void handleNewConversation()}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#073B2F] hover:bg-[#052920] text-white text-xs font-semibold transition-colors shadow-sm"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New conversation
        </button>
      </div>
      <div className="px-4 pt-3.5 pb-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5F716A]">
          Conversations ({conversations.length})
        </p>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {conversations.length === 0 ? (
          <p className="px-3 py-4 text-xs text-[#5F716A]">
            No conversations yet.
          </p>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeConvId;
            return (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#E8F1EC] text-[#073B2F] font-semibold'
                    : 'text-[#13251F] hover:bg-[#F4F7F5]'
                }`}
                onClick={() => void handleSelectConversation(conv.id)}
              >
                <span className="truncate leading-snug">{conv.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteConversation(conv.id);
                  }}
                  title="Delete conversation"
                  className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-white text-[#5F716A] hover:text-red-700 transition-opacity shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </>
  );

  const renderReferencePreview = () => {
    if (!activeCitation) {
      return (
        <div className="flex-1 p-6 flex items-center justify-center">
          <div className="p-6 rounded-2xl bg-[#F8FAF9] border border-dashed border-[#CFD9D3] text-center max-w-xs">
            <div className="h-11 w-11 rounded-2xl bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center mx-auto mb-3.5">
              <Eye className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-[#13251F]">
              Live Reference Preview
            </p>
            <p className="mt-2 text-xs text-[#5F716A] leading-relaxed">
              Ask a question or click any citation pill like{' '}
              <span className="font-semibold text-[#073B2F]">[1]</span> to
              inspect the exact source page and highlighted excerpt right here.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col min-h-0">
        {/* Citation Selector & Metadata */}
        <div className="p-4 border-b border-[#DCE4DF] bg-[#F8FAF9] space-y-3 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {activeCitations.map((c) => {
              const selected = c.id === activeCitation.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCitationId(c.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    selected
                      ? 'bg-[#073B2F] text-white border-[#073B2F] shadow-sm'
                      : 'bg-white text-[#13251F] border-[#DCE4DF] hover:border-[#073B2F]'
                  }`}
                >
                  <span>[{c.citationIndex}]</span>
                  <span className="max-w-[120px] truncate">{c.documentTitle}</span>
                  <span className={selected ? 'text-[#CBE0D9]' : 'text-[#5F716A]'}>
                    p.{c.pageNumber}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="p-3.5 rounded-xl bg-white border border-[#DCE4DF] space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#13251F] truncate">
                  {activeCitation.documentTitle}
                </p>
                <p className="text-xs text-[#5F716A] mt-0.5">
                  Page {activeCitation.pageNumber} • v
                  {activeCitation.versionNumber} •{' '}
                  <span className="font-mono font-semibold text-[#0E6B53]">
                    {(activeCitation.similarityScore * 100).toFixed(0)}% match
                  </span>
                </p>
              </div>
              <Link
                href={`/documents/${activeCitation.documentId}?versionId=${activeCitation.documentVersionId}&page=${activeCitation.pageNumber}&excerpt=${encodeURIComponent(activeCitation.excerpt.slice(0, 160))}`}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E8F1EC] hover:bg-[#D5E6DD] text-[#073B2F] text-xs font-semibold transition-colors"
              >
                Full view
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>

            <blockquote className="p-3 rounded-lg bg-[#F8FAF9] border-l-2 border-[#073B2F] text-xs text-[#13251F] leading-relaxed line-clamp-4">
              &ldquo;{activeCitation.excerpt}&rdquo;
            </blockquote>
          </div>

          {/* Preview Mode Toggle */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-[#E8EEEA] p-1">
              {isActiveCitationPdf && (
                <button
                  type="button"
                  onClick={() => setPreviewTab('page')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    previewTab === 'page'
                      ? 'bg-white text-[#073B2F] shadow-sm'
                      : 'text-[#5F716A] hover:text-[#13251F]'
                  }`}
                >
                  Page Preview
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewTab('text')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  previewTab === 'text' || !isActiveCitationPdf
                    ? 'bg-white text-[#073B2F] shadow-sm'
                    : 'text-[#5F716A] hover:text-[#13251F]'
                }`}
              >
                Extracted Text
              </button>
            </div>

            {previewPagesData.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-[#5F716A]">
                <span>Page</span>
                <select
                  value={previewPage}
                  onChange={(e) => setPreviewPage(Number(e.target.value))}
                  aria-label="Jump to preview page"
                  className="px-2.5 py-1.5 rounded-lg border border-[#DCE4DF] bg-white text-xs font-semibold text-[#13251F]"
                >
                  {previewPagesData.map((p) => (
                    <option key={p.pageNumber} value={p.pageNumber}>
                      {p.pageNumber}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Live Preview Area */}
        <div className="flex-1 overflow-y-auto p-4 bg-[#F4F7F5]">
          {previewTab === 'page' && isActiveCitationPdf ? (
            <PdfCanvasViewer
              key={`${activeCitation.documentId}:${activeCitation.documentVersionId}`}
              fileUrl={api.documents.getFileUrl(activeCitation.documentId, {
                versionId: activeCitation.documentVersionId,
              })}
              pageNumber={previewPage}
              onPageChange={setPreviewPage}
              highlightExcerpt={activeCitation.excerpt}
              initialScale={0.75}
              compact
            />
          ) : loadingPreviewPages ? (
            <div className="p-6 text-center text-xs text-[#5F716A] portal-card">
              Loading extracted page text...
            </div>
          ) : currentPreviewPageChunks.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#5F716A] portal-card">
              No extracted text chunks available for page {previewPage}.
            </div>
          ) : (
            <div className="space-y-3">
              {currentPreviewPageChunks.map((chunk) => (
                <div
                  key={chunk.id}
                  className="p-4 rounded-xl bg-white border border-[#DCE4DF]"
                >
                  <div className="flex items-center justify-between text-xs text-[#5F716A] mb-2">
                    <span className="font-semibold text-[#13251F]">
                      Page {previewPage} • Chunk #{chunk.chunkIndex + 1}
                    </span>
                    {chunk.isTable && (
                      <span className="px-2 py-0.5 rounded-full bg-[#E8F1EC] text-[#073B2F] text-[11px] font-semibold">
                        Table
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-xs leading-relaxed whitespace-pre-wrap text-[#13251F] ${
                      chunk.isTable ? 'font-mono' : ''
                    }`}
                  >
                    {highlightExcerptInText(chunk.content, activeCitation.excerpt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <AppShell>
      <div className="h-[calc(100vh-3.5rem)] md:h-screen flex overflow-hidden">
        {/* Left Conversation Threads Rail (2xl+) */}
        <aside className="hidden 2xl:flex w-60 flex-col border-r border-[#DCE4DF] bg-white shrink-0">
          {renderThreadsList()}
        </aside>

        {/* Center Analyst Chat Stream */}
        <section className="flex-1 flex flex-col min-w-0 bg-[#F4F7F5]">
          {/* Header Bar */}
          <div className="px-5 py-3.5 bg-white border-b border-[#DCE4DF] flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowMobileThreads(true)}
                className="2xl:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCE4DF] bg-[#F8FAF9] hover:border-[#073B2F] text-xs font-semibold text-[#13251F] shrink-0 transition-colors"
                title="Switch or create conversations"
              >
                <History className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Threads</span>
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#0E6B53] shrink-0" />
                  <h1 className="text-sm font-semibold text-[#13251F] truncate">
                    {activeTitle}
                  </h1>
                </div>
                <p className="text-xs text-[#5F716A] mt-0.5 truncate">
                  {scopedDocIds.length === 0
                    ? `Searching all ${readyDocs.length} active document(s)`
                    : `Scoped to ${scopedDocIds.length} selected document(s)`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 relative shrink-0">
              {activeCitations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowMobilePreview(true)}
                  className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#E8F1EC] text-[#073B2F] text-xs font-semibold"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview ({activeCitations.length})
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowDocPicker((s) => !s)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  scopedDocIds.length > 0
                    ? 'bg-[#E8F1EC] border-[#B8D0C2] text-[#073B2F]'
                    : 'bg-white border-[#DCE4DF] hover:border-[#073B2F] text-[#13251F]'
                }`}
              >
                <Filter className="h-3.5 w-3.5" />
                <span>Scope</span>
                {scopedDocIds.length > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#073B2F] text-white text-[10px] leading-none">
                    {scopedDocIds.length}
                  </span>
                )}
              </button>

              {showDocPicker && (
                <div className="absolute right-0 top-12 z-30 w-80 bg-white border border-[#DCE4DF] rounded-2xl shadow-xl p-4">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E8EEEA]">
                    <span className="text-xs font-semibold text-[#13251F]">
                      Retrieval Document Scope
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setScopedDocIds([]);
                        if (activeConvId) {
                          void api.conversations.update(activeConvId, {
                            documentIds: [],
                          });
                        }
                      }}
                      className="text-xs font-semibold text-[#073B2F] hover:underline"
                    >
                      Use all active
                    </button>
                  </div>
                  <div className="mt-2.5 max-h-60 overflow-y-auto space-y-1">
                    {readyDocs.length === 0 ? (
                      <p className="text-xs text-[#5F716A] py-2">
                        No ready documents yet.
                      </p>
                    ) : (
                      readyDocs.map((doc) => {
                        const checked = scopedDocIds.includes(doc.id);
                        return (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => void handleToggleDocScope(doc.id)}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs transition-colors ${
                              checked
                                ? 'bg-[#E8F1EC] text-[#073B2F] font-semibold'
                                : 'hover:bg-[#F4F7F5] text-[#13251F]'
                            }`}
                          >
                            <span className="truncate">{doc.title}</span>
                            {checked && (
                              <Check className="h-3.5 w-3.5 text-[#073B2F] shrink-0" />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 space-y-6">
            {messages.length === 0 && !pendingQuestion && !streamingAnswer && (
              <div className="max-w-lg mx-auto text-center mt-12 portal-card p-8">
                <div className="h-12 w-12 rounded-2xl bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center mx-auto mb-4">
                  <BookOpen className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-[#13251F]">
                  Ask a grounded question
                </h2>
                <p className="mt-2 text-sm text-[#5F716A] leading-relaxed">
                  ViralDocs retrieves passages exclusively from your active
                  document versions, verifies every citation against stored
                  chunks, and previews the exact source page on the right.
                </p>
                {readyDocs.length === 0 && (
                  <Link
                    href="/documents"
                    className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#073B2F] text-white text-xs font-semibold"
                  >
                    <FileText className="h-4 w-4" />
                    Upload your first document
                  </Link>
                )}
              </div>
            )}

            {messages.map((msg) => {
              const isSelectedMessage =
                msg.role === 'assistant' &&
                msg.id === activeMessageForCitations?.id;
              return (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    onClick={() => {
                      if (msg.role === 'assistant' && msg.citations.length > 0) {
                        setSelectedMessageId(msg.id);
                        setSelectedCitationId(msg.citations[0].id);
                      }
                    }}
                    className={`max-w-2xl rounded-2xl px-5 py-4 text-sm leading-[1.65] transition-all ${
                      msg.role === 'user'
                        ? 'bg-[#073B2F] text-white rounded-br-sm shadow-sm'
                        : `bg-white border text-[#13251F] shadow-sm ${
                            msg.citations.length > 0 ? 'cursor-pointer' : ''
                          } ${
                            isSelectedMessage
                              ? 'border-[#073B2F] ring-2 ring-[#073B2F]/10'
                              : 'border-[#DCE4DF]'
                          }`
                    }`}
                  >
                    {msg.role === 'assistant' && (
                      <div className="mb-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5F716A]">
                          ViralDocs Analyst
                        </span>
                        {msg.abstained ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                            <ShieldAlert className="h-3 w-3 shrink-0" />
                            Partial / Insufficient Evidence
                          </span>
                        ) : msg.citations.length > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E6B53] bg-[#E8F1EC] px-2.5 py-0.5 rounded-full">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            Verified Sources
                          </span>
                        ) : null}
                      </div>
                    )}

                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {msg.citations.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-[#E8EEEA] flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5F716A]">
                          References
                        </span>
                        {msg.citations.map((c) => {
                          const isActivePill =
                            isSelectedMessage && activeCitation?.id === c.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectReference(msg.id, c.id);
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                isActivePill
                                  ? 'bg-[#073B2F] text-white'
                                  : 'bg-[#E8F1EC] hover:bg-[#D5E6DD] text-[#073B2F]'
                              }`}
                            >
                              <span>[{c.citationIndex}]</span>
                              <span className="truncate max-w-[150px]">
                                {c.documentTitle}
                              </span>
                              <span className="opacity-80">p.{c.pageNumber}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {pendingQuestion && (
              <div className="flex justify-end">
                <div className="max-w-2xl rounded-2xl rounded-br-sm px-5 py-4 text-sm leading-[1.65] bg-[#073B2F] text-white shadow-sm">
                  {pendingQuestion}
                </div>
              </div>
            )}

            {(streamStage || streamingAnswer) && (
              <div className="flex justify-start">
                <div className="max-w-2xl rounded-2xl px-5 py-4 text-sm leading-[1.65] bg-white border border-[#DCE4DF] text-[#13251F] shadow-sm">
                  {streamingAnswer ? (
                    <p className="whitespace-pre-wrap">{streamingAnswer}</p>
                  ) : (
                    <span className="text-xs font-medium text-[#5F716A] flex items-center gap-2.5">
                      <span className="h-2 w-2 rounded-full bg-[#073B2F] animate-ping" />
                      {streamStage === 'retrieving'
                        ? 'Retrieving matching evidence...'
                        : streamStage === 'validating'
                          ? 'Verifying citations against database...'
                          : 'Generating grounded answer...'}
                    </span>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="px-5 sm:px-7 py-4 bg-white border-t border-[#DCE4DF] shrink-0"
          >
            <div className="max-w-3xl mx-auto flex items-center gap-3">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question grounded in your documents..."
                disabled={sending}
                className="portal-input py-3 px-4"
              />
              <button
                type="submit"
                disabled={sending || !question.trim()}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#073B2F] hover:bg-[#052920] disabled:opacity-50 text-white text-sm font-semibold transition-colors shadow-sm shrink-0"
              >
                <Send className="h-4 w-4" />
                Ask
              </button>
            </div>
          </form>
        </section>

        {/* Right Reference Preview Pane */}
        <aside className="hidden lg:flex w-[380px] xl:w-[430px] 2xl:w-[460px] flex-col border-l border-[#DCE4DF] bg-white shrink-0">
          <div className="px-5 py-4 border-b border-[#DCE4DF] bg-[#F8FAF9] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#073B2F]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#13251F]">
                Reference Preview
              </h2>
            </div>
            {activeCitations.length > 0 && (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E8F1EC] text-[#073B2F]">
                {activeCitations.length} verified
              </span>
            )}
          </div>

          {renderReferencePreview()}
        </aside>
      </div>

      {/* Threads Drawer (< 2xl) */}
      {showMobileThreads && (
        <div
          className="2xl:hidden fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px] flex justify-start"
          onClick={() => setShowMobileThreads(false)}
        >
          <div
            className="w-72 bg-white h-full flex flex-col border-r border-[#DCE4DF] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-[#DCE4DF] flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#13251F]">
                Saved Threads
              </span>
              <button
                type="button"
                onClick={() => setShowMobileThreads(false)}
                className="p-1.5 rounded-lg hover:bg-[#F4F7F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderThreadsList()}
          </div>
        </div>
      )}

      {/* Reference Preview Drawer (< lg) */}
      {showMobilePreview && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px] flex justify-end"
          onClick={() => setShowMobilePreview(false)}
        >
          <div
            className="w-full max-w-md bg-white h-full flex flex-col border-l border-[#DCE4DF] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#DCE4DF] flex items-center justify-between shrink-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#13251F]">
                Reference Preview
              </span>
              <button
                type="button"
                onClick={() => setShowMobilePreview(false)}
                className="p-1.5 rounded-lg hover:bg-[#F4F7F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderReferencePreview()}
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F4F7F5] text-sm text-[#5F716A]">
          Loading AI analyst workspace...
        </div>
      }
    >
      <ChatWorkspaceInner />
    </Suspense>
  );
}
