'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { captureAttribution } from '@/lib/attribution';

// Records one page view each time the owner moves to a new page of the app. Failures are ignored.
// Also remembers where a new visitor came from, so sign-up can save it.
export default function PageViewTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    // Keeps the ?ref= and utm_ tags from the link they arrived on, for sign-up.
    captureAttribution();
    fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathname }),
      keepalive: true,
      credentials: 'include',
    }).catch(() => {});
  }, [pathname]);

  return null;
}
