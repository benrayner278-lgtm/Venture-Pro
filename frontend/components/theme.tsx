// Shared look for the signed-in app: a palette, page headers, collapsible sections and form styles.
// Every page uses these, so moving between pages keeps the same feel. Surfaces use fills and soft shadows rather than outlines.
import type { ReactNode } from 'react';

// Text drawn on top of a coloured fill.
export const INK = '#1d1a16';

export const ACCENT = {
  tomato: '#ef6b4a',
  butter: '#f7d25e',
  sage: '#a8d5a2',
  sky: '#8fc1ef',
  lilac: '#c9a0d4',
  peach: '#f6b89a',
} as const;

export type Accent = keyof typeof ACCENT;

// Each area of the app has its own colour. The sidebar and the page header use the same one.
export const NAV_ACCENT: Record<string, Accent> = {
  '/progress': 'butter',
  '/dashboard': 'sky',
  '/website-builder': 'sky',
  '/contact-details': 'sage',
  '/email': 'lilac',
  '/domain': 'peach',
  '/bookings': 'sage',
  '/payments': 'butter',
  '/settings': 'lilac',
  '/shop': 'tomato',
  '/logo-builder': 'tomato',
  '/billing': 'peach',
  '/business-plan': 'butter',
  '/projects': 'sage',
  '/analytics': 'sky',
};

// Fields are filled, not outlined. The focus shows as a soft lift and a coloured ring.
export const inputClass =
  'w-full rounded-xl bg-white/[0.07] px-4 py-3 text-gray-100 placeholder-gray-500 outline-none transition focus:bg-white/[0.11] focus:ring-2 focus:ring-[#8fc1ef]/60';
export const labelClass = 'block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2';
export const cardClass = 'rounded-2xl bg-white/[0.04] p-6 shadow-[0_24px_48px_-32px_rgba(0,0,0,0.9)]';

// A button filled with an area's colour.
export const solidButton = (accent: string) => ({ background: accent, color: INK });

// The top of every signed-in page. A colour wash with a soft glow, and no rule underneath.
export function PageHeader({
  title,
  subtitle,
  accent,
  children,
}: {
  title: string;
  subtitle?: string;
  accent: Accent;
  children?: ReactNode;
}) {
  const colour = ACCENT[accent];
  return (
    <header
      className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden px-4 py-7 md:px-8"
      style={{ background: `linear-gradient(115deg, ${colour}40 0%, ${colour}14 42%, transparent 78%)` }}
    >
      <span aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full opacity-40 blur-3xl" style={{ background: colour }} />
      <div className="relative min-w-0">
        <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-white">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colour, boxShadow: `0 0 12px ${colour}` }} />
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-xs text-gray-200 md:text-sm">{subtitle}</p>}
      </div>
      {children && <div className="relative">{children}</div>}
    </header>
  );
}

// A collapsible section on a tinted surface. Native <details> keeps it accessible and needs no state.
export function Section({ title, summary, accent, defaultOpen = false, children }: { title: string; summary: string; accent: string; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details open={defaultOpen} className="group overflow-hidden rounded-2xl shadow-[0_24px_48px_-32px_rgba(0,0,0,0.9)]" style={{ background: `${accent}14` }}>
      <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 transition hover:brightness-110 [&::-webkit-details-marker]:hidden" style={{ background: `linear-gradient(90deg, ${accent}30, transparent 70%)` }}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: accent }}>
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: INK }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-white">{title}</span>
          <span className="mt-0.5 block truncate text-xs text-gray-200">{summary}</span>
        </span>
        <svg className="h-4 w-4 shrink-0 text-gray-200 transition-transform group-open:rotate-180" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M5 8l5 5 5-5" />
        </svg>
      </summary>
      <div className="space-y-5 bg-black/25 px-5 py-5">{children}</div>
    </details>
  );
}

// A selectable card. When picked it fills with the colour and shows a check dot.
export function Choice({ active, accent, onClick, children }: { active: boolean; accent: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="relative flex flex-col rounded-xl p-4 text-left transition hover:bg-white/[0.08]"
      style={{ background: active ? `${accent}2e` : 'rgba(255,255,255,0.04)' }}
    >
      {active && <span className="absolute right-3 top-3 h-3 w-3 rounded-full" style={{ background: accent, boxShadow: `0 0 10px ${accent}` }} />}
      {children}
    </button>
  );
}
