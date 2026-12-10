export const dynamic = 'force-dynamic';
import type { Metadata, Viewport } from 'next';
import { Fraunces, Inter } from 'next/font/google';
import './globals.css';
import PageViewTracker from '@/components/PageViewTracker';
import CreditBanner from '@/components/CreditBanner';
import AuthGate from '@/components/AuthGate';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  variable: '--font-fraunces',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-inter',
});

// Safari tints its bottom toolbar with this colour, so the app's navy keeps the strip below the page dark.
export const viewport: Viewport = {
  themeColor: '#14182a',
  colorScheme: 'dark',
};

export const metadata: Metadata = {
  title: {
    default: 'Venture-Pro – AI website and business plan builder for UK small businesses',
    template: '%s | Venture-Pro',
  },
  description: 'Describe your business and Venture-Pro writes your plan, builds your website and sets up bookings and card payments. UK-based, priced in pounds. Start free.',
  metadataBase: new URL('https://www.venture-pro.io'),
  openGraph: {
    title: 'Venture-Pro – AI website and business plan builder for UK small businesses',
    description: 'Describe your business and Venture-Pro writes your plan, builds your website and sets up bookings and card payments. Start free.',
    url: 'https://www.venture-pro.io',
    siteName: 'Venture-Pro',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
      <body className="font-inter">
        <AuthGate>
          <CreditBanner />
          <PageViewTracker />
          {children}
        </AuthGate>
      </body>
    </html>
  );
}
