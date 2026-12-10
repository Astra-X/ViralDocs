'use client';

import type {
  ConversationDTO,
  DashboardStatsDTO,
  DocumentDTO,
} from '@viraldocs/shared';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  MessageSquare,
  Plus,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { api, ApiClientError } from '@/lib/api-client';

function StatusBadge({ status }: { status: string }) {
  const styles =
    status === 'READY'
      ? 'bg-[#E8F1EC] text-[#073B2F] border-[#CBE0D4]'
      : status === 'FAILED'
        ? 'bg-red-50 text-red-700 border-red-200'
        : 'bg-amber-50 text-amber-800 border-amber-200';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${styles}`}
    >
      {status}
    </span>
  );
}

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [stats, setStats] = useState<DashboardStatsDTO | null>(null);
  const [recentDocs, setRecentDocs] = useState<DocumentDTO[]>([]);
  const [recentConvs, setRecentConvs] = useState<ConversationDTO[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const [statsRes, docsRes, convsRes] = await Promise.all([
        api.documents.stats(),
        api.documents.list({ page: 1, pageSize: 5 }),
        api.conversations.list(1, 5),
      ]);
      setStats(statsRes);
      setRecentDocs(docsRes.items);
      setRecentConvs(convsRes.items);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load dashboard data.'
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadDashboard();
  }, [authLoading, user, loadDashboard]);

  // Poll briefly if any recent document is still ingesting
  useEffect(() => {
    const hasPending = recentDocs.some(
      (d) =>
        d.latestVersion?.status === 'UPLOADED' ||
        d.latestVersion?.status === 'PROCESSING'
    );
    if (!hasPending) return;
    const timer = setInterval(() => {
      void loadDashboard();
    }, 2000);
    return () => clearInterval(timer);
  }, [recentDocs, loadDashboard]);

  const handleQuickUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      await api.documents.upload(file);
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Upload failed.'
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleStartChat = async () => {
    try {
      const conv = await api.conversations.create({});
      router.push(`/chat?id=${conv.id}`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to start conversation.'
      );
    }
  };

  return (
    <AppShell>
      {/* Top Portal Bar */}
      <header className="bg-white border-b border-[#DCE4DF]">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#0E6B53]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Workspace Overview
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#13251F]">
              Welcome back, {user?.name.split(' ')[0]}
            </h1>
            <p className="mt-0.5 text-sm text-[#5F716A]">
              Monitor ingestion health, manage indexed versions, and query your library.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx"
              className="hidden"
              onChange={(e) => void handleQuickUpload(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#073B2F] hover:bg-[#052920] disabled:opacity-60 text-white text-sm font-semibold transition-colors shadow-sm"
            >
              <Upload className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Upload document'}
            </button>
            <button
              type="button"
              onClick={handleStartChat}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#DCE4DF] hover:border-[#073B2F] text-sm font-semibold text-[#13251F] transition-colors"
            >
              <Plus className="h-4 w-4" />
              New AI chat
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="portal-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#5F716A]">
                Total Documents
              </span>
              <div className="h-8 w-8 rounded-lg bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center">
                <FileText className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-[#13251F]">
              {loadingData ? '—' : (stats?.totalDocuments ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-[#5F716A]">
              Private files in tenant vault
            </p>
          </div>

          <div className="portal-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#5F716A]">
                Ready for RAG
              </span>
              <div className="h-8 w-8 rounded-lg bg-[#E8F1EC] text-[#0E6B53] flex items-center justify-center">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-[#13251F]">
              {loadingData ? '—' : (stats?.readyDocuments ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-[#5F716A]">
              Active versions searchable now
            </p>
          </div>

          <div className="portal-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#5F716A]">
                Indexed Chunks
              </span>
              <div className="h-8 w-8 rounded-lg bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center">
                <Layers className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-[#13251F]">
              {loadingData ? '—' : (stats?.totalChunks ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-[#5F716A]">
              Vector &amp; full-text indexed passages
            </p>
          </div>

          <div className="portal-card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#5F716A]">
                AI Conversations
              </span>
              <div className="h-8 w-8 rounded-lg bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center">
                <MessageSquare className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-[#13251F]">
              {loadingData ? '—' : (stats?.totalConversations ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-[#5F716A]">
              {loadingData
                ? 'Loading activity...'
                : `${stats?.totalMessages ?? 0} total messages logged`}
            </p>
          </div>
        </div>

        {/* Workspace Activity Grid */}
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Recent documents */}
          <section className="portal-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#DCE4DF] bg-[#F8FAF9] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#073B2F]" />
                <h2 className="text-sm font-semibold">Recent Documents</h2>
              </div>
              <Link
                href="/documents"
                className="text-xs font-semibold text-[#073B2F] hover:underline inline-flex items-center gap-1"
              >
                Manage library
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="divide-y divide-[#E8EEEA]">
              {loadingData ? (
                <div className="p-8 text-center text-xs text-[#5F716A]">
                  Loading documents...
                </div>
              ) : recentDocs.length === 0 ? (
                <div className="p-8 text-center">
                  <FileText className="h-7 w-7 text-[#8A9A93] mx-auto mb-2" />
                  <p className="text-sm font-medium text-[#13251F]">
                    No documents yet
                  </p>
                  <p className="text-xs text-[#5F716A] mt-1">
                    Upload a PDF or DOCX above to start indexing your workspace.
                  </p>
                </div>
              ) : (
                recentDocs.map((doc) => {
                  const v = doc.activeVersion ?? doc.latestVersion;
                  return (
                    <Link
                      key={doc.id}
                      href={`/documents/${doc.id}`}
                      className="px-6 py-4 flex items-center justify-between hover:bg-[#F8FAF9] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 pr-4">
                        <div className="h-9 w-9 rounded-xl bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center shrink-0">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#13251F] truncate">
                            {doc.title}
                          </p>
                          <p className="text-xs text-[#5F716A] truncate mt-0.5">
                            v{v?.versionNumber ?? 1} • {v?.pageCount ?? '—'} pages •{' '}
                            {v?.chunkCount ?? 0} chunks
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={v?.status ?? 'UPLOADED'} />
                    </Link>
                  );
                })
              )}
            </div>
          </section>

          {/* Recent conversations */}
          <section className="portal-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#DCE4DF] bg-[#F8FAF9] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#073B2F]" />
                <h2 className="text-sm font-semibold">Recent AI Conversations</h2>
              </div>
              <Link
                href="/chat"
                className="text-xs font-semibold text-[#073B2F] hover:underline inline-flex items-center gap-1"
              >
                Open analyst
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="divide-y divide-[#E8EEEA]">
              {loadingData ? (
                <div className="p-8 text-center text-xs text-[#5F716A]">
                  Loading conversations...
                </div>
              ) : recentConvs.length === 0 ? (
                <div className="p-8 text-center">
                  <MessageSquare className="h-7 w-7 text-[#8A9A93] mx-auto mb-2" />
                  <p className="text-sm font-medium text-[#13251F]">
                    No conversations yet
                  </p>
                  <p className="text-xs text-[#5F716A] mt-1">
                    Start a new AI chat to ask citation-verified questions.
                  </p>
                </div>
              ) : (
                recentConvs.map((conv) => (
                  <Link
                    key={conv.id}
                    href={`/chat?id=${conv.id}`}
                    className="px-6 py-4 flex items-center justify-between hover:bg-[#F8FAF9] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 pr-4">
                      <div className="h-9 w-9 rounded-xl bg-[#F4F7F5] border border-[#DCE4DF] text-[#073B2F] flex items-center justify-center shrink-0">
                        <MessageSquare className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#13251F] truncate">
                          {conv.title}
                        </p>
                        <p className="text-xs text-[#5F716A] mt-0.5 flex items-center gap-1.5">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>
                            {conv.messageCount} messages •{' '}
                            {conv.documentIds.length === 0
                              ? 'All active documents'
                              : `${conv.documentIds.length} scoped document(s)`}
                          </span>
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#8A9A93] shrink-0" />
                  </Link>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
