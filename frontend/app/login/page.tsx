'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch, saveSession } from '@/lib/api';
import AuthShell, { authButton, authInput } from '@/components/AuthShell';
import { afterSignInPath } from '@/lib/welcome';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [check, setCheck] = useState(false);
  const [siteKey, setSiteKey] = useState('');
  const router = useRouter();

  useEffect(() => {
    if (!check || !siteKey) return;
    if (document.querySelector('script[data-turnstile]')) return;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    script.async = true;
    script.dataset.turnstile = '1';
    document.body.appendChild(script);
  }, [check, siteKey]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const token = (document.querySelector('[name="cf-turnstile-response"]') as HTMLInputElement | null)?.value || '';
      const res = await apiFetch('/api/auth/login', { method: 'POST', auth: false, json: { email, password, turnstileToken: token } });
      const data = await res.json();
      if (res.ok && data.user?.id) {
        saveSession(data.user);
        router.push(afterSignInPath());
        return;
      }
      if (data.turnstile) {
        setCheck(true);
        setSiteKey(typeof data.siteKey === 'string' ? data.siteKey : '');
      }
      setError(data.error || 'Incorrect email or password.');
    } catch {
      setError('We could not reach Venture-Pro. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to carry on with your business."
      footer={
        <>
          New here?{' '}
          <Link href="/signup" className="font-semibold text-white underline underline-offset-4">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleLogin} className="space-y-4">
        <div>
          <label htmlFor="email" className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500">Email</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={authInput} required pattern="[^\s@]+@[^\s@]+\.[^\s@]+" />
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500">Password</label>
          <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={authInput} required />
        </div>
        {check && siteKey && <div className="cf-turnstile" data-sitekey={siteKey} />}
        {error && (
          <p role="alert" className="rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">
            {error}
          </p>
        )}
        <button type="submit" disabled={loading} className={authButton}>
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
        <p className="text-center text-xs">
          <Link href="/forgot-password" className="text-zinc-400 underline underline-offset-4 hover:text-white">Forgot password?</Link>
        </p>
      </form>
    </AuthShell>
  );
}
