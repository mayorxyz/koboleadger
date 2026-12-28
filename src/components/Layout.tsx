import { useState, type ReactNode } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import {
  Home,
  ShoppingBag,
  Package,
  ReceiptText,
  BarChart3,
  Settings,
  WifiOff,
  RefreshCw,
  HelpCircle,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, SETTING_KEYS } from '../db/schema';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useSWUpdate } from '../hooks/useSWUpdate';
import { PWAInstallButton } from './PWAInstallButton';
import { HelpGuideSheet } from './HelpGuideSheet';

const DESKTOP_NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/sell', label: 'Sell', icon: ShoppingBag, end: false },
  { to: '/products', label: 'Products', icon: Package, end: false },
  { to: '/sales', label: 'Sales', icon: ReceiptText, end: false },
  { to: '/reports', label: 'Reports', icon: BarChart3, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

const MOBILE_NAV_ITEMS = DESKTOP_NAV_ITEMS.filter((item) => item.to !== '/settings');

export function Layout({ children }: { children: ReactNode }) {
  const isOnline = useOnlineStatus();
  const { needRefresh, applyUpdate, dismiss } = useSWUpdate();
  const location = useLocation();
  const [helpOpen, setHelpOpen] = useState(false);

  const shopNameRecord = useLiveQuery(() => db.settings.get(SETTING_KEYS.SHOP_NAME), []);
  const shopName = shopNameRecord?.value?.trim() || 'KoboLedger';

  const isSellScreen = location.pathname.startsWith('/sell');

  return (
    <div className="min-h-dvh bg-[#F7F8FA] text-[#0F172A] dark:bg-[#0B1120] dark:text-[#F1F5F9]">
      {/* Fixed Desktop Sidebar */}
      <aside className="no-print hidden border-r border-[#E2E8F0] bg-white md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-64 md:flex-col dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="flex h-16 shrink-0 items-center border-b border-[#E2E8F0] px-6 dark:border-slate-800">
          <Link
            to="/"
            className="truncate text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap dark:text-slate-100"
          >
            {shopName}
          </Link>
        </div>

        <nav
          className="no-scrollbar flex-1 space-y-1.5 overflow-y-auto p-3.5"
          aria-label="Main navigation"
        >
          {DESKTOP_NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-[44px] items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                  isActive
                    ? 'bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'text-[#475569] hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="shrink-0 space-y-2.5 border-t border-[#E2E8F0] p-4 dark:border-slate-800">
          {!isSellScreen && (
            <Link
              to="/sell"
              className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#065F46] px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#047857] whitespace-nowrap dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              New sale
            </Link>
          )}
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#475569] transition-colors duration-150 hover:bg-slate-50 hover:text-[#0F172A] whitespace-nowrap dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <HelpCircle className="h-4 w-4 shrink-0" />
            Quick help
          </button>
        </div>
      </aside>

      {/* Main Column offset by fixed sidebar width on desktop */}
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col md:pl-64">
        {/* Offline Banner (only rendered when actually offline) */}
        {!isOnline && (
          <div
            className="no-print flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-[#92400E] sm:px-4 sm:py-2.5 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-200"
            role="status"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Offline — sales and stock changes are still saved on this device.</span>
          </div>
        )}

        {/* Service Worker Update Prompt (never interrupts mid-sale with auto-reload) */}
        {needRefresh && (
          <div
            className="no-print flex flex-wrap items-center justify-between gap-2.5 border-b border-emerald-200 bg-[#ECFDF5] px-3 py-2 text-xs text-[#065F46] sm:px-4 sm:py-2.5 sm:text-sm dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-200"
            role="status"
          >
            <div className="flex items-center gap-2 font-medium">
              <RefreshCw className="h-4 w-4 shrink-0" />
              <span>A new version is ready.</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={dismiss}
                className="min-h-[44px] rounded-lg px-3 py-1 text-xs font-medium text-[#065F46] transition-colors duration-150 hover:bg-emerald-100 whitespace-nowrap dark:text-emerald-200 dark:hover:bg-emerald-900/60"
              >
                Later
              </button>
              <button
                type="button"
                onClick={applyUpdate}
                className="min-h-[44px] rounded-lg bg-[#065F46] px-3.5 py-1 text-xs font-medium text-white transition-colors duration-150 hover:bg-[#047857] whitespace-nowrap dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                Update now
              </button>
            </div>
          </div>
        )}

        {/* Compact Mobile Top Header with safe-area top inset */}
        <header className="no-print sticky top-0 z-20 flex min-h-[3.5rem] items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white px-3 pt-[env(safe-area-inset-top,0px)] sm:px-4 md:hidden dark:border-slate-800 dark:bg-[#0F172A]">
          <Link
            to="/"
            className="min-w-0 truncate text-base font-bold tracking-tight text-[#0F172A] dark:text-slate-100"
          >
            {shopName}
          </Link>
          <div className="flex shrink-0 items-center gap-1.5">
            {!isSellScreen && (
              <Link
                to="/sell"
                className="inline-flex min-h-[40px] shrink-0 items-center rounded-lg bg-[#065F46] px-3 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-[#047857] whitespace-nowrap dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                New sale
              </Link>
            )}
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Quick help guide"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[#475569] transition-colors duration-150 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <HelpCircle className="h-5 w-5" />
            </button>
            <Link
              to="/settings"
              aria-label="Settings"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[#475569] transition-colors duration-150 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Settings className="h-5 w-5" />
            </Link>
          </div>
        </header>

        {/* Scrollable Viewport — reserves space for fixed bottom nav + safe area */}
        <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-3 py-4 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:px-6 md:px-8 md:py-8 md:pb-12">
          {children}
        </main>
      </div>

      {/* Fixed Mobile Bottom Tab Bar respecting safe areas */}
      <nav
        aria-label="Mobile navigation"
        className="no-print fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 items-center border-t border-[#E2E8F0] bg-white pb-[env(safe-area-inset-bottom,0px)] md:hidden dark:border-slate-800 dark:bg-[#0F172A]"
      >
        {MOBILE_NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex h-16 min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap ${
                isActive
                  ? 'text-[#065F46] dark:text-emerald-400'
                  : 'text-[#64748B] dark:text-slate-400'
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <HelpGuideSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
