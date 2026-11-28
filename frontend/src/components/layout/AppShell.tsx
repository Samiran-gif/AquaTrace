import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  ClipboardCheck,
  Droplets,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Map as MapIcon,
  Menu,
  X,
} from "lucide-react";
import { api } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { DisclaimerBanner } from "../ui/States";

const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/map", label: "Network Map", icon: MapIcon, end: false },
  { to: "/sensors", label: "Sensors", icon: Activity, end: false },
  { to: "/detections", label: "Detections", icon: AlertTriangle, end: false },
  { to: "/priorities", label: "Priorities", icon: ListOrdered, end: false },
  { to: "/inspections", label: "Inspections", icon: ClipboardCheck, end: false },
  { to: "/alerts", label: "Alerts", icon: Bell, end: false },
  { to: "/analytics", label: "Analytics", icon: BarChart3, end: false },
];

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();
  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    retry: 1,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const navContent = (
    <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3 py-4">
      {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "bg-sky-50 text-sky-800 border border-sky-200"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent"
            }`
          }
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col border-r border-slate-200 bg-white">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-sky-700 text-white">
            <Droplets className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-slate-900">AquaTrace</p>
            <p className="text-[11px] text-slate-500">Asset Intelligence</p>
          </div>
        </div>
        {navContent}
        <div className="border-t border-slate-200 p-3 text-xs text-slate-500 space-y-3">
          {user && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-800">{user.username}</p>
                <p className="capitalize text-[11px] text-slate-500">{user.role}</p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                aria-label="Sign out"
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-3 w-3" />
                Sign out
              </button>
            </div>
          )}
          <div>
            <div className="flex items-center justify-between">
              <span>API Status</span>
              {healthQuery.isSuccess ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {healthQuery.data.status}
                </span>
              ) : healthQuery.isError ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
                  <span className="h-2 w-2 rounded-full bg-red-500" />
                  offline
                </span>
              ) : (
                <span>checking…</span>
              )}
            </div>
            {healthQuery.data && (
              <p className="mt-1 font-mono text-[11px] text-slate-400">
                v{healthQuery.data.version}
              </p>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 flex w-64 flex-col bg-white border-r border-slate-200">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <div className="flex items-center gap-2">
                <Droplets className="h-5 w-5 text-sky-700" />
                <span className="text-sm font-semibold">AquaTrace</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-sm font-semibold text-slate-800">
              Municipal Water-Network Operations Console
            </h1>
          </div>
          <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
            SIMULATED DATA
          </span>
        </header>

        <main className="flex-1 p-4 lg:p-6 space-y-4 max-w-7xl w-full mx-auto">
          <DisclaimerBanner />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
