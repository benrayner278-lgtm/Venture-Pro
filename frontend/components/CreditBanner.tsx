'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { apiFetch, hasSession } from '@/lib/api';

const APP = new Set([
  '/dashboard', '/billing', '/settings', '/website-builder', '/logo-builder', '/shop', '/projects',
  '/progress', '/business-plan', '/welcome', '/bookings', '/payments', '/email', '/domain',
  '/contact-details', '/assistant', '/analytics', '/start', '/enquiries',
]);

// Shown when fewer than a fifth of this month's plan credits are left.
export default function CreditBanner() {
  const pathname = usePathname() || '/';
  const [text, setText] = useState('');

  useEffect(() => {
    if (!APP.has(pathname) || !hasSession()) {
      setText('');
      return;
    }
    apiFetch('/api/billing/me', { redirectOn401: false })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const planCredits = Number(data?.planCredits) || 0;
        const balance = Number(data?.creditBalance) || 0;
        if (planCredits > 0 && balance < planCredits * 0.2) {
          setText(`You have ${balance} credits left – top up from 15p each`);
        } else {
          setText('');
        }
      })
      .catch(() => setText(''));
  }, [pathname]);

  if (!text) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-40 bg-amber-100 px-4 py-2 text-center text-sm text-amber-950 md:top-0">
      <Link href="/billing" className="underline">{text}</Link>
    </div>
  );
}
