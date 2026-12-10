'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import type { WebsiteContent } from '@/lib/websiteTemplates';

type SiteSummary = { id: string; slug: string; url: string; updatedAt: string; buildId?: string | null; showInGallery?: boolean };
type SlugCheck = { available: boolean; reason: string | null };

const cleanSlug = (value: string) =>
  value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-');

const errorMessage = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);
const shareText = (url: string) => `Take a look at my new website: ${url}`;

export default function PublishPanel({
  content,
  themeId,
  shuffle,
  onShuffleChange,
  buildId,
}: {
  content: WebsiteContent;
  themeId: string;
  shuffle: number;
  onShuffleChange: (seed: number) => void;
  buildId: string | null;
}) {
  const [slug, setSlug] = useState('');
  const [check, setCheck] = useState<SlugCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<SiteSummary | null>(null);
  const [sites, setSites] = useState<SiteSummary[]>([]);
  const [message, setMessage] = useState('');
  const [accessPlan, setAccessPlan] = useState('');

  const loadSites = async () => {
    const res = await apiFetch('/api/sites');
    if (res.ok) {
      const data = await res.json();
      setSites(data.sites);
    }
  };

  useEffect(() => {
    loadSites();
    apiFetch('/api/billing/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.accessPlan || data?.plan) setAccessPlan(data.accessPlan || data.plan);
      })
      .catch(() => {});
  }, []);

  // The live site is the one published from this builder project, so it is found again after the builder is reopened.
  useEffect(() => {
    setLive(buildId ? sites.find((site) => site.buildId === buildId) || null : null);
  }, [sites, buildId]);

  useEffect(() => {
    if (!slug || live) {
      setCheck(null);
      return;
    }
    const timer = setTimeout(async () => {
      const res = await apiFetch(`/api/sites/check?slug=${encodeURIComponent(slug)}`);
      if (res.ok) setCheck(await res.json());
    }, 400);
    return () => clearTimeout(timer);
  }, [slug, live]);

  const publish = async () => {
    setBusy(true);
    setMessage('');
    try {
      const res = await apiFetch('/api/sites', {
        method: 'POST',
        json: { slug, content, themeId, shuffle, buildId },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not publish the site');
      setLive(data.site);
      if (data.site.shuffle !== shuffle) onShuffleChange(data.site.shuffle);
      setMessage('Your site is live.');
      // The progress page shows the congratulations once, the next time the owner visits it.
      try {
        localStorage.setItem('vp-celebrate', data.site.url);
      } catch {
        /* private browsing: no celebration this time */
      }
      loadSites();
    } catch (error) {
      setMessage(errorMessage(error, 'Could not publish the site'));
    } finally {
      setBusy(false);
    }
  };

  // Puts the current design on a site. Used by the live site above and by each site in the list,
  // so a site published in an earlier session can still be updated after the builder is reopened.
  const updateSite = async (site: SiteSummary) => {
    setBusy(true);
    setMessage('');
    try {
      const res = await apiFetch(`/api/sites/${site.id}`, {
        method: 'PUT',
        json: { content, themeId, shuffle, buildId },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update the site');
      if (data.site.shuffle !== shuffle) onShuffleChange(data.site.shuffle);
      setMessage(`${site.slug}.venture-pro.io is updated.`);
      loadSites();
    } catch (error) {
      setMessage(errorMessage(error, 'Could not update the site'));
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Link copied.');
    } catch {
      setMessage('Could not copy. Select the link above and copy it.');
    }
  };

  const updateLive = async () => {
    if (live) await updateSite(live);
  };

  const unpublish = async (site: SiteSummary) => {
    if (!window.confirm(`Remove ${site.url}? The address will become free to use again.`)) return;
    const res = await apiFetch(`/api/sites/${site.id}`, { method: 'DELETE' });
    if (res.ok) {
      if (live?.id === site.id) setLive(null);
      loadSites();
    } else {
      setMessage('Could not remove that site.');
    }
  };

  return (
    <div className="space-y-4 border-t border-white/[0.06] pt-5">
      <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Publish</p>

      {live ? (
        <div className="space-y-2">
          <a href={live.url} target="_blank" rel="noreferrer" className="block text-sm text-white underline underline-offset-4 break-all">
            {live.url}
          </a>
          <button
            onClick={updateLive}
            disabled={busy}
            className="w-full bg-white hover:bg-gray-200 text-black px-4 py-2.5 rounded-xl transition font-medium text-sm disabled:opacity-40"
          >
            {busy ? 'Updating...' : 'Update live site'}
          </button>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => copyLink(live.url)}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-gray-200 transition hover:bg-white/5"
            >
              Copy link
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText(live.url))}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-gray-200 transition hover:bg-white/5"
            >
              WhatsApp
            </a>
            <a
              href={`mailto:?subject=${encodeURIComponent('My new website')}&body=${encodeURIComponent(shareText(live.url))}`}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-gray-200 transition hover:bg-white/5"
            >
              Email
            </a>
          </div>
        </div>
      ) : accessPlan === '' ? (
        <p className="text-xs text-gray-500">Checking your plan...</p>
      ) : accessPlan === 'free' ? (
        <div className="space-y-2">
          <p className="text-sm text-gray-300">Starter is £12.99 a month. It publishes one website.</p>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const response = await apiFetch('/api/checkout/create-session', { method: 'POST', json: { planId: 'lite', interval: 'month', returnTo: 'builder' } });
                const data = await response.json();
                if (!response.ok || !data.url) {
                  setMessage(data.error || 'Could not start checkout');
                  return;
                }
                window.location.href = data.url;
              } finally {
                setBusy(false);
              }
            }}
            className="w-full bg-white hover:bg-gray-200 text-black px-4 py-2.5 rounded-xl transition font-medium text-sm disabled:opacity-40"
          >
            {busy ? 'Opening checkout...' : 'Go live for £12.99 a month'}
          </button>
          <Link href="/billing" className="block text-xs text-gray-400 underline">See all plans</Link>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center rounded-xl border border-white/10 bg-white/[0.04] focus-within:border-white/25">
            <input
              value={slug}
              onChange={(e) => setSlug(cleanSlug(e.target.value))}
              placeholder="your-business"
              maxLength={40}
              className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-gray-100 outline-none placeholder-gray-600"
            />
            <span className="pr-3 text-xs text-gray-500">.venture-pro.io</span>
          </div>
          {check && (
            <p className={`text-xs ${check.available ? 'text-emerald-400' : 'text-red-400'}`}>
              {check.available ? 'Available' : check.reason}
            </p>
          )}
          <button
            onClick={publish}
            disabled={busy || !check?.available}
            className="w-full bg-white hover:bg-gray-200 text-black px-4 py-2.5 rounded-xl transition font-medium text-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy ? 'Publishing...' : 'Publish site'}
          </button>
        </div>
      )}

      {live && (
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <input
            type="checkbox"
            checked={Boolean(live.showInGallery)}
            onChange={async (event) => {
              const show = event.target.checked;
              const res = await apiFetch(`/api/sites/${live.id}/gallery`, { method: 'PUT', json: { show } });
              if (res.ok) setLive({ ...live, showInGallery: show });
            }}
          />
          Offer this site for the home page. It appears after we approve it.
        </label>
      )}

      {message && <p className="text-xs text-gray-400">{message}</p>}

      {sites.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">My sites</p>
          {sites.map((site) => (
            <div key={site.id} className="flex items-center justify-between gap-2 text-xs">
              <a href={site.url} target="_blank" rel="noreferrer" className="truncate text-gray-300 hover:text-white">
                {site.slug}.venture-pro.io
              </a>
              <div className="flex shrink-0 items-center gap-3">
                <button
                  onClick={() => {
                    if (window.confirm(`Replace ${site.url} with the design on this screen? Its current live version will be overwritten.`)) updateSite(site);
                  }}
                  disabled={busy}
                  className="text-gray-300 hover:text-white disabled:opacity-40"
                >
                  Update with this design
                </button>
                <button onClick={() => unpublish(site)} className="text-gray-500 hover:text-red-400">
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
