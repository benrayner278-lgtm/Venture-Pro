'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Sidebar from '@/components/Sidebar';
import Celebration from '@/components/Celebration';
import { apiFetch } from '@/lib/api';
import { PageHeader } from '@/components/theme';

type Step = {
  key: string;
  title: string;
  description: string;
  done: boolean;
  state: 'done' | 'next' | 'todo' | 'locked';
  href: string;
  action: string;
  requiredPlan?: string;
};
type Journey = { steps: Step[]; doneCount: number; total: number; nextKey: string | null; plan: string };

const STATE_LABEL: Record<Step['state'], string> = {
  done: 'Done',
  next: 'Next',
  todo: 'To do',
  locked: 'Needs a plan upgrade',
};

export default function StartPage() {
  const [journey, setJourney] = useState<Journey | null>(null);
  const [error, setError] = useState('');
  // Set when a site was just published from the website builder. Shown once, then cleared.
  const [celebrateUrl, setCelebrateUrl] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ days: { day: string; visits: number }[]; enquiries: number; bookings: number } | null>(null);

  // Read once the page has loaded. A publish that just happened shows its congratulations here.
  const takeCelebration = () => {
    try {
      const url = localStorage.getItem('vp-celebrate');
      if (url) {
        localStorage.removeItem('vp-celebrate');
        setCelebrateUrl(url);
      }
    } catch {
      /* private browsing: no celebration this time */
    }
  };

  useEffect(() => {
    apiFetch('/api/journey')
      .then(async (res) => {
        if (!res.ok) throw new Error('Could not load your progress');
        setJourney(await res.json());
        takeCelebration();
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load your progress'));
    apiFetch('/api/analytics/summary')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.days) setSummary(data);
      })
      .catch(() => {});
  }, []);

  const percent = journey ? Math.round((journey.doneCount / journey.total) * 100) : 0;

  return (
    <div className="min-h-dvh app-bg flex pt-14 md:pt-0">
      <Sidebar />

      <div className="flex-1 flex flex-col min-w-0">
        <PageHeader title="Progress" subtitle="A step-by-step guide from your idea to a business that takes bookings and payments." accent="butter" />

        <div className="p-4 md:p-8 max-w-3xl space-y-6">
          {error && <p className="text-sm text-red-400">{error}</p>}

          {celebrateUrl && <Celebration url={celebrateUrl} onDismiss={() => setCelebrateUrl(null)} />}

          {summary && (
            <div className="rounded-2xl border border-white/10 p-5 space-y-3">
              <p className="text-sm text-gray-200">Last 30 days</p>
              <p className="text-xs text-gray-400">{summary.enquiries} enquiries · {summary.bookings} bookings</p>
              <div className="flex items-end gap-1 h-16" aria-label="Visits per day">
                {summary.days.map((day) => {
                  const peak = Math.max(1, ...summary.days.map((item) => item.visits));
                  return <span key={day.day} title={`${day.day}: ${day.visits}`} className="flex-1 rounded-sm bg-white/70" style={{ height: `${Math.max(4, (day.visits / peak) * 100)}%` }} />;
                })}
              </div>
            </div>
          )}

          {journey && (
            <div className="rounded-2xl border border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-200">
                  {journey.doneCount} of {journey.total} steps done
                </span>
                <span className="text-gray-500">{percent}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-white transition-all" style={{ width: `${percent}%` }} />
              </div>
              <p className="text-xs text-gray-500">You are on the {journey.plan} plan.</p>
              {journey.nextKey === null && <p className="text-sm text-emerald-400">Everything is set up. Keep an eye on your bookings and orders.</p>}
            </div>
          )}

          {!journey && !error && <p className="text-sm text-gray-500">Loading your progress...</p>}

          <ol className="space-y-3">
            {journey?.steps.map((step, index) => (
              <li
                key={step.key}
                className={`rounded-2xl border p-5 flex gap-4 items-start ${step.state === 'next' ? 'border-white/40 bg-white/[0.04]' : 'border-white/10'}`}
              >
                <span
                  className={`shrink-0 h-8 w-8 rounded-full flex items-center justify-center text-sm font-semibold ${
                    step.state === 'done' ? 'bg-emerald-400 text-[#0b1a4a]' : 'border border-white/20 text-gray-300'
                  }`}
                  aria-hidden="true"
                >
                  {step.state === 'done' ? '✓' : index + 1}
                </span>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-white">{step.title}</p>
                    <span
                      className={`text-[11px] uppercase tracking-wider ${
                        step.state === 'next' ? 'text-white' : step.state === 'done' ? 'text-emerald-400' : 'text-gray-500'
                      }`}
                    >
                      {STATE_LABEL[step.state]}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400">{step.description}</p>
                  {step.state === 'locked' && step.requiredPlan && (
                    <p className="text-xs text-amber-300">This needs the {step.requiredPlan} plan or above.</p>
                  )}
                  <Link href={step.href} className="inline-block pt-2 text-sm text-gray-200 underline underline-offset-4 hover:text-white">
                    {step.action}
                  </Link>
                </div>
              </li>
            ))}
          </ol>

          <p className="text-xs text-gray-500">
            Each step is done with the assistant, which explains what happens and asks you to confirm before anything is published, charged or sent.
          </p>
        </div>
      </div>
    </div>
  );
}
