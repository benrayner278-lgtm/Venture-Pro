'use client';

import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { apiFetch } from '@/lib/api';
import { PageHeader } from '@/components/theme';

type Enquiry = { id: string; site: string; name: string; email: string; message: string; createdAt: string };

export default function EnquiriesPage() {
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/api/enquiries')
      .then((res) => res.json())
      .then((data) => setRows(Array.isArray(data.enquiries) ? data.enquiries : []))
      .catch(() => setError('Could not load messages'));
  }, []);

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
                <p className="text-sm font-medium text-white">{row.name} · {row.site}</p>
                <p className="text-xs text-gray-400">{row.email} · {new Date(row.createdAt).toLocaleString()}</p>
                <p className="mt-3 text-sm text-gray-200 whitespace-pre-wrap">{row.message}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
