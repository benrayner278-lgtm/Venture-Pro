'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch, saveSession } from '@/lib/api';
import AuthShell, { authButton, authInput } from '@/components/AuthShell';
import { afterSignInPath } from '@/lib/welcome';
import { captureAttribution, readAttribution, isReferralCode } from '@/lib/attribution';

export default function SignupPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const captcha = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    apiFetch('/api/auth/captcha', { auth: false })
      .then((response) => response.json())
      .then((data) => { if (data.siteKey) setSiteKey(data.siteKey); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!siteKey || !captcha.current) return;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    script.async = true;
    script.onload = () => {
      const turnstile = (window as unknown as { turnstile?: { render: (el: HTMLElement, options: { sitekey: string }) => void } }).turnstile;
      if (captcha.current) turnstile?.render(captcha.current, { sitekey: siteKey });
    };
    document.body.appendChild(script);
  }, [siteKey]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('The two passwords do not match. Type the same password in both boxes.');
      return;
    }
    setLoading(true);
    try {
      const turnstileToken = (document.querySelector('[name="cf-turnstile-response"]') as HTMLInputElement | null)?.value || '';
      // ?ref= is either a friend's referral code or a tag for where they came from (such as ?ref=insta).
      captureAttribution();
      const attribution = readAttribution();
      const urlRef = new URLSearchParams(window.location.search).get('ref') || '';
      const referralCode = [urlRef, attribution.ref || ''].find(isReferralCode) || '';
      const hasIdea = Boolean(sessionStorage.getItem('vp:idea'));
      const res = await apiFetch('/api/auth/signup', { method: 'POST', auth: false, json: { name: name.trim(), email, password, confirmPassword, turnstileToken, referralCode, attribution } });
      const data = await res.json();
      if (res.ok) {
        const me = await apiFetch('/api/auth/me', { redirectOn401: false });
        if (me.ok) {
          const account = await me.json();
          if (account.user?.id) {
            saveSession(account.user);
            router.push(hasIdea ? '/website-builder' : afterSignInPath());
            return;
          }
        }
        setError('Check your email. If you already have an account, sign in.');
        return;
      }
      setError(data.error || 'We could not create your account. Please try again.');
    } catch {
      setError('We could not reach Venture-Pro. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="It takes a minute. Confirm your email to unlock 60 free credits a month: enough for one website build and a few changes."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-white underline underline-offset-4">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSignup} className="space-y-4">
        <div>
          <label htmlFor="name" className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500">Your name</label>
          <input id="name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={authInput} required maxLength={100} pattern=".*\S.*" />
        </div>
        <div>
          <label htmlFor="email" className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500">Email</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={authInput} required />
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500">Password</label>
          <input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={authInput} required minLength={8} maxLength={72} />
          <p className="mt-1.5 text-xs text-zinc-500">At least 8 characters, not a common password, and no more than 72.</p>
        </div>
        <div>
          <label htmlFor="confirm" className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500">Confirm password</label>
          <input id="confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={authInput} required />
        </div>
        {siteKey && <div ref={captcha} />}
        {error && (
          <p role="alert" className="rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">
            {error}
          </p>
        )}
        <button type="submit" disabled={loading} className={authButton}>
          {loading ? 'Creating your account...' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}
