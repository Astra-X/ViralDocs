'use client';

import { KeyRound, LogOut, Trash2, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { api, ApiClientError } from '@/lib/api-client';

export default function SettingsPage() {
  const { user, logout, setUser } = useAuth();
  const router = useRouter();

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
      <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        <div className="pb-5 border-b border-[#E4EAE6]">
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="mt-1 text-sm text-[#77837D]">
            Manage your account credentials, active session, and permanent data
            deletion.
          </p>
        </div>

        {/* Account Info */}
        <section className="bg-white border border-[#E4EAE6] rounded-xl p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <User className="h-4 w-4 text-[#073B2F]" />
              <h2 className="text-sm font-semibold">Account Information</h2>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4EAE6] hover:border-[#073B2F] text-xs font-medium"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>

          <dl className="mt-4 grid sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-[#77837D]">Full name</dt>
              <dd className="font-medium mt-0.5">{user?.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#77837D]">Email address</dt>
              <dd className="font-medium mt-0.5">{user?.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#77837D]">Tenant User ID</dt>
              <dd className="font-mono text-xs mt-0.5 text-[#77837D]">
                {user?.id}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#77837D]">Member since</dt>
              <dd className="text-xs mt-0.5">
                {user?.createdAt
                  ? new Date(user.createdAt).toLocaleDateString()
                  : '—'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Password management */}
        <section className="bg-white border border-[#E4EAE6] rounded-xl p-6">
          <div className="flex items-center gap-2.5 mb-4">
            <KeyRound className="h-4 w-4 text-[#073B2F]" />
            <h2 className="text-sm font-semibold">Password Management</h2>
          </div>

          {passwordErr && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {passwordErr}
            </div>
          )}
          {passwordMsg && (
            <div className="mb-4 p-3 rounded-lg bg-[#EBF2EE] border border-[#C6D9CE] text-xs text-[#073B2F]">
              {passwordMsg}
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4 max-w-md">
            <div>
              <label className="block text-xs font-medium mb-1">
                Current password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-[#E4EAE6] text-sm focus:outline-none focus:border-[#073B2F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                New password
              </label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-[#E4EAE6] text-sm focus:outline-none focus:border-[#073B2F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Confirm new password
              </label>
              <input
                type="password"
                required
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-[#E4EAE6] text-sm focus:outline-none focus:border-[#073B2F]"
              />
            </div>
            <button
              type="submit"
              disabled={savingPassword}
              className="px-4 py-2 rounded-lg bg-[#073B2F] hover:bg-[#05251E] disabled:opacity-60 text-white text-xs font-medium"
            >
              {savingPassword ? 'Updating...' : 'Update password'}
            </button>
          </form>
        </section>

        {/* Data Deletion Controls */}
        <section className="bg-white border border-red-200 rounded-xl p-6">
          <div className="flex items-center gap-2.5 mb-2">
            <Trash2 className="h-4 w-4 text-red-700" />
            <h2 className="text-sm font-semibold text-red-900">
              Data & Account Deletion
            </h2>
          </div>
          <p className="text-xs text-[#77837D] leading-relaxed">
            Permanent deletion removes original files from private storage as well
            as extracted text, chunks, vector embeddings, and linked citations.
          </p>

          {dangerErr && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {dangerErr}
            </div>
          )}
          {dangerMsg && (
            <div className="mt-4 p-3 rounded-lg bg-[#EBF2EE] border border-[#C6D9CE] text-xs text-[#073B2F]">
              {dangerMsg}
            </div>
          )}

          <div className="mt-5 pt-5 border-t border-[#E4EAE6] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-xs font-semibold">Delete all documents</p>
              <p className="text-xs text-[#77837D]">
                Clears your entire document library while keeping your account.
              </p>
            </div>
            {deleteAllConfirm ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={deletingDocs}
                  onClick={() => void handleDeleteAllDocs()}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium"
                >
                  {deletingDocs ? 'Deleting...' : 'Confirm delete all'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteAllConfirm(false)}
                  className="px-3 py-1.5 rounded-lg border border-[#E4EAE6] text-xs"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setDeleteAllConfirm(true)}
                className="px-3.5 py-2 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-xs font-medium shrink-0"
              >
                Delete all documents
              </button>
            )}
          </div>

          <form
            onSubmit={handleDeleteAccount}
            className="mt-5 pt-5 border-t border-[#E4EAE6] space-y-3"
          >
            <div>
              <p className="text-xs font-semibold text-red-900">
                Permanently delete account
              </p>
              <p className="text-xs text-[#77837D]">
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
                className="flex-1 px-3.5 py-2 rounded-lg border border-[#E4EAE6] text-sm focus:outline-none focus:border-red-600"
              />
              <button
                type="submit"
                disabled={deletingAccount || !accountPassword}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-medium"
              >
                {deletingAccount ? 'Erasing...' : 'Delete account'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
