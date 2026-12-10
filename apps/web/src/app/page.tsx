'use client';

import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Layers,
  Lock,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/components/auth-provider';

export default function LandingPage() {
  const { user, loading } = useAuth();

  return (
    <div className="min-h-screen bg-[#F7F9F7] text-[#172B25] flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-[#E4EAE6]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 font-semibold text-base">
            <span className="h-8 w-8 rounded-lg bg-[#073B2F] text-white flex items-center justify-center">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span>ViralDocs</span>
          </Link>

          <nav className="hidden sm:flex items-center gap-6 text-sm text-[#77837D]">
            <a href="#features" className="hover:text-[#172B25] transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[#172B25] transition-colors">
              How it works
            </a>
            <a href="#security" className="hover:text-[#172B25] transition-colors">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-3">
            {!loading && user ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#073B2F] hover:bg-[#05251E] text-white text-sm font-medium transition-colors"
              >
                Open Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-3.5 py-2 rounded-lg text-sm font-medium text-[#172B25] hover:bg-[#F7F9F7] transition-colors"
                >
                  Log in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#073B2F] hover:bg-[#05251E] text-white text-sm font-medium transition-colors"
                >
                  Get started
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-20 pb-16">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#E4EAE6] text-xs font-medium text-[#073B2F] mb-6">
            <Lock className="h-3.5 w-3.5" />
            Multi-tenant, evidence-grounded document intelligence
          </div>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-[#172B25] leading-[1.15]">
            Answers you can verify against the exact page and version.
          </h1>
          <p className="mt-5 text-lg text-[#77837D] leading-relaxed max-w-2xl">
            Upload contracts, policies, and technical specifications. Ask questions in
            plain English and inspect every claim with clickable page-level citations,
            strict version isolation, and automatic abstention when evidence is missing.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href={user ? '/dashboard' : '/register'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#073B2F] hover:bg-[#05251E] text-white text-sm font-medium transition-colors"
            >
              {user ? 'Go to Dashboard' : 'Create free account'}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white border border-[#E4EAE6] hover:border-[#073B2F] text-[#172B25] text-sm font-medium transition-colors"
            >
              Sign in to workspace
            </Link>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="max-w-6xl mx-auto px-6 py-12">
        <div className="grid md:grid-cols-3 gap-6">
          <div className="bg-white border border-[#E4EAE6] rounded-xl p-6">
            <div className="h-9 w-9 rounded-lg bg-[#EBF2EE] text-[#073B2F] flex items-center justify-center mb-4">
              <FileSearch className="h-4 w-4" />
            </div>
            <h2 className="text-base font-semibold">Verifiable Page Citations</h2>
            <p className="mt-2 text-sm text-[#77837D] leading-relaxed">
              Every citation is validated against retrieved database chunks before
              delivery. Click any reference to jump directly to the source page and
              supporting excerpt.
            </p>
          </div>

          <div className="bg-white border border-[#E4EAE6] rounded-xl p-6">
            <div className="h-9 w-9 rounded-lg bg-[#EBF2EE] text-[#073B2F] flex items-center justify-center mb-4">
              <Layers className="h-4 w-4" />
            </div>
            <h2 className="text-base font-semibold">Atomic Document Versioning</h2>
            <p className="mt-2 text-sm text-[#77837D] leading-relaxed">
              Replace policies or specs safely. New versions are processed and verified
              before switching active retrieval—failed uploads never break working
              versions.
            </p>
          </div>

          <div className="bg-white border border-[#E4EAE6] rounded-xl p-6">
            <div className="h-9 w-9 rounded-lg bg-[#EBF2EE] text-[#073B2F] flex items-center justify-center mb-4">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <h2 className="text-base font-semibold">Abstention Over Hallucination</h2>
            <p className="mt-2 text-sm text-[#77837D] leading-relaxed">
              Hybrid semantic + lexical retrieval enforces configurable relevance
              thresholds and refuses to guess when uploaded documents lack supporting
              evidence.
            </p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="max-w-6xl mx-auto px-6 py-12">
        <div className="bg-white border border-[#E4EAE6] rounded-xl p-8">
          <h2 className="text-xl font-semibold">How ViralDocs works</h2>
          <div className="mt-6 grid md:grid-cols-3 gap-8">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#073B2F]">
                <UploadCloud className="h-4 w-4" />
                01. Private Ingestion
              </div>
              <p className="mt-2 text-sm text-[#77837D] leading-relaxed">
                PDFs and DOCX files are signature-validated, stored privately, parsed
                page by page with table structure preserved, and indexed into pgvector.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#073B2F]">
                <FileSearch className="h-4 w-4" />
                02. Scoped Hybrid Retrieval
              </div>
              <p className="mt-2 text-sm text-[#77837D] leading-relaxed">
                Queries combine pgvector cosine similarity and PostgreSQL full-text
                scoring, filtered strictly by your authenticated user ID and active
                versions.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#073B2F]">
                <CheckCircle2 className="h-4 w-4" />
                03. Grounded Verification
              </div>
              <p className="mt-2 text-sm text-[#77837D] leading-relaxed">
                Retrieved evidence is isolated from prompt-injection instructions,
                answered concisely, and cross-checked so fabricated citations are
                impossible.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Security positioning */}
      <section id="security" className="max-w-6xl mx-auto px-6 py-12 pb-20">
        <div className="bg-[#073B2F] text-white rounded-xl p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="text-xl font-semibold">Built for strict tenant isolation</h2>
            <p className="mt-2 text-sm text-[#D6E4DD] leading-relaxed">
              HttpOnly JWT sessions, double-submit CSRF protection, PostgreSQL
              Row-Level Security policies, zero public file exposure, and verifiable
              permanent deletion across database records and object storage.
            </p>
          </div>
          <Link
            href={user ? '/dashboard' : '/register'}
            className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white text-[#073B2F] hover:bg-[#F7F9F7] text-sm font-medium transition-colors"
          >
            {user ? 'Open Workspace' : 'Start with ViralDocs'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="mt-auto border-t border-[#E4EAE6] bg-white">
        <div className="max-w-6xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#77837D]">
          <span>ViralDocs — Grounded Document Intelligence</span>
          <span>PDF & DOCX • pgvector Hybrid RAG • Version-Consistent Citations</span>
        </div>
      </footer>
    </div>
  );
}
