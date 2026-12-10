'use client';

import {
  ArrowRight,
  CheckCircle2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth-provider';
import { api, ApiClientError } from '@/lib/api-client';

export default function RegisterPage() {
  const { user, loading, setUser } = useAuth();
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user && !submitting) {
      router.replace('/dashboard');
    }
  }, [loading, user, submitting, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Name must be at least 2 characters.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Password must be at least 8 characters with letters and numbers.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.auth.register({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      setUser(res.user);
      router.push('/dashboard');
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to create account. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7F5] grid lg:grid-cols-12">
      {/* Left Brand Showcase */}
      <aside className="hidden lg:flex lg:col-span-5 bg-[#072D24] text-white p-12 flex-col justify-between">
        <Link href="/" className="flex items-center gap-3">
          <span className="h-10 w-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <span className="font-semibold text-base block leading-none">
              ViralDocs
            </span>
            <span className="text-[11px] uppercase tracking-widest text-[#9BBAB0] mt-1 block">
              Intelligence Portal
            </span>
          </div>
        </Link>

        <div className="max-w-md space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-medium text-[#7DD3B0]">
            <Lock className="h-3.5 w-3.5" />
            Private Workspace Provisioning
          </div>
          <h2 className="text-3xl font-semibold tracking-tight leading-tight">
            Create your isolated document intelligence portal.
          </h2>
          <p className="text-sm text-[#CBE0D9] leading-relaxed">
            Every workspace runs with strict tenant isolation, private document
            storage, and database-verified citations.
          </p>
          <ul className="space-y-3 pt-2 text-xs text-[#CBE0D9]">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#7DD3B0] shrink-0" />
              Supports searchable PDF and DOCX files with table extraction
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#7DD3B0] shrink-0" />
              Atomic version replacement protects active RAG indexes
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#7DD3B0] shrink-0" />
              One-click permanent erasure across storage and vectors
            </li>
          </ul>
        </div>

        <p className="text-xs text-[#89ACA0]">
          ViralDocs Enterprise RAG • Tenant-Scoped Storage
        </p>
      </aside>

      {/* Right Registration Form */}
      <main className="lg:col-span-7 flex flex-col justify-center px-6 py-12">
        <div className="max-w-md w-full mx-auto">
          <Link
            href="/"
            className="lg:hidden flex items-center justify-center gap-2.5 mb-8"
          >
            <span className="h-9 w-9 rounded-xl bg-[#073B2F] text-white flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <span className="font-semibold text-lg text-[#13251F]">ViralDocs</span>
          </Link>

          <div className="portal-card p-8 sm:p-9">
            <div className="mb-6">
              <h1 className="text-2xl font-semibold tracking-tight text-[#13251F]">
                Create your workspace
              </h1>
              <p className="mt-1.5 text-sm text-[#5F716A]">
                Provision a private account to upload documents and run grounded Q&amp;A.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="name"
                  className="block text-xs font-semibold text-[#13251F] mb-1.5"
                >
                  Full name
                </label>
                <input
                  id="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jordan Lee"
                  className="portal-input"
                />
              </div>

              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold text-[#13251F] mb-1.5"
                >
                  Work email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="portal-input"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold text-[#13251F] mb-1.5"
                >
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters (letters + numbers)"
                  className="portal-input"
                />
              </div>

              <div>
                <label
                  htmlFor="confirmPassword"
                  className="block text-xs font-semibold text-[#13251F] mb-1.5"
                >
                  Confirm password
                </label>
                <input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="portal-input"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#073B2F] hover:bg-[#052920] disabled:opacity-60 text-white text-sm font-semibold transition-colors shadow-sm"
              >
                {submitting ? 'Creating workspace...' : 'Create workspace'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <div className="mt-6 pt-6 border-t border-[#E8EEEA] text-center text-xs text-[#5F716A]">
              Already have an account?{' '}
              <Link
                href="/login"
                className="font-semibold text-[#073B2F] hover:underline"
              >
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
