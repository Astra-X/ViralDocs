'use client';

import {
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from './auth-provider';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/documents', label: 'Documents', icon: FileText },
  { href: '/chat', label: 'AI Chat', icon: MessageSquare },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9F7]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-[#073B2F] border-t-transparent animate-spin" />
          <p className="text-sm text-[#77837D]">Loading workspace...</p>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <div className="min-h-screen flex bg-[#F7F9F7] text-[#172B25]">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-[#E4EAE6]">
        <div className="h-16 flex items-center gap-2.5 px-5 border-b border-[#E4EAE6]">
          <div className="h-8 w-8 rounded-lg bg-[#073B2F] text-white flex items-center justify-center">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <Link href="/dashboard" className="font-semibold tracking-tight text-base text-[#172B25]">
            ViralDocs
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#073B2F] text-white'
                    : 'text-[#172B25] hover:bg-[#F7F9F7]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E4EAE6]">
          <div className="mb-3 px-1">
            <p className="text-xs font-medium text-[#172B25] truncate">
              {user.name}
            </p>
            <p className="text-xs text-[#77837D] truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#77837D] hover:text-[#172B25] hover:bg-[#F7F9F7] transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile top bar & drawer */}
      <div className="md:hidden fixed top-0 inset-x-0 z-30 h-14 bg-white border-b border-[#E4EAE6] flex items-center justify-between px-4">
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-sm">
          <span className="h-7 w-7 rounded-md bg-[#073B2F] text-white flex items-center justify-center">
            <ShieldCheck className="h-4 w-4" />
          </span>
          ViralDocs
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation"
          className="p-2 rounded-md border border-[#E4EAE6] text-[#172B25]"
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-20 bg-black/30" onClick={() => setMobileOpen(false)}>
          <div
            className="w-64 h-full bg-white border-r border-[#E4EAE6] pt-16 p-4 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-[#073B2F] text-white'
                        : 'text-[#172B25] hover:bg-[#F7F9F7]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2 px-3 py-2 text-sm text-[#77837D] hover:text-[#172B25]"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      )}

      {/* Main content area */}
      <main className="flex-1 md:pl-60 pt-14 md:pt-0 min-w-0">
        {children}
      </main>
    </div>
  );
}
