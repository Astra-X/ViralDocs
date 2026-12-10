'use client';

import {
  Check,
  Copy,
  KeyRound,
  LogOut,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { api, ApiClientError } from '@/lib/api-client';

export default function SettingsPage() {
  const { user, logout, setUser } = useAuth();
  const router = useRouter();

  const [copiedId, setCopiedId] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordErr, setPasswordErr] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [deleteAllConfirm, setDeleteAllConfirm] = useState(false);
  const [deletingDocs, setDeletingDocs] = useState(false);
  const [accountPassword, setAccountPassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [dangerMsg, setDangerMsg] = useState<string | null>(null);
  const [dangerErr, setDangerErr] = useState<string | null>(null);

  const handleCopyTenantId = async () => {
    if (!user?.id) return;
    await navigator.clipboard.writeText(user.id).catch(() => undefined);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);
    setPasswordErr(null);

    if (newPassword !== confirmNewPassword) {
      setPasswordErr('New passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      await api.auth.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordMsg('Password updated successfully.');
    } catch (err) {
      setPasswordErr(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to change password.'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const handleDeleteAllDocs = async () => {
    setDangerErr(null);
    setDangerMsg(null);
    setDeletingDocs(true);
    try {
      const res = await api.documents.deleteAll();
      setDeleteAllConfirm(false);
      setDangerMsg(
        `Permanently deleted ${res.deletedCount} document(s), stored files, chunks, and embeddings.`
      );
    } catch (err) {
      setDangerErr(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to delete all documents.'
      );
    } finally {
      setDeletingDocs(false);
    }
  };

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!accountPassword) return;
    setDangerErr(null);
    setDeletingAccount(true);
    try {
      await api.auth.deleteAccount(accountPassword);
      setUser(null);
      router.push('/');
    } catch (err) {
      setDangerErr(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to delete account.'
      );
      setDeletingAccount(false);
    }
  };

  return (
    <AppShell>
      {/* Portal Header */}
      <header className="bg-white border-b border-[#DCE4DF]">
        <div className="max-w-4xl mx-auto px-6 py-6">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#0E6B53]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Workspace Administration
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#13251F]">
            Workspace Settings
          </h1>
          <p className="mt-0.5 text-sm text-[#5F716A]">
            Manage your tenant profile, authentication credentials, and permanent data erasure.
          </p>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        {/* Account Info */}
        <section className="portal-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DCE4DF] bg-[#F8FAF9] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <User className="h-4 w-4 text-[#073B2F]" />
              <h2 className="text-sm font-semibold text-[#13251F]">
                Tenant Identity
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-[#DCE4DF] hover:border-[#073B2F] text-xs font-semibold text-[#13251F] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>

          <dl className="p-6 grid sm:grid-cols-2 gap-5 text-sm">
            <div className="p-3.5 rounded-xl bg-[#F8FAF9] border border-[#E8EEEA]">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#5F716A]">
                Full name
              </dt>
              <dd className="font-semibold text-[#13251F] mt-1">{user?.name}</dd>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8FAF9] border border-[#E8EEEA]">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#5F716A]">
                Email address
              </dt>
              <dd className="font-semibold text-[#13251F] mt-1">{user?.email}</dd>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8FAF9] border border-[#E8EEEA]">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#5F716A]">
                Tenant User ID
              </dt>
              <dd className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-[#5F716A] truncate">
                  {user?.id}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyTenantId()}
                  className="p-1 rounded-md hover:bg-white text-[#5F716A] hover:text-[#073B2F] shrink-0"
                  title="Copy Tenant ID"
                >
                  {copiedId ? (
                    <Check className="h-3.5 w-3.5 text-[#0E6B53]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </dd>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8FAF9] border border-[#E8EEEA]">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-[#5F716A]">
                Member since
              </dt>
              <dd className="text-xs font-medium text-[#13251F] mt-1.5">
                {user?.createdAt
                  ? new Date(user.createdAt).toLocaleDateString()
                  : '—'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Password Management */}
        <section className="portal-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DCE4DF] bg-[#F8FAF9] flex items-center gap-2.5">
            <KeyRound className="h-4 w-4 text-[#073B2F]" />
            <h2 className="text-sm font-semibold text-[#13251F]">
              Security &amp; Password
            </h2>
          </div>

          <div className="p-6">
            {passwordErr && (
              <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {passwordErr}
              </div>
            )}
            {passwordMsg && (
              <div className="mb-4 p-3.5 rounded-xl bg-[#E8F1EC] border border-[#C1D8CB] text-xs font-medium text-[#073B2F]">
                {passwordMsg}
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4 max-w-md">
              <div>
                <label className="block text-xs font-semibold text-[#13251F] mb-1.5">
                  Current password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="portal-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#13251F] mb-1.5">
                  New password
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="portal-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#13251F] mb-1.5">
                  Confirm new password
                </label>
                <input
                  type="password"
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="portal-input"
                />
              </div>
              <button
                type="submit"
                disabled={savingPassword}
                className="px-4 py-2.5 rounded-xl bg-[#073B2F] hover:bg-[#052920] disabled:opacity-60 text-white text-xs font-semibold transition-colors shadow-sm"
              >
                {savingPassword ? 'Updating...' : 'Update password'}
              </button>
            </form>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="portal-card border-red-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-red-200 bg-red-50/70 flex items-center gap-2.5">
            <Trash2 className="h-4 w-4 text-red-700" />
            <h2 className="text-sm font-semibold text-red-900">
              Data &amp; Account Erasure
            </h2>
          </div>

          <div className="p-6 space-y-5">
            <p className="text-xs text-[#5F716A] leading-relaxed">
              Permanent deletion removes original files from private storage as well
              as extracted text, chunks, vector embeddings, and linked citations.
            </p>

            {dangerErr && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {dangerErr}
              </div>
            )}
            {dangerMsg && (
              <div className="p-3.5 rounded-xl bg-[#E8F1EC] border border-[#C1D8CB] text-xs font-medium text-[#073B2F]">
                {dangerMsg}
              </div>
            )}

            <div className="pt-4 border-t border-[#E8EEEA] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#13251F]">
                  Delete all documents
                </p>
                <p className="text-xs text-[#5F716A] mt-0.5">
                  Clears your entire document library while keeping your account.
                </p>
              </div>
              {deleteAllConfirm ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deletingDocs}
                    onClick={() => void handleDeleteAllDocs()}
                    className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold"
                  >
                    {deletingDocs ? 'Deleting...' : 'Confirm delete all'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteAllConfirm(false)}
                    className="px-3.5 py-2 rounded-xl border border-[#DCE4DF] text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setDeleteAllConfirm(true)}
                  className="px-4 py-2 rounded-xl border border-red-300 text-red-700 hover:bg-red-50 text-xs font-semibold shrink-0 transition-colors"
                >
                  Delete all documents
                </button>
              )}
            </div>

            <form
              onSubmit={handleDeleteAccount}
              className="pt-5 border-t border-[#E8EEEA] space-y-3"
            >
              <div>
                <p className="text-xs font-semibold text-red-900">
                  Permanently delete account
                </p>
                <p className="text-xs text-[#5F716A] mt-0.5">
                  Enter your password to permanently erase your account, documents,
                  and conversations.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 max-w-md">
                <input
                  type="password"
                  required
                  value={accountPassword}
                  onChange={(e) => setAccountPassword(e.target.value)}
                  placeholder="Confirm password"
                  className="portal-input flex-1 focus:border-red-600 focus:ring-red-600/10"
                />
                <button
                  type="submit"
                  disabled={deletingAccount || !accountPassword}
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold shrink-0 transition-colors"
                >
                  {deletingAccount ? 'Erasing...' : 'Delete account'}
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
