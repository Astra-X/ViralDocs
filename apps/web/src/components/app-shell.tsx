'use client';

import {
  ChevronRight,
  FileText,
  LayoutDashboard,
  Lock,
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
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/documents', label: 'Document Library', icon: FileText },
  { href: '/chat', label: 'AI Analyst', icon: MessageSquare },
  { href: '/settings', label: 'Workspace Settings', icon: Settings },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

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
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7F5]">
        <div className="portal-card px-8 py-7 flex flex-col items-center gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-[#073B2F] text-white flex items-center justify-center shadow-sm">
            <ShieldCheck className="h-5 w-5 animate-pulse" />
          </div>
          <div className="text-center">
            <p className="text-sm font-semibold text-[#13251F]">
              Initializing ViralDocs Portal
            </p>
            <p className="text-xs text-[#5F716A] mt-0.5">
              Verifying tenant session...
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <div className="min-h-screen flex bg-[#F4F7F5] text-[#13251F]">
      {/* Desktop Portal Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-[#072D24] text-white border-r border-[#0E4437]">
        <div className="h-16 flex items-center justify-between px-5 border-b border-white/10">
          <Link href="/dashboard" className="flex items-center gap-2.5 group">
            <div className="h-9 w-9 rounded-xl bg-white/10 border border-white/15 text-white flex items-center justify-center group-hover:bg-white/15 transition-colors">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="font-semibold tracking-tight text-sm block leading-none">
                ViralDocs
              </span>
              <span className="text-[10px] uppercase tracking-widest text-[#9BBAB0] mt-1 block">
                Intelligence Portal
              </span>
            </div>
          </Link>
        </div>

        <div className="px-4 pt-5 pb-2">
          <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#89ACA0]">
            Workspace
          </p>
        </div>

        <nav className="flex-1 px-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? 'bg-white text-[#073B2F] shadow-sm'
                    : 'text-[#CBE0D9] hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {active && <ChevronRight className="h-3.5 w-3.5 opacity-70" />}
              </Link>
            );
          })}
        </nav>

        <div className="px-4 pb-3">
          <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5 flex items-center gap-2.5">
            <Lock className="h-3.5 w-3.5 text-[#7DD3B0] shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-white truncate">
                Tenant Isolated
              </p>
              <p className="text-[10px] text-[#9BBAB0] truncate">
                RLS &amp; Version Grounding Active
              </p>
            </div>
          </div>
        </div>

        <div className="p-3.5 border-t border-white/10 bg-[#05231C]/70">
          <div className="flex items-center gap-3 px-1.5 mb-3">
            <div className="h-9 w-9 rounded-xl bg-[#0E6B53] border border-white/15 text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {getInitials(user.name)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">
                {user.name}
              </p>
              <p className="text-[11px] text-[#9BBAB0] truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-[#CBE0D9] bg-white/[0.06] hover:bg-white/15 hover:text-white transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar & Drawer */}
      <div className="md:hidden fixed top-0 inset-x-0 z-30 h-14 bg-[#072D24] text-white border-b border-white/10 flex items-center justify-between px-4">
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-sm">
          <span className="h-7 w-7 rounded-lg bg-white/10 border border-white/15 text-white flex items-center justify-center">
            <ShieldCheck className="h-4 w-4" />
          </span>
          ViralDocs
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation"
          className="p-2 rounded-lg bg-white/10 text-white"
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-20 bg-black/50 backdrop-blur-[1px]"
          onClick={() => setMobileOpen(false)}
        >
          <div
            className="w-72 h-full bg-[#072D24] text-white border-r border-white/10 pt-16 p-4 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <nav className="space-y-1.5 mt-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                      active
                        ? 'bg-white text-[#073B2F]'
                        : 'text-[#CBE0D9] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className="pt-4 border-t border-white/10">
              <div className="mb-3 px-1">
                <p className="text-xs font-semibold text-white truncate">
                  {user.name}
                </p>
                <p className="text-[11px] text-[#9BBAB0] truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-white/10 text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 md:pl-60 pt-14 md:pt-0 min-w-0">
        {children}
      </main>
    </div>
  );
}
