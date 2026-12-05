"use client";

import { memo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  Clock,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Search,
  User,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", shortLabel: "Home", icon: LayoutDashboard },
  { href: "/calendar", label: "Attendance Calendar", shortLabel: "Calendar", icon: CalendarDays },
  { href: "/timetable", label: "Timetable", shortLabel: "Timetable", icon: Clock },
  { href: "/discover", label: "Discover", shortLabel: "Discover", icon: Search },
  { href: "/profile", label: "Profile", shortLabel: "Profile", icon: User },
] as const;

interface AppNavProps {
  fullName?: string;
  attendlyId?: string;
}

export const AppNav = memo(function AppNav({ fullName, attendlyId }: AppNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-5">
          <Link href="/dashboard" className="flex items-center gap-2 font-bold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </span>
            <span className="text-lg tracking-tight">Attendly</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {attendlyId && (
            <span className="hidden rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 lg:inline-block">
              {attendlyId}
            </span>
          )}
          {fullName && (
            <span className="hidden text-sm font-medium text-slate-700 xl:inline-block">
              {fullName}
            </span>
          )}
          <button
            type="button"
            disabled={signingOut}
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">{signingOut ? "Signing out..." : "Sign out"}</span>
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Nav */}
      <nav
        className="grid grid-cols-5 border-t border-slate-100 px-1 py-1.5 md:hidden"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[11px] font-medium ${
                active ? "bg-indigo-50 text-indigo-700" : "text-slate-600"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
});
