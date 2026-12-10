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
  MessageSquare,
  Plus,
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
      ? 'bg-[#EBF2EE] text-[#073B2F]'
      : status === 'FAILED'
        ? 'bg-red-50 text-red-700'
        : 'bg-amber-50 text-amber-800';
  return (
    <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${styles}`}>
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
      <div className="max-w-6xl mx-auto px-6 py-8">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-[#E4EAE6]">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#172B25]">
              Welcome back, {user?.name.split(' ')[0]}
            </h1>
            <p className="mt-1 text-sm text-[#77837D]">
              Upload documents, monitor ingestion, and ask citation-verified questions.
            </p>
          </div>
          <div className="flex items-center gap-3">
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
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#073B2F] hover:bg-[#05251E] disabled:opacity-60 text-white text-sm font-medium transition-colors"
            >
              <Upload className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Upload document'}
            </button>
            <button
              type="button"
              onClick={handleStartChat}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-[#E4EAE6] hover:border-[#073B2F] text-sm font-medium text-[#172B25] transition-colors"
            >
              <Plus className="h-4 w-4" />
              New chat
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}

        {/* Stats */}
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E4EAE6] rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-[#77837D]">
              <span>Total documents</span>
              <FileText className="h-4 w-4 text-[#073B2F]" />
            </div>
            <p className="mt-2 text-2xl font-semibold">
              {loadingData ? '—' : (stats?.totalDocuments ?? 0)}
            </p>
          </div>

          <div className="bg-white border border-[#E4EAE6] rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-[#77837D]">
              <span>Ready for RAG</span>
              <CheckCircle2 className="h-4 w-4 text-[#073B2F]" />
            </div>
            <p className="mt-2 text-2xl font-semibold">
              {loadingData ? '—' : (stats?.readyDocuments ?? 0)}
            </p>
          </div>

          <div className="bg-white border border-[#E4EAE6] rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-[#77837D]">
              <span>Indexed chunks</span>
              <Clock className="h-4 w-4 text-[#073B2F]" />
            </div>
            <p className="mt-2 text-2xl font-semibold">
              {loadingData ? '—' : (stats?.totalChunks ?? 0)}
            </p>
          </div>

          <div className="bg-white border border-[#E4EAE6] rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-[#77837D]">
              <span>Conversations</span>
              <MessageSquare className="h-4 w-4 text-[#073B2F]" />
            </div>
            <p className="mt-2 text-2xl font-semibold">
              {loadingData ? '—' : (stats?.totalConversations ?? 0)}
            </p>
          </div>
        </div>

        {/* Two-column lists */}
        <div className="mt-8 grid lg:grid-cols-2 gap-6">
          {/* Recent documents */}
          <section className="bg-white border border-[#E4EAE6] rounded-xl">
            <div className="px-5 py-4 border-b border-[#E4EAE6] flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent documents</h2>
              <Link
                href="/documents"
                className="text-xs font-medium text-[#073B2F] hover:underline inline-flex items-center gap-1"
              >
                View all
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="divide-y divide-[#E4EAE6]">
              {loadingData ? (
                <div className="p-6 text-xs text-[#77837D]">Loading documents...</div>
              ) : recentDocs.length === 0 ? (
                <div className="p-6 text-xs text-[#77837D]">
                  No documents uploaded yet. Upload a PDF or DOCX to get started.
                </div>
              ) : (
                recentDocs.map((doc) => {
                  const v = doc.activeVersion ?? doc.latestVersion;
                  return (
                    <Link
                      key={doc.id}
                      href={`/documents/${doc.id}`}
                      className="px-5 py-3.5 flex items-center justify-between hover:bg-[#F7F9F7] transition-colors"
                    >
                      <div className="min-w-0 pr-4">
                        <p className="text-sm font-medium truncate">{doc.title}</p>
                        <p className="text-xs text-[#77837D] truncate mt-0.5">
                          v{v?.versionNumber ?? 1} • {v?.pageCount ?? '—'} pages •{' '}
                          {v?.chunkCount ?? 0} chunks
                        </p>
                      </div>
                      <StatusBadge status={v?.status ?? 'UPLOADED'} />
                    </Link>
                  );
                })
              )}
            </div>
          </section>

          {/* Recent conversations */}
          <section className="bg-white border border-[#E4EAE6] rounded-xl">
            <div className="px-5 py-4 border-b border-[#E4EAE6] flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent conversations</h2>
              <Link
                href="/chat"
                className="text-xs font-medium text-[#073B2F] hover:underline inline-flex items-center gap-1"
              >
                Open chat
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="divide-y divide-[#E4EAE6]">
              {loadingData ? (
                <div className="p-6 text-xs text-[#77837D]">
                  Loading conversations...
                </div>
              ) : recentConvs.length === 0 ? (
                <div className="p-6 text-xs text-[#77837D]">
                  No conversations yet. Start a new chat to ask questions across
                  your active documents.
                </div>
              ) : (
                recentConvs.map((conv) => (
                  <Link
                    key={conv.id}
                    href={`/chat?id=${conv.id}`}
                    className="px-5 py-3.5 flex items-center justify-between hover:bg-[#F7F9F7] transition-colors"
                  >
                    <div className="min-w-0 pr-4">
                      <p className="text-sm font-medium truncate">{conv.title}</p>
                      <p className="text-xs text-[#77837D] mt-0.5">
                        {conv.messageCount} messages •{' '}
                        {conv.documentIds.length === 0
                          ? 'All active documents'
                          : `${conv.documentIds.length} scoped document(s)`}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#77837D] shrink-0" />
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
