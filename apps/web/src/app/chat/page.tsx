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
  ExternalLink,
  FileText,
  Filter,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  Trash2,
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
import { api, ApiClientError } from '@/lib/api-client';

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

  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [streamStage, setStreamStage] = useState<string | null>(null);
  const [streamingAnswer, setStreamingAnswer] = useState<string>('');
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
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

  const activeCitations: CitationDTO[] = useMemo(() => {
    if (selectedMessageId) {
      const found = messages.find((m) => m.id === selectedMessageId);
      if (found) return found.citations;
    }
    const last = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.citations.length > 0);
    return last?.citations ?? [];
  }, [messages, selectedMessageId]);

  return (
    <AppShell>
      <div className="h-[calc(100vh-3.5rem)] md:h-screen flex overflow-hidden">
        {/* Conversation Sidebar */}
        <aside className="hidden lg:flex w-64 flex-col border-r border-[#E4EAE6] bg-white">
          <div className="p-4 border-b border-[#E4EAE6]">
            <button
              type="button"
              onClick={() => void handleNewConversation()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#073B2F] hover:bg-[#05251E] text-white text-xs font-medium transition-colors"
            >
              <MessageSquarePlus className="h-4 w-4" />
              New conversation
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {conversations.length === 0 ? (
              <p className="px-3 py-4 text-xs text-[#77837D]">
                No conversations yet.
              </p>
            ) : (
              conversations.map((conv) => {
                const isActive = conv.id === activeConvId;
                return (
                  <div
                    key={conv.id}
                    className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#EBF2EE] text-[#073B2F] font-medium'
                        : 'text-[#172B25] hover:bg-[#F7F9F7]'
                    }`}
                    onClick={() => void handleSelectConversation(conv.id)}
                  >
                    <span className="truncate">{conv.title}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteConversation(conv.id);
                      }}
                      title="Delete conversation"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-white text-[#77837D] hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Main Chat Thread */}
        <section className="flex-1 flex flex-col min-w-0 bg-[#F7F9F7]">
          {/* Header */}
          <div className="px-5 py-3.5 bg-white border-b border-[#E4EAE6] flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-sm font-semibold truncate">{activeTitle}</h1>
              <p className="text-[11px] text-[#77837D]">
                {scopedDocIds.length === 0
                  ? `Searching all ${readyDocs.length} active document(s)`
                  : `Scoped to ${scopedDocIds.length} selected document(s)`}
              </p>
            </div>

            <div className="flex items-center gap-2 relative">
              <button
                type="button"
                onClick={() => void handleNewConversation()}
                className="lg:hidden px-3 py-1.5 rounded-lg bg-[#073B2F] text-white text-xs font-medium"
              >
                New chat
              </button>
              <button
                type="button"
                onClick={() => setShowDocPicker((s) => !s)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E4EAE6] hover:border-[#073B2F] text-xs font-medium"
              >
                <Filter className="h-3.5 w-3.5" />
                Scope documents
              </button>

              {showDocPicker && (
                <div className="absolute right-0 top-10 z-30 w-72 bg-white border border-[#E4EAE6] rounded-xl shadow-lg p-3">
                  <div className="flex items-center justify-between pb-2 border-b border-[#E4EAE6]">
                    <span className="text-xs font-semibold">
                      Search scope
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
                      className="text-[11px] text-[#073B2F] hover:underline"
                    >
                      All active
                    </button>
                  </div>
                  <div className="mt-2 max-h-56 overflow-y-auto space-y-1">
                    {readyDocs.length === 0 ? (
                      <p className="text-xs text-[#77837D] py-2">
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
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#F7F9F7] text-left text-xs"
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
          <div className="flex-1 overflow-y-auto px-5 py-6 space-y-5">
            {messages.length === 0 && !pendingQuestion && !streamingAnswer && (
              <div className="max-w-lg mx-auto text-center mt-12 bg-white border border-[#E4EAE6] rounded-xl p-8">
                <BookOpen className="h-7 w-7 text-[#073B2F] mx-auto mb-3" />
                <h2 className="text-base font-semibold">
                  Ask a grounded question
                </h2>
                <p className="mt-2 text-xs text-[#77837D] leading-relaxed">
                  ViralDocs retrieves relevant passages exclusively from your
                  active document versions, checks citations against the database,
                  and refuses to guess when evidence is absent.
                </p>
                {readyDocs.length === 0 && (
                  <Link
                    href="/documents"
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#073B2F] text-white text-xs font-medium"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Upload your first document
                  </Link>
                )}
              </div>
            )}

            {messages.map((msg) => (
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
                    }
                  }}
                  className={`max-w-2xl rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#073B2F] text-white'
                      : 'bg-white border border-[#E4EAE6] text-[#172B25]'
                  }`}
                >
                  {msg.abstained && (
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 px-2.5 py-1 rounded">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      Insufficient evidence — abstained instead of guessing
                    </div>
                  )}
                  <p className="whitespace-pre-wrap">{msg.content}</p>

                  {msg.citations.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-[#E4EAE6] flex flex-wrap gap-1.5">
                      {msg.citations.map((c) => (
                        <Link
                          key={c.id}
                          href={`/documents/${c.documentId}?versionId=${c.documentVersionId}&page=${c.pageNumber}&excerpt=${encodeURIComponent(c.excerpt.slice(0, 160))}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EBF2EE] hover:bg-[#DCE9E2] text-[#073B2F] text-[11px] font-medium transition-colors"
                        >
                          <span>[{c.citationIndex}]</span>
                          <span className="truncate max-w-[140px]">
                            {c.documentTitle}
                          </span>
                          <span>p.{c.pageNumber}</span>
                          <span className="opacity-70">v{c.versionNumber}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {pendingQuestion && (
              <div className="flex justify-end">
                <div className="max-w-2xl rounded-xl px-4 py-3 text-sm bg-[#073B2F] text-white">
                  {pendingQuestion}
                </div>
              </div>
            )}

            {(streamStage || streamingAnswer) && (
              <div className="flex justify-start">
                <div className="max-w-2xl rounded-xl px-4 py-3 text-sm bg-white border border-[#E4EAE6] text-[#172B25]">
                  {streamingAnswer ? (
                    <p className="whitespace-pre-wrap">{streamingAnswer}</p>
                  ) : (
                    <span className="text-xs text-[#77837D] flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-[#073B2F] animate-ping" />
                      {streamStage === 'retrieving'
                        ? 'Retrieving matching evidence...'
                        : streamStage === 'validating'
                          ? 'Verifying citations...'
                          : 'Generating grounded answer...'}
                    </span>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={handleSend}
            className="p-4 bg-white border-t border-[#E4EAE6]"
          >
            <div className="max-w-3xl mx-auto flex items-center gap-2.5">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question grounded in your documents..."
                disabled={sending}
                className="flex-1 px-4 py-2.5 rounded-lg border border-[#E4EAE6] text-sm focus:outline-none focus:border-[#073B2F]"
              />
              <button
                type="submit"
                disabled={sending || !question.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#073B2F] hover:bg-[#05251E] disabled:opacity-50 text-white text-sm font-medium transition-colors"
              >
                <Send className="h-4 w-4" />
                Ask
              </button>
            </div>
          </form>
        </section>

        {/* Source Verification Side Panel */}
        <aside className="hidden xl:flex w-80 flex-col border-l border-[#E4EAE6] bg-white">
          <div className="px-4 py-3.5 border-b border-[#E4EAE6]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#77837D]">
              Source Verification
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {activeCitations.length === 0 ? (
              <p className="text-xs text-[#77837D] leading-relaxed">
                Verified source citations for the selected answer will appear here
                with exact page numbers, document versions, and supporting excerpts.
              </p>
            ) : (
              activeCitations.map((c) => (
                <div
                  key={c.id}
                  className="p-3.5 rounded-xl border border-[#E4EAE6] bg-[#F7F9F7]/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-[#073B2F] text-white text-[11px] font-semibold">
                      [{c.citationIndex}]
                    </span>
                    <span className="text-[11px] text-[#77837D]">
                      Score: {(c.similarityScore * 100).toFixed(0)}%
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-[#172B25] truncate">
                    {c.documentTitle}
                  </p>
                  <p className="text-[11px] text-[#77837D]">
                    Page {c.pageNumber} • Version v{c.versionNumber}
                  </p>
                  <blockquote className="mt-2 p-2.5 rounded bg-white border border-[#E4EAE6] text-xs text-[#172B25] leading-relaxed">
                    &ldquo;{c.excerpt}&rdquo;
                  </blockquote>
                  <Link
                    href={`/documents/${c.documentId}?versionId=${c.documentVersionId}&page=${c.pageNumber}&excerpt=${encodeURIComponent(c.excerpt.slice(0, 160))}`}
                    className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#073B2F] hover:underline"
                  >
                    Open page {c.pageNumber}
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </AppShell>
  );
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F7F9F7] text-sm text-[#77837D]">
          Loading chat workspace...
        </div>
      }
    >
      <ChatWorkspaceInner />
    </Suspense>
  );
}
