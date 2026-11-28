'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import {
  LayoutDashboard,
  TrendingUp,
  ShoppingBasket,
  Receipt,
  Users,
  History,
  Settings,
  LogOut,
  Leaf,
} from 'lucide-react';

const navItems = [
  { label: 'Home', href: '/ledger', icon: LayoutDashboard },
  { label: 'Sales', href: '/ledger/sales', icon: TrendingUp },
  { label: 'Buying', href: '/ledger/buying', icon: ShoppingBasket },
  { label: 'Expenses', href: '/ledger/expenses', icon: Receipt },
  { label: 'Partners', href: '/ledger/partners', icon: Users },
  { label: 'Changes', href: '/ledger/changes', icon: History },
];

const settingsItem = { label: 'Settings', href: '/ledger/settings', icon: Settings };

function isActivePath(pathname: string, href: string) {
  return href === '/ledger' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({ item, pathname }: { item: (typeof navItems)[0]; pathname: string }) {
  const isActive = isActivePath(pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={`flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold transition-all ${
        isActive
          ? 'bg-gradient-hero text-white shadow-soft'
          : 'text-foreground/70 hover:text-foreground hover:bg-primary/5'
      }`}
    >
      <Icon size={18} />
      {item.label}
    </Link>
  );
}

interface Props {
  role: 'ADMIN' | 'PARTNER';
  userName: string;
}

export default function LedgerSidebar({ role, userName }: Props) {
  const pathname = usePathname();

  const sidebar = (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 py-6 mb-2">
        <div className="w-9 h-9 rounded-xl overflow-hidden bg-primary/10 relative flex-shrink-0">
          <Image src="/logo-lovable.png" alt="Talari Farms" fill className="object-cover" sizes="36px" />
        </div>
        <div className="flex flex-col leading-none">
          <span className="text-sm font-bold tracking-wide text-foreground">TALARI FARMS</span>
          <span className="text-[10px] text-muted-foreground font-medium tracking-widest uppercase">Ledger</span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex flex-col gap-1 px-3 flex-1">
        {navItems.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} />
        ))}
      </nav>

      {role === 'ADMIN' && (
        <div className="px-3 mt-4">
          <NavLink item={settingsItem} pathname={pathname} />
        </div>
      )}

      {/* User + signout */}
      <div className="px-3 py-4 border-t border-border/40 mt-4">
        <div className="glass-card rounded-2xl p-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-gradient-hero flex items-center justify-center flex-shrink-0">
            <Leaf size={14} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-foreground truncate">{userName}</p>
            <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">{role}</p>
          </div>
          <button
            onClick={() => signOut({ callbackUrl: '/ledger/login' })}
            className="text-muted-foreground hover:text-red-500 transition-colors"
            title="Sign out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-60 min-h-screen bg-gradient-warm border-r border-border/40 fixed left-0 top-0 z-40">
        {sidebar}
      </aside>

      {/* Mobile header */}
      <header className="lg:hidden fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 py-3 bg-background/85 backdrop-blur-md border-b border-border/40">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl overflow-hidden bg-primary/10 relative shrink-0">
            <Image src="/logo-lovable.png" alt="" fill className="object-cover" sizes="32px" />
          </div>
          <span className="text-sm font-bold text-foreground truncate whitespace-nowrap">Talari Farms</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {role === 'ADMIN' && (
            <Link
              href="/ledger/settings"
              aria-label="Settings"
              title="Settings"
              className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <Settings size={18} />
            </Link>
          )}
          <button
            onClick={() => signOut({ callbackUrl: '/ledger/login' })}
            aria-label="Sign out"
            title="Sign out"
            className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:text-red-500 hover:bg-muted transition-colors"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Mobile tab bar */}
      <nav
        aria-label="Ledger"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-background/90 backdrop-blur-md border-t border-border/40 pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="flex">
          {navItems.map((item) => {
            const isActive = isActivePath(pathname, item.href);
            const Icon = item.icon;
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex flex-col items-center gap-1 pt-2.5 pb-2 text-[11px] font-semibold transition-colors ${
                    isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span
                    aria-hidden
                    className={`absolute top-0 h-0.5 w-8 rounded-full bg-primary transition-opacity ${isActive ? 'opacity-100' : 'opacity-0'}`}
                  />
                  <Icon size={20} strokeWidth={isActive ? 2.25 : 1.75} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
