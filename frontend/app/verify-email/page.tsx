'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

export default function VerifyEmailPage() {
  const [message, setMessage] = useState('Checking this link...');
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token') || '';
    if (!token) {
      setMessage('This link has expired or is invalid.');
      return;
    }
    apiFetch('/api/auth/verify', { method: 'POST', auth: false, json: { token } })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        setOk(response.ok);
        setMessage(data.message || data.error || 'This link has expired or is invalid.');
      })
      .catch(() => setMessage('Could not confirm your email. Try the link again.'));
  }, []);

  return (
    <div className="min-h-dvh app-bg flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-black p-8 text-center space-y-4">
        <h1 className="text-2xl font-semibold text-white">Email confirmation</h1>
        <p className={ok ? 'text-sm text-emerald-300' : 'text-sm text-gray-300'}>{message}</p>
        <Link href="/login" className="inline-block text-sm text-white underline">Back to sign in</Link>
      </div>
    </div>
  );
}
