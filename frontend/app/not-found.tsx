import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-dvh app-bg flex items-center justify-center px-6 text-white">
      <div className="max-w-md text-center">
        <p className="text-sm text-zinc-400">404</p>
        <h1 className="mt-2 text-3xl font-semibold">This page could not be found.</h1>
        <p className="mt-3 text-zinc-300">The address may have changed, or the page may have been removed.</p>
        <div className="mt-6 flex justify-center gap-4 text-sm">
          <Link href="/" className="underline underline-offset-4">Home</Link>
          <Link href="/#pricing" className="underline underline-offset-4">Pricing</Link>
        </div>
      </div>
    </main>
  );
}
