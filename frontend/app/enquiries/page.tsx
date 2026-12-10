'use client';

import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { apiFetch } from '@/lib/api';
import { PageHeader } from '@/components/theme';

type Enquiry = { id: string; site: string; name: string; email: string; message: string; createdAt: string; read?: boolean };

export default function EnquiriesPage() {
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [cursor, setCursor] = useState('');
  const [error, setError] = useState('');

  const load = (next = '') => {
    const query = next ? `?cursor=${encodeURIComponent(next)}` : '';
    apiFetch(`/api/enquiries${query}`)
      .then((res) => res.json())
      .then((data) => {
        const incoming = Array.isArray(data.enquiries) ? data.enquiries : [];
        setRows((current) => (next ? [...current, ...incoming] : incoming));
        setCursor(typeof data.nextCursor === 'string' ? data.nextCursor : '');
      })
      .catch(() => setError('Could not load messages'));
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: string) => {
    const res = await apiFetch(`/api/enquiries/${id}/read`, { method: 'POST' });
    if (res.ok) setRows((current) => current.map((row) => (row.id === id ? { ...row, read: true } : row)));
  };

  const remove = async (id: string) => {
    const res = await apiFetch(`/api/enquiries/${id}`, { method: 'DELETE' });
    if (res.ok) setRows((current) => current.filter((row) => row.id !== id));
  };

  return (
    <div className="min-h-dvh app-bg flex pt-14 md:pt-0">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <PageHeader title="Enquiries" subtitle="Messages sent from your published websites." accent="ink" />
        <div className="flex-1 overflow-y-auto p-4 md:p-8">
          {error && <p className="text-sm text-red-400">{error}</p>}
          {!error && rows.length === 0 && <p className="text-sm text-gray-400">No messages yet.</p>}
          <ul className="max-w-3xl space-y-4">
            {rows.map((row) => (
              <li key={row.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                <p className="text-sm font-medium text-white">{row.name} · {row.site}{row.read ? '' : ' · new'}</p>
                <p className="text-xs text-gray-400">{row.email} · {new Date(row.createdAt).toLocaleString()}</p>
                <p className="mt-3 text-sm text-gray-200 whitespace-pre-wrap">{row.message}</p>
                <div className="mt-3 flex gap-3 text-xs">
                  {!row.read && <button type="button" onClick={() => markRead(row.id)} className="text-gray-300 underline">Mark read</button>}
                  <button type="button" onClick={() => remove(row.id)} className="text-red-300 underline">Delete</button>
                </div>
              </li>
            ))}
          </ul>
          {cursor && <button type="button" onClick={() => load(cursor)} className="mt-4 text-sm text-gray-300 underline">Load more</button>}
        </div>
      </div>
    </div>
  );
}
