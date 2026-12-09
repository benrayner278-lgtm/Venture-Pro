'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { apiFetch, clearSession } from '@/lib/api';
import { ChatHistoryPanel } from './ChatHistory';
import { ACCENT, INK, NAV_ACCENT, PAPER, isDark } from './theme';

// One distinct line icon per area, so no two menu items look alike.
const ICON_PATHS: Record<string, string[]> = {
  flag: ['M5 21V4', 'M5 4h12l-2 4 2 4H5'],
  chat: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  layout: ['M3 4h18v16H3z', 'M3 9h18', 'M9 9v11'],
  user: ['M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M4 21a8 8 0 0 1 16 0'],
  mail: ['M3 5h18v14H3z', 'M3 7l9 6 9-6'],
  inbox: ['M3 5h18v14H3z', 'M3 13h5l2 3h4l2-3h5'],
  link: ['M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1', 'M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1'],
  card: ['M2 6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z', 'M2 10h20', 'M6 15h4'],
  sliders: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M1 14h6', 'M9 8h6', 'M17 16h6'],
  bag: ['M5 7h14l-1 13H6z', 'M9 7V5a3 3 0 0 1 6 0v2'],
  pen: ['M4 20h4L19 9l-4-4L4 16z', 'M13 7l4 4'],
  receipt: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6', 'M9 12h6'],
};

function NavIcon({ name, colour }: { name: string; colour: string }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ background: colour, color: isDark(colour) ? PAPER : INK }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICON_PATHS[name].map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}

export default function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  // On phones the sidebar is a drawer that opens from the top bar. On desktop it is always shown.
  const [open, setOpen] = useState(false);
  // The chat history panel opens from the Chat tab, beside the sidebar.
  const [historyOpen, setHistoryOpen] = useState(false);
  // Read after the first render, so the server and the browser show the same text.
  const [userName, setUserName] = useState('Account');
  useEffect(() => {
    setUserName(localStorage.getItem('userName') || 'Account');
  }, []);

  const handleLogout = () => {
    clearSession();
    apiFetch('/api/auth/logout', { method: 'POST', redirectOn401: false, keepalive: true }).catch(() => {});
    router.push('/');
  };

  const isActive = (href: string) => pathname === href;

  const navItems = [
    // In the order of the guided journey: idea and plan, website, booking, payments. Tools come after.
    { href: '/progress', label: 'Progress', icon: 'flag' },
    { href: '/dashboard', label: 'Chat', icon: 'chat' },
    { href: '/website-builder', label: 'Website Builder', icon: 'layout' },
    { href: '/contact-details', label: 'Contact details', icon: 'user' },
    { href: '/domain', label: 'Domain', icon: 'link' },
    { href: '/email', label: 'Email', icon: 'mail' },
    { href: '/enquiries', label: 'Enquiries', icon: 'inbox' },
    { href: '/payments', label: 'Payments', icon: 'card' },
    { href: '/settings', label: 'Settings', icon: 'sliders' },
    { href: '/shop', label: 'Shop', icon: 'bag' },
    { href: '/logo-builder', label: 'Logo Builder', icon: 'pen' },
    { href: '/billing', label: 'Billing', icon: 'receipt' },
  ];

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 bg-black px-4 md:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          className="-ml-2 flex h-10 w-10 items-center justify-center rounded-lg text-gray-200 transition hover:bg-white/[0.06]"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <span className="text-[15px] font-semibold tracking-tight text-white">Venture-Pro</span>
      </div>

      {historyOpen && <ChatHistoryPanel onClose={() => setHistoryOpen(false)} />}

      {open && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[#11152a] transition-transform duration-200 md:static md:self-stretch md:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        >
        <div className="px-6 pt-7 pb-6">
          <Link href="/dashboard" className="flex items-center gap-3 group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/venture-pro-mark-light.svg" width={36} height={36} alt="" className="w-9 h-9 shrink-0" />
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Venture-Pro</h2>
              <p className="text-[11px] uppercase tracking-[0.14em] text-gray-500">AI Builder</p>
            </div>
          </Link>
        </div>

        <nav className="flex-1 px-3 space-y-0.5">
          {navItems.map((item) => {
            const active = isActive(item.href);
            const colour = ACCENT[NAV_ACCENT[item.href] ?? 'sky'];
            return (
              <div key={item.href} className="relative">
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm transition-colors ${
                    active ? 'font-semibold text-[#f3efe6]' : 'text-gray-300 hover:text-white'
                  }`}
                  style={active ? { background: `${colour}40` } : undefined}
                  onMouseEnter={(e) => {
                    if (!active) e.currentTarget.style.background = `${colour}1f`;
                  }}
                  onMouseLeave={(e) => {
                    if (!active) e.currentTarget.style.background = '';
                  }}
                >
                  <NavIcon name={item.icon} colour={colour} />
                  <span>{item.label}</span>
                </Link>
              {item.href === '/dashboard' && (
                <button
                  type="button"
                  onClick={() => setHistoryOpen((value) => !value)}
                  aria-label="Chat history"
                  aria-expanded={historyOpen}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-gray-400 transition hover:bg-white/[0.06] hover:text-gray-100"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              )}
              </div>
            );
          })}
        </nav>

        <div className="px-4 pb-5 pt-4 space-y-3">
          <div className="px-2">
            <p className="text-[11px] uppercase tracking-[0.12em] text-gray-500">Signed in as</p>
            <p className="text-sm text-gray-200 truncate">
              {userName}
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full rounded-lg bg-white/[0.06] px-4 py-2 text-sm font-medium text-gray-200 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
          >
            Log out
          </button>
        </div>
      </aside>
    </>
  );
}
