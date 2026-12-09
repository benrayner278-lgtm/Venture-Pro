'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Sidebar from '@/components/Sidebar';
import { apiFetch, clearSession } from '@/lib/api';
import { type Account, cardClass, buttonClass, inputClass, labelClass, readError } from '@/components/settings/shared';
import { PageHeader } from '@/components/theme';

const PLAN_NAMES: Record<string, string> = {
  free: 'Free',
  lite: 'Starter',
  standard: 'Standard',
  premium: 'Premium',
  business: 'Business',
  corporate: 'Corporate',
  starter: 'Standard',
  professional: 'Premium',
  enterprise: 'Corporate',
};



function ProfileSection({ account, onSaved }: { account: Account; onSaved: (account: Account) => void }) {
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email);
  const [currentPassword, setCurrentPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    if (!name.trim()) {
      setError('Please enter your name.');
      setSaving(false);
      return;
    }
    try {
      const response = await apiFetch('/api/auth/me', { method: 'PATCH', json: { name, email, currentPassword } });
      if (!response.ok) throw new Error(await readError(response, 'Could not save your details'));
      const data = await response.json();
      localStorage.setItem('userName', data.user.name || '');
      onSaved(data.user);
      setCurrentPassword('');
      setMessage(data.message || 'Your details are saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your details');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={cardClass}>
      <h2 className="text-base font-semibold text-white">Your details</h2>
      <p className="text-sm text-gray-400 mt-1 mb-6">The name and email you use to sign in.</p>
      {account.referralCode && (
        <p className="text-sm text-gray-300 mb-4">
          Share this link. When a friend starts a paid plan, you each get 100 credits:{' '}
          <span className="text-white">https://www.venture-pro.io/signup?ref={account.referralCode}</span>
        </p>
      )}
      {account.pendingEmail && (
        <p className="text-sm text-amber-300 mb-4">Waiting to confirm {account.pendingEmail}. This address stays until you open that link.</p>
      )}
      {account.emailVerified === false && (
        <div className="mb-4 space-y-2">
          <p className="text-sm text-amber-300">Confirm your email before using your own domain, business email or card payments.</p>
          <button
            type="button"
            className="text-sm text-white underline"
            onClick={() => apiFetch('/api/auth/verify/resend', { method: 'POST' }).then(() => setMessage('A new confirmation link is on its way.'))}
          >
            Send the link again
          </button>
        </div>
      )}
      <form onSubmit={save} className="space-y-5">
        <div>
          <label className={labelClass}>Name</label>
          <input className={inputClass} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        </div>
        <div>
          <label className={labelClass}>Email</label>
          <input className={inputClass} type="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        {email.trim().toLowerCase() !== account.email.toLowerCase() && (
          <div>
            <label className={labelClass}>Current password</label>
            <input className={inputClass} type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
            <p className="text-xs text-gray-500 mt-1">Needed to change the email. The new address starts working after you confirm it.</p>
          </div>
        )}
        {error && <p className="text-sm text-red-400">{error}</p>}
        {message && <p className="text-sm text-gray-300">{message}</p>}
        <button type="submit" disabled={saving} className={buttonClass}>
          {saving ? 'Saving...' : 'Save details'}
        </button>
      </form>
    </section>
  );
}

function PasswordSection() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match');
      return;
    }
    setSaving(true);
    try {
      const response = await apiFetch('/api/auth/password', {
        method: 'POST',
        json: { currentPassword, newPassword },
      });
      if (!response.ok) throw new Error(await readError(response, 'Could not change your password'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Your password has been changed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change your password');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={cardClass}>
      <h2 className="text-base font-semibold text-white">Password</h2>
      <p className="text-sm text-gray-400 mt-1 mb-6">At least 8 characters, not a common password.</p>
      <form onSubmit={save} className="space-y-5">
        <div>
          <label className={labelClass}>Current password</label>
          <input className={inputClass} type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
        </div>
        <div>
          <label className={labelClass}>New password</label>
          <input className={inputClass} type="password" autoComplete="new-password" minLength={8} maxLength={72} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
        </div>
        <div>
          <label className={labelClass}>Confirm new password</label>
          <input className={inputClass} type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        {message && <p className="text-sm text-gray-300">{message}</p>}
        <button type="submit" disabled={saving} className={buttonClass}>
          {saving ? 'Changing...' : 'Change password'}
        </button>
      </form>
    </section>
  );
}

function PlanSection({ account }: { account: Account }) {
  const planName = PLAN_NAMES[account.plan] || account.plan;
  return (
    <section className={cardClass}>
      <h2 className="text-base font-semibold text-white">Plan and billing</h2>
      <p className="text-sm text-gray-400 mt-1 mb-6">
        You are on the <span className="text-white">{planName}</span> plan. Subscription status: {account.subscriptionStatus}.
      </p>
      <Link href="/billing" className="inline-block border border-white/10 hover:bg-white/5 text-gray-200 px-4 py-2.5 rounded-xl text-sm font-medium transition">
        Manage plan and invoices
      </Link>
    </section>
  );
}

function DangerSection({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const paid = account.subscriptionStatus !== 'inactive' && account.subscriptionStatus !== 'canceled';

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleting(true);
    setError('');
    try {
      const response = await apiFetch('/api/auth/me', { method: 'DELETE', json: { password } });
      if (!response.ok) throw new Error(await readError(response, 'Could not delete your account'));
      clearSession();
      window.location.assign('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete your account');
      setDeleting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-red-500/30 bg-red-500/[0.03] p-6">
      <h2 className="text-base font-semibold text-white">Delete account</h2>
      <p className="text-sm text-gray-400 mt-1 mb-6">
        This permanently removes your account, your business plans, your websites and your photos. It cannot be undone.
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="border border-red-500/40 hover:bg-red-500/10 text-red-300 px-4 py-2.5 rounded-xl text-sm font-medium transition"
        >
          Delete my account
        </button>
      ) : paid ? (
        <div className="space-y-3">
          <p className="text-sm text-gray-300">You have a paid subscription. Cancel it on the Billing page before you delete your account.</p>
          <Link href="/billing" className="inline-block border border-white/10 hover:bg-white/5 text-gray-200 px-4 py-2.5 rounded-xl text-sm font-medium transition">
            Go to Billing
          </Link>
        </div>
      ) : (
        <form onSubmit={remove} className="space-y-4">
          <div>
            <label className={labelClass}>Enter your password to confirm</label>
            <input className={inputClass} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={deleting || !password} className="bg-red-500 hover:bg-red-400 text-white px-4 py-2.5 rounded-xl text-sm font-medium transition disabled:opacity-40">
              {deleting ? 'Deleting...' : 'Permanently delete account'}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-200 px-3 py-2.5 text-sm transition">
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export default function SettingsPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    apiFetch('/api/auth/me')
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response, 'Could not load your account'));
        const data = await response.json();
        setAccount(data.user);
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Could not load your account'));
  }, []);

  const signOut = () => {
    clearSession();
    apiFetch('/api/auth/logout', { method: 'POST', redirectOn401: false, keepalive: true }).catch(() => {});
    window.location.assign('/login');
  };

  return (
    <div className="min-h-dvh app-bg flex pt-14 md:pt-0">
      <Sidebar />

      <div className="flex-1 flex flex-col min-w-0">
        <PageHeader title="Settings" subtitle="Manage your account" accent="plum">
          <button onClick={signOut} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-medium text-gray-100 transition hover:bg-white/[0.06]">
            Sign out
          </button>
        </PageHeader>

        <div className="flex-1 p-8">
          {loadError && <p className="text-sm text-red-400">{loadError}</p>}
          {!account && !loadError && <p className="text-sm text-gray-400">Loading your account...</p>}
          {account && (
            <div className="max-w-2xl space-y-6">
              <ProfileSection account={account} onSaved={setAccount} />
              <PasswordSection />
              <PlanSection account={account} />
              <DangerSection account={account} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
