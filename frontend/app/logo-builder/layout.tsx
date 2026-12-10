import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Logo builder' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
