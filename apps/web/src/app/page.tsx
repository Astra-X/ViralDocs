'use client';

import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileSearch,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/components/auth-provider';

export default function LandingPage() {
  const { user, loading } = useAuth();

  return (
    <div className="min-h-screen bg-[#F4F7F5] text-[#13251F] flex flex-col">
      {/* Top Portal Navigation */}
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-[#DCE4DF]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-[#073B2F] text-white flex items-center justify-center shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <span className="font-semibold text-sm tracking-tight block leading-none">
                ViralDocs
              </span>
              <span className="text-[10px] uppercase tracking-widest text-[#5F716A] mt-1 block">
                Document Intelligence
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#5F716A]">
            <a href="#capabilities" className="hover:text-[#073B2F] transition-colors">
              Capabilities
            </a>
            <a href="#pipeline" className="hover:text-[#073B2F] transition-colors">
              Architecture
            </a>
            <a href="#security" className="hover:text-[#073B2F] transition-colors">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {!loading && user ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#073B2F] hover:bg-[#052920] text-white text-sm font-medium transition-colors shadow-sm"
              >
                Open Portal
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-4 py-2 rounded-xl text-sm font-medium text-[#13251F] hover:bg-[#E8F1EC] transition-colors"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#073B2F] hover:bg-[#052920] text-white text-sm font-medium transition-colors shadow-sm"
                >
                  Create workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Split Section */}
      <section className="max-w-7xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-24 w-full">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#DCE4DF] text-xs font-semibold text-[#073B2F] shadow-sm">
              <Lock className="h-3.5 w-3.5 text-[#0E6B53]" />
              Private Multi-Tenant RAG Portal
            </div>

            <h1 className="mt-6 text-4xl sm:text-5xl font-semibold tracking-tight text-[#13251F] leading-[1.12]">
              Document intelligence you can audit to the exact page.
            </h1>

            <p className="mt-5 text-base sm:text-lg text-[#5F716A] leading-relaxed max-w-xl">
              Upload contracts, financial reports, and internal policies into an
              isolated workspace. Every answer is cross-checked against database
              chunks with clickable page citations and strict abstention when
              evidence is missing.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={user ? '/dashboard' : '/register'}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#073B2F] hover:bg-[#052920] text-white text-sm font-semibold transition-all shadow-sm"
              >
                {user ? 'Enter Workspace Portal' : 'Launch Free Workspace'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white border border-[#DCE4DF] hover:border-[#073B2F] text-[#13251F] text-sm font-semibold transition-colors"
              >
                Sign in to Portal
              </Link>
            </div>

            <div className="mt-10 pt-8 border-t border-[#DCE4DF] grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs font-semibold text-[#13251F]">Hybrid RAG</p>
                <p className="text-xs text-[#5F716A] mt-0.5">
                  pgvector + full-text
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#13251F]">
                  Tenant Isolated
                </p>
                <p className="text-xs text-[#5F716A] mt-0.5">
                  PostgreSQL RLS enforced
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#13251F]">
                  Zero Fabrication
                </p>
                <p className="text-xs text-[#5F716A] mt-0.5">
                  Verified chunk citations
                </p>
              </div>
            </div>
          </div>

          {/* Interactive-style Portal Preview Card */}
          <div className="lg:col-span-6">
            <div className="portal-card overflow-hidden border-[#CFD9D3] shadow-lg">
              <div className="bg-[#072D24] px-5 py-3.5 flex items-center justify-between text-white">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#7DD3B0]" />
                  <span className="text-xs font-semibold">
                    ViralDocs Source Verification Preview
                  </span>
                </div>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-[#CBE0D9]">
                  v2 Active
                </span>
              </div>

              <div className="p-5 bg-[#F8FAF9] space-y-4">
                <div className="flex justify-end">
                  <div className="bg-[#073B2F] text-white text-xs font-medium px-4 py-2.5 rounded-2xl rounded-br-sm max-w-xs">
                    What is the enterprise refund window and SLA?
                  </div>
                </div>

                <div className="bg-white border border-[#DCE4DF] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0E6B53] bg-[#E8F1EC] px-2.5 py-0.5 rounded-full">
                      <CheckCircle2 className="h-3 w-3" />
                      Citation Verified
                    </span>
                    <span className="text-[11px] font-mono text-[#5F716A]">
                      Match 94%
                    </span>
                  </div>
                  <p className="text-xs text-[#13251F] leading-relaxed">
                    Enterprise agreements qualify for a 45-day full refund window
                    after contract signing [1], and Severity 1 incidents carry a
                    15-minute escalation SLA [1].
                  </p>
                  <div className="pt-2.5 border-t border-[#E8EEEA] flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E8F1EC] text-[#073B2F] text-[11px] font-semibold">
                      <span>[1]</span>
                      <span>Enterprise Handbook</span>
                      <span className="opacity-70">• p.1 • v2</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#073B2F]">
                      Inspect page
                      <ExternalLink className="h-3 w-3" />
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-dashed border-[#C7D4CC] bg-white p-3 flex items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center shrink-0">
                    <FileCheck2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#13251F] truncate">
                      &ldquo;Enterprise customers qualify for a full 45-day refund
                      window...&rdquo;
                    </p>
                    <p className="text-[10px] text-[#5F716A]">
                      Authoritative excerpt bound directly from pgvector chunk
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="capabilities" className="max-w-7xl mx-auto px-6 py-12 w-full">
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#0E6B53]">
            Core Capabilities
          </p>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-tight">
            Engineered for high-stakes document workflows
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <div className="portal-card p-6 hover:border-[#B5C6BC] transition-colors">
            <div className="h-10 w-10 rounded-xl bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center mb-4">
              <FileSearch className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold">Verifiable Page Citations</h3>
            <p className="mt-2 text-sm text-[#5F716A] leading-relaxed">
              Every reference is validated against retrieved database chunks before
              delivery. Click any citation to inspect the exact PDF page and
              highlighted excerpt.
            </p>
          </div>

          <div className="portal-card p-6 hover:border-[#B5C6BC] transition-colors">
            <div className="h-10 w-10 rounded-xl bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center mb-4">
              <Layers className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold">Atomic Version Control</h3>
            <p className="mt-2 text-sm text-[#5F716A] leading-relaxed">
              Replace policies or proposals without downtime. New versions are
              extracted, chunked, and embedded before switching active retrieval.
            </p>
          </div>

          <div className="portal-card p-6 hover:border-[#B5C6BC] transition-colors">
            <div className="h-10 w-10 rounded-xl bg-[#E8F1EC] text-[#073B2F] flex items-center justify-center mb-4">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold">Abstention Guardrails</h3>
            <p className="mt-2 text-sm text-[#5F716A] leading-relaxed">
              Hybrid semantic and lexical retrieval enforces relevance thresholds
              and refuses to fabricate answers when supporting evidence is missing.
            </p>
          </div>
        </div>
      </section>

      {/* Pipeline */}
      <section id="pipeline" className="max-w-7xl mx-auto px-6 py-10 w-full">
        <div className="portal-card p-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#0E6B53]">
            Verification Architecture
          </p>
          <h2 className="mt-1.5 text-xl font-semibold">
            Three-stage grounded intelligence pipeline
          </h2>

          <div className="mt-7 grid md:grid-cols-3 gap-8">
            <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E5ECE8]">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#073B2F]">
                <UploadCloud className="h-4 w-4 text-[#0E6B53]" />
                01. Private Ingestion
              </div>
              <p className="mt-2.5 text-sm text-[#5F716A] leading-relaxed">
                PDFs and DOCX files are signature-validated, stored privately, parsed
                page by page with table structure preserved, and indexed into pgvector.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E5ECE8]">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#073B2F]">
                <FileSearch className="h-4 w-4 text-[#0E6B53]" />
                02. Scoped Hybrid Retrieval
              </div>
              <p className="mt-2.5 text-sm text-[#5F716A] leading-relaxed">
                Queries combine pgvector cosine similarity and PostgreSQL full-text
                ranking, filtered strictly by your tenant ID and active versions.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAF9] border border-[#E5ECE8]">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#073B2F]">
                <CheckCircle2 className="h-4 w-4 text-[#0E6B53]" />
                03. Grounded Verification
              </div>
              <p className="mt-2.5 text-sm text-[#5F716A] leading-relaxed">
                Retrieved evidence is isolated from prompt-injection instructions and
                cross-checked against stored chunks so fabricated citations are blocked.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Security Banner */}
      <section id="security" className="max-w-7xl mx-auto px-6 py-10 pb-20 w-full">
        <div className="bg-[#072D24] text-white rounded-2xl p-8 sm:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6 shadow-md">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#7DD3B0] mb-2">
              <Lock className="h-3.5 w-3.5" />
              Enterprise Security Posture
            </div>
            <h2 className="text-2xl font-semibold">
              Built for strict multi-tenant data isolation
            </h2>
            <p className="mt-2.5 text-sm text-[#CBE0D9] leading-relaxed">
              HttpOnly JWT sessions, double-submit CSRF protection, PostgreSQL
              Row-Level Security policies, zero public file exposure, and verifiable
              permanent deletion across database records and object storage.
            </p>
          </div>
          <Link
            href={user ? '/dashboard' : '/register'}
            className="shrink-0 inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white text-[#073B2F] hover:bg-[#F4F7F5] text-sm font-semibold transition-colors"
          >
            {user ? 'Open Workspace' : 'Get Started Now'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="mt-auto border-t border-[#DCE4DF] bg-white">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#5F716A]">
          <span className="font-medium text-[#13251F]">
            ViralDocs — Enterprise Document Intelligence Portal
          </span>
          <span>PDF &amp; DOCX • pgvector Hybrid RAG • Version-Consistent Citations</span>
        </div>
      </footer>
    </div>
  );
}
