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
  Menu,
  X,
  ChevronRight,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, SETTING_KEYS } from '../db/schema';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useSWUpdate } from '../hooks/useSWUpdate';
import { PWAInstallButton } from './PWAInstallButton';
import { HelpGuideSheet } from './HelpGuideSheet';
import { Stamp } from './PaperMarks';

const DESKTOP_NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/sell', label: 'Sell', icon: ShoppingBag, end: false },
  { to: '/products', label: 'Products', icon: Package, end: false },
  { to: '/sales', label: 'Sales', icon: ReceiptText, end: false },
  { to: '/reports', label: 'Reports', icon: BarChart3, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

// Exactly 5 items on mobile: Home, Sell, Products, Sales, More
const MOBILE_PRIMARY_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/sell', label: 'Sell', icon: ShoppingBag, end: false },
  { to: '/products', label: 'Products', icon: Package, end: false },
  { to: '/sales', label: 'Sales', icon: ReceiptText, end: false },
];

export function Layout({ children }: { children: ReactNode }) {
  const isOnline = useOnlineStatus();
  const { needRefresh, applyUpdate, dismiss } = useSWUpdate();
  const location = useLocation();
  const [helpOpen, setHelpOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const shopNameRecord = useLiveQuery(() => db.settings.get(SETTING_KEYS.SHOP_NAME), []);
  const shopName = shopNameRecord?.value?.trim() || 'KoboLedger';

  const isSellScreen = location.pathname.startsWith('/sell');
  const isMoreActive =
    location.pathname.startsWith('/reports') ||
    location.pathname.startsWith('/settings');

  return (
    <div className="min-h-dvh text-[var(--ink)]">
      {/* Printed Receipt Desktop Sidebar */}
      <aside className="no-print paper-sidebar hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-52 lg:w-56 md:flex-col">
        <div className="shrink-0 border-b-[1.5px] border-dotted border-[var(--ink)] px-4 py-3.5">
          <Link to="/" className="block min-w-0">
            <span className="font-mono block text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[var(--ink-muted)]">
              *** SHOP LEDGER ***
            </span>
            <span className="font-mono mt-0.5 block truncate text-base font-bold tracking-tight text-[var(--ink)]">
              {shopName}
            </span>
          </Link>
        </div>

        <nav
          className="no-scrollbar flex-1 space-y-1 overflow-y-auto px-2.5 py-3"
          aria-label="Main navigation"
        >
          {DESKTOP_NAV_ITEMS.map(({ to, label, icon: Icon, end }, idx) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `pressable flex min-h-[40px] items-center justify-between gap-2 rounded-[2px] border-[1.5px] px-2.5 font-mono text-[11px] uppercase tracking-[0.06em] whitespace-nowrap ${
                  isActive
                    ? 'border-[var(--ink)] bg-[var(--ink)] font-bold text-[var(--paper)]'
                    : 'border-transparent text-[var(--ink-soft)] hover:border-dashed hover:border-[var(--ink)]'
                }`
              }
            >
              <span className="flex items-center gap-2">
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
              </span>
              <span className="text-[9.5px] opacity-60">0{idx + 1}</span>
            </NavLink>
          ))}
        </nav>

        <div className="shrink-0 space-y-2 border-t-[1.5px] border-dotted border-[var(--ink)] p-3">
          {!isSellScreen && (
            <Link
              to="/sell"
              className="ink-btn flex min-h-[42px] w-full items-center justify-center rounded-[2px] px-3 text-[11px] uppercase tracking-[0.08em] whitespace-nowrap"
            >
              + Record sale
            </Link>
          )}
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="paper-btn flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[2px] px-2.5 text-[11px] uppercase tracking-[0.06em] whitespace-nowrap"
          >
            <HelpCircle className="h-3.5 w-3.5 shrink-0" />
            Help guide
          </button>
          <p className="pt-0.5 text-center font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {isOnline ? 'Local · Ready' : 'Offline · Saved locally'}
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col md:pl-52 lg:pl-56">
        {/* Stamped Offline Banner */}
        {!isOnline && (
          <div
            className="no-print flex flex-wrap items-center justify-center gap-2 border-b-[1.5px] border-dotted border-[var(--ink)] bg-[var(--paper-alt)] px-3 py-2 text-xs font-mono text-[var(--ink)] sm:px-4"
            role="status"
          >
            <Stamp variant="solid" size="xs">
              Offline
            </Stamp>
            <span className="flex items-center gap-1.5 text-[11px] font-medium">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              Everything is saved on this device.
            </span>
          </div>
        )}

        {/* Update Ready Banner */}
        {needRefresh && (
          <div
            className="no-print flex flex-wrap items-center justify-between gap-2.5 border-b-[1.5px] border-[var(--ink)] bg-[var(--paper-alt)] px-3 py-2 font-mono text-xs text-[var(--ink)] sm:px-4"
            role="status"
          >
            <div className="flex items-center gap-2 font-bold uppercase tracking-[0.06em]">
              <RefreshCw className="h-3.5 w-3.5 shrink-0" />
              <span>Update ready</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={dismiss}
                className="paper-btn min-h-[40px] rounded-[2px] px-3 text-[11px] uppercase whitespace-nowrap"
              >
                Later
              </button>
              <button
                type="button"
                onClick={applyUpdate}
                className="ink-btn min-h-[40px] rounded-[2px] px-3.5 text-[11px] uppercase whitespace-nowrap"
              >
                Update now
              </button>
            </div>
          </div>
        )}

        {/* Crisp Single-Row Mobile Paper Header */}
        <header className="no-print sticky top-0 z-20 flex min-h-[3.1rem] items-center justify-between gap-2 border-b-[1.5px] border-[var(--ink)] bg-[var(--paper)] px-3 pt-[env(safe-area-inset-top,0px)] sm:px-4 md:hidden">
          <Link to="/" className="min-w-0 flex-1">
            <span className="font-mono block truncate text-xs font-bold uppercase tracking-[0.04em] text-[var(--ink)] sm:text-sm">
              {shopName}
            </span>
          </Link>
          {!isSellScreen && (
            <Link
              to="/sell"
              className="ink-btn inline-flex min-h-[36px] shrink-0 items-center rounded-[2px] px-2.5 text-[10px] uppercase tracking-[0.05em] whitespace-nowrap sm:min-h-[40px] sm:px-3 sm:text-[11px]"
            >
              + Sell
            </Link>
          )}
        </header>

        {/* Scrollable Content */}
        <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 overflow-x-clip px-3 py-3.5 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] min-[380px]:px-3.5 sm:px-5 sm:py-5 md:px-6 lg:px-8 md:py-6 md:pb-10">
          {children}
        </main>
      </div>

      {/* Fixed Mobile Bottom Bar (5 items max: Home, Sell, Products, Sales, More) */}
      <nav
        aria-label="Mobile navigation"
        className="no-print fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 items-center border-t-[1.5px] border-[var(--ink)] bg-[var(--paper)] pb-[env(safe-area-inset-bottom,0px)] md:hidden"
      >
        {MOBILE_PRIMARY_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex h-14 min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden px-0.5 font-mono text-[clamp(8px,2.45vw,10px)] uppercase tracking-tight min-[380px]:tracking-[0.03em] whitespace-nowrap border-r border-dotted border-[var(--rule-soft)] last:border-r-0 transition-colors ${
                isActive
                  ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                  : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="max-w-full truncate">{label}</span>
          </NavLink>
        ))}

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          className={`flex h-14 min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden px-0.5 font-mono text-[clamp(8px,2.45vw,10px)] uppercase tracking-tight min-[380px]:tracking-[0.03em] whitespace-nowrap transition-colors ${
            moreOpen || isMoreActive
              ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
              : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
          }`}
        >
          <Menu className="h-4 w-4 shrink-0" />
          <span className="max-w-full truncate">More</span>
        </button>
      </nav>

      {/* Mobile "More" Receipt Sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] md:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="more-menu-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="sheet-enter paper-sheet w-full max-w-lg border-b-0 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-none">
            <div className="mx-auto mb-3 h-1 w-10 bg-[var(--ink)]" />
            <div className="flex items-center justify-between pb-3 border-b-[1.5px] border-dotted border-[var(--ink)]">
              <h2
                id="more-menu-title"
                className="font-mono text-sm font-bold uppercase tracking-[0.12em] text-[var(--ink)]"
              >
                *** More Options ***
              </h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="paper-btn flex h-11 w-11 items-center justify-center rounded-[2px]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="divide-y divide-dotted divide-[var(--ink)]">
              <Link
                to="/reports"
                onClick={() => setMoreOpen(false)}
                className="pressable flex min-h-[56px] items-center justify-between gap-3 px-1 text-sm font-semibold text-[var(--ink)]"
              >
                <span className="flex items-center gap-3">
                  <BarChart3 className="h-4 w-4 shrink-0" />
                  <span>Reports &amp; Daily closing</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" />
              </Link>

              <Link
                to="/settings"
                onClick={() => setMoreOpen(false)}
                className="pressable flex min-h-[56px] items-center justify-between gap-3 px-1 text-sm font-semibold text-[var(--ink)]"
              >
                <span className="flex items-center gap-3">
                  <Settings className="h-4 w-4 shrink-0" />
                  <span>Settings &amp; Back up</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" />
              </Link>

              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setHelpOpen(true);
                }}
                className="pressable flex min-h-[56px] w-full items-center justify-between gap-3 px-1 text-left text-sm font-semibold text-[var(--ink)]"
              >
                <span className="flex items-center gap-3">
                  <HelpCircle className="h-4 w-4 shrink-0" />
                  <span>Help guide (sell, restock, back up)</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" />
              </button>
            </div>

            <div className="mt-3 pt-3 dotted-rule">
              <PWAInstallButton variant="settings" />
            </div>
          </div>
        </div>
      )}

      <HelpGuideSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
