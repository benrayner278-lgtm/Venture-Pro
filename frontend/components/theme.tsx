// Shared look for the signed-in app: a palette, page headers, collapsible sections and form styles.
// Every page uses these, so moving between pages keeps the same feel. Surfaces are flat: cream cards on a pale blue ground.
import type { ReactNode } from 'react';

// Text on a light coloured fill.
export const INK = '#1d1a16';
// Text on a dark coloured fill.
export const PAPER = '#fffdf8';

// The palette from the coloured windows on the landing page.
export const ACCENT = {
  tomato: '#ef6b4a',
  butter: '#f7d25e',
  sage: '#a8d5a2',
  sky: '#8fc1ef',
  plum: '#6d3f78',
  ink: '#1f1d1a',
} as const;

export type Accent = keyof typeof ACCENT;

// Each area of the app has its own colour. The sidebar and the page header use the same one.
export const NAV_ACCENT: Record<string, Accent> = {
  '/progress': 'butter',
  '/dashboard': 'sky',
  '/website-builder': 'sky',
  '/contact-details': 'sage',
  '/email': 'plum',
  '/domain': 'ink',
  '/payments': 'butter',
  '/settings': 'plum',
  '/shop': 'tomato',
  '/logo-builder': 'tomato',
  '/billing': 'butter',
  '/business-plan': 'butter',
  '/projects': 'sage',
  '/analytics': 'sky',
};

// Colours dark enough that text on them should be cream rather than ink.
export const isDark = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
};

// Fields are filled, not outlined. The focus shows as a soft lift and a coloured ring.
export const inputClass =
  'w-full rounded-xl bg-[#232a40] px-4 py-3 text-gray-100 placeholder-gray-500 outline-none transition focus:bg-[#2a3249] focus:ring-2 focus:ring-[#8fc1ef]';
export const labelClass = 'block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2';
export const cardClass = 'rounded-2xl bg-[#1c2236] p-6';

// A button filled with an area's colour. The text switches to cream on the dark colours.
export const solidButton = (accent: string) => ({ background: accent, color: isDark(accent) ? PAPER : INK });

// The top of every signed-in page: a flat heading with a small square in the area's colour.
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
    <header className="flex flex-wrap items-center justify-between gap-4 px-4 pb-2 pt-7 md:px-8">
      <div className="min-w-0">
        <h1 className="font-display flex items-center gap-3 text-3xl text-white md:text-4xl">
          <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: colour }} />
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-xs text-gray-200 md:text-sm">{subtitle}</p>}
      </div>
      {children && <div>{children}</div>}
    </header>
  );
}

// A collapsible section on a flat tinted surface. Native <details> keeps it accessible and needs no state.
export function Section({ title, summary, accent, defaultOpen = false, children }: { title: string; summary: string; accent: string; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details open={defaultOpen} className="group overflow-hidden rounded-2xl" style={{ background: `${accent}2e` }}>
      <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 transition hover:brightness-95 [&::-webkit-details-marker]:hidden">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: accent }}>
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: isDark(accent) ? PAPER : INK }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-white">{title}</span>
          <span className="mt-0.5 block truncate text-xs text-gray-300">{summary}</span>
        </span>
        <svg className="h-4 w-4 shrink-0 text-gray-300 transition-transform group-open:rotate-180" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M5 8l5 5 5-5" />
        </svg>
      </summary>
      <div className="space-y-5 bg-[#1c2236] px-5 py-5">{children}</div>
    </details>
  );
}

// A selectable card. When picked it takes on the colour and shows a small square.
export function Choice({ active, accent, onClick, children }: { active: boolean; accent: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="relative flex flex-col rounded-xl p-4 text-left transition hover:brightness-95"
      style={{ background: active ? `${accent}55` : '#232a40' }}
    >
      {active && <span className="absolute right-3 top-3 h-3 w-3 rounded-sm" style={{ background: accent }} />}
      {children}
    </button>
  );
}
