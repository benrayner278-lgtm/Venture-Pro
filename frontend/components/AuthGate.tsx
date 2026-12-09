'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { hasSession } from '@/lib/api';

const PUBLIC = new Set(['/', '/login', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/privacy', '/terms', '/cookies', '/pricing']);
const PROTECTED = new Set([
  '/dashboard', '/billing', '/settings', '/website-builder', '/logo-builder', '/shop', '/projects',
  '/progress', '/business-plan', '/welcome', '/bookings', '/payments', '/email', '/domain',
  '/contact-details', '/assistant', '/analytics', '/start', '/enquiries',
]);

const TITLES: Record<string, string> = {
  '/': 'Venture-Pro – AI website and business plan builder for UK small businesses',
  '/login': 'Sign in',
  '/signup': 'Create your account',
  '/forgot-password': 'Forgot password',
  '/reset-password': 'Choose a new password',
  '/verify-email': 'Confirm your email',
  '/privacy': 'Privacy',
  '/terms': 'Terms',
  '/cookies': 'Cookies',
  '/dashboard': 'Chat',
  '/billing': 'Billing',
  '/settings': 'Settings',
  '/website-builder': 'Website builder',
  '/logo-builder': 'Logo builder',
  '/shop': 'Shop',
  '/projects': 'Projects',
  '/progress': 'Progress',
  '/business-plan': 'Business plan',
  '/welcome': 'Welcome',
  '/bookings': 'Bookings',
  '/payments': 'Payments',
  '/email': 'Email',
  '/domain': 'Domain',
  '/contact-details': 'Contact details',
  '/assistant': 'Assistant',
  '/analytics': 'Analytics',
  '/enquiries': 'Enquiries',
};

// Sends a signed-out visitor to the login page, and gives each page its own browser title.
export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const [readyPath, setReadyPath] = useState('');

  useEffect(() => {
    localStorage.removeItem('token');
    const title = TITLES[pathname];
    document.title = pathname === '/' ? TITLES['/'] : title ? `${title} · Venture-Pro` : 'Page not found · Venture-Pro';
    if (PROTECTED.has(pathname) && !hasSession()) {
      window.location.assign('/login');
      return;
    }
    setReadyPath(pathname);
  }, [pathname]);

  if (PROTECTED.has(pathname) && readyPath !== pathname) return null;
  return children;
}
