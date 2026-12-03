'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import SpinningGlobe from '../components/SpinningGlobe';
import TileField from '../components/TileField';
import MakeStrip from '../components/MakeStrip';

const PROMPTS = [
  'A portfolio site for a photography studio',
  'A launch page for a new app',
  'A website for a machining workshop with a gallery',
];

const FEATURES = [
  { title: 'An AI business partner', body: 'Chat through your idea and get clear, specific answers for your situation.' },
  { title: 'Business plans in minutes', body: 'Turn your idea into a structured plan covering market, offer and revenue.' },
  { title: 'Websites, planned for you', body: 'The AI designs each page around your brief, then you style and download it.' },
  { title: 'Email, bookings and payments', body: 'A business email address on paid plans. Bookings and card payments from Premium.' },
];

const STEPS = [
  { n: '01', title: 'Describe it', body: 'Tell us what your business does and what you want to show people.' },
  { n: '02', title: 'Refine it', body: 'Ask for changes in plain language until it reads the way you want.' },
  { n: '03', title: 'Ship it', body: 'Download your site or plan and take it live wherever you host.' },
];

// Keep in step with backend/lib/plans.js.
const PLANS = [
  { name: 'Standard', price: '£29.99', description: 'Your business online, with one live website.', features: ['840 credits a month: about 70 website changes or 840 chatbot messages', 'Unused credits roll over to the next month', 'Publish 1 live website on your own address', '1 business email address', 'AI website design, with fonts, colours and style controls', 'AI logo builder', 'A business plan from the assistant', 'Extra credits from 15p each: 1 per chat message, 12 per website change'], featured: false },
  { name: 'Premium', price: '£44.99', description: 'Everything in Standard, plus a portfolio to show your work.', features: ['1,530 credits a month: about 127 website changes or 1,530 chatbot messages', 'Unused credits roll over to the next month', 'Publish 1 live website', '3 business email addresses', 'Portfolio maker with photo uploads', 'Online booking and card payments on your website', 'Extra credits from 15p each: 1 per chat message, 12 per website change', 'Everything in Standard'], featured: true },
  { name: 'Business', price: '£59.99', description: 'Run up to three live websites.', features: ['2,070 credits a month: about 172 website changes or 2,070 chatbot messages', 'Unused credits roll over to the next month', 'Publish up to 3 live websites', '5 business email addresses', 'Extra credits from 15p each: 1 per chat message, 12 per website change', 'Everything in Premium'], featured: false },
  { name: 'Corporate', price: '£119.99', description: 'For teams and brands that need five websites.', features: ['4,800 credits a month: about 400 website changes or 4,800 chatbot messages', 'Unused credits roll over to the next month', 'Up to 5 live websites', '10 business email addresses', 'Online booking on every website', 'Extra credits from 15p each: 1 per chat message, 12 per website change', 'Everything in Business'], featured: false },
];

const NAVY = '#1f1d1a';
const BLUE = '#1f1d1a';
const MUTED = '#5b6785';
const TINT = '#eaf2fb';

const sans = { fontFamily: "var(--font-inter), system-ui, -apple-system, 'Segoe UI', sans-serif" };
const display = { fontFamily: "var(--font-fraunces), Georgia, 'Times New Roman', serif" };

export default function LandingPage() {
  const router = useRouter();
  const [loggedIn, setLoggedIn] = useState(false);
  const [idea, setIdea] = useState('');

  useEffect(() => {
    setLoggedIn(Boolean(localStorage.getItem('token')));
  }, []);

  // The landing page is light, so its browser bar colour is light too. The app sets its own dark one.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute('content') ?? '#14182a';
    meta?.setAttribute('content', '#eaf2fb');
    return () => {
      meta?.setAttribute('content', previous);
    };
  }, []);

  const startBuilding = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(loggedIn ? '/dashboard' : '/signup');
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#eaf2fb]" style={{ ...sans, color: NAVY }}>
      <nav className="relative z-20">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/brand/venture-pro-mark-light.svg" width={28} height={28} alt="" className="h-7 w-7" />
            <span className="text-2xl" style={{ ...display, color: BLUE }}>Venture-Pro</span>
          </Link>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]" style={{ color: BLUE }}>
            <a href="#features" className="transition hover:opacity-70">Features</a>
            <span className="text-[#8fc1ef]">/</span>
            <a href="#reach" className="transition hover:opacity-70">Get paid</a>
            <span className="text-[#8fc1ef]">/</span>
            <a href="#pricing" className="transition hover:opacity-70">Pricing</a>
            <span className="text-[#8fc1ef]">/</span>
            {loggedIn ? (
              <Link href="/dashboard" className="transition hover:opacity-70">Open app</Link>
            ) : (
              <Link href="/login" className="transition hover:opacity-70">Log in</Link>
            )}
          </div>
        </div>
      </nav>

      <header className="relative min-h-[78vh]">
        <TileField />
        <div className="relative z-10 mx-auto max-w-6xl px-6 pb-24 pt-16 md:pt-24">
          <div className="max-w-3xl pl-6 md:pl-12">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#5b6785]">AI for founders and small businesses</p>
            <h1 className="mt-6 text-5xl leading-[1.02] md:text-7xl" style={{ ...display, color: BLUE, letterSpacing: '-0.02em', textWrap: 'balance' }}>
              Build your business, one conversation at a time.
            </h1>
            <p className="mt-8 max-w-xl text-lg leading-relaxed md:text-xl" style={{ color: BLUE }}>
              Venture-Pro helps you plan the business, write the copy and build the website, with an AI that designs each page around what you actually do.
            </p>

            <form onSubmit={startBuilding} className="mt-12 max-w-2xl rounded-2xl bg-[#fffdf8] p-4">
              <textarea
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder="Describe your business or the site you want to build..."
                rows={3}
                className="w-full resize-none bg-transparent px-2 py-1 text-[15px] outline-none placeholder:text-[#8a93ad]"
                style={{ color: NAVY }}
              />
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-xs text-[#5b6785]">Press start to create your account</span>
                <button type="submit" className="rounded-full px-5 py-2.5 text-sm font-medium text-[#fffdf8] transition hover:opacity-90" style={{ background: BLUE }}>
                  {loggedIn ? 'Open app' : 'Start building'}
                </button>
              </div>
            </form>

            <div className="mt-5 flex flex-wrap gap-2">
              {PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setIdea(prompt)}
                  className="rounded-full bg-[#fffdf8] px-3 py-1.5 text-xs transition hover:bg-[#f4f1e8]"
                  style={{ color: BLUE }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <section className="relative py-24" style={{ background: TINT }}>
        <div className="mx-auto max-w-6xl px-6">
          <p className="font-mono text-xs uppercase tracking-[0.16em]" style={{ color: BLUE }}>What you can make</p>
          <h2 className="mt-3 text-4xl md:text-5xl" style={{ ...display, color: NAVY }}>Ask for it in a sentence.</h2>
          <p className="mt-3 max-w-2xl" style={{ color: MUTED }}>Plans, websites, logos, bookings and a business email address, all started from a plain request.</p>
        </div>
        <div className="mt-12">
          <MakeStrip />
        </div>
      </section>

      <section id="features" className="relative py-24">
        <div className="mx-auto max-w-6xl px-6">
          <p className="font-mono text-xs uppercase tracking-[0.16em]" style={{ color: BLUE }}>Features</p>
          <h2 className="mt-3 text-4xl md:text-5xl" style={{ ...display, color: NAVY }}>Everything the early stages need, in one place.</h2>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {FEATURES.map((feature, index) => (
              <div
                key={feature.title}
                className={`flex flex-col rounded-2xl p-8 ${index === 0 ? 'bg-[#1f1d1a] text-[#fffdf8] md:col-span-2' : 'bg-[#fffdf8]'}`}
              >
                <span className={`font-mono text-xs ${index === 0 ? 'text-[#8fc1ef]' : 'text-[#5b6785]'}`}>{String(index + 1).padStart(2, '0')}</span>
                <h3 className="mt-6 text-2xl" style={{ ...display, color: index === 0 ? '#fffdf8' : NAVY }}>{feature.title}</h3>
                <p className={`mt-2 max-w-xl leading-relaxed ${index === 0 ? 'text-[#e7e2d6]' : ''}`} style={index === 0 ? undefined : { color: MUTED }}>{feature.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="reach" className="relative py-24" style={{ background: TINT }}>
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 md:grid-cols-2">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.16em]" style={{ color: BLUE }}>Get paid</p>
            <h2 className="mt-3 text-4xl md:text-5xl" style={{ ...display, color: NAVY }}>Your first sale can land today.</h2>
            <p className="mt-4 max-w-md leading-relaxed" style={{ color: MUTED }}>
              On Premium and above, your website takes card payments and bookings from customers anywhere in the world. Payments run through Stripe, the platform trusted by businesses worldwide, and the money reaches your bank account.
            </p>
            <div className="mt-6 inline-flex items-center gap-2.5 rounded-full bg-[#fffdf8] px-4 py-2 text-sm" style={{ color: NAVY }}>
              <span className="h-2 w-2 rounded-full bg-[#635bff]" aria-hidden="true" />
              Payments powered by Stripe
            </div>
          </div>
          <div>
            <SpinningGlobe />
            <p className="mt-3 text-center text-xs" style={{ color: MUTED }}>Drag the globe to look around.</p>
          </div>
        </div>
      </section>

      <section className="relative py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-6 md:grid-cols-3">
          {STEPS.map((step) => (
            <div key={step.n}>
              <span className="font-mono text-sm" style={{ color: BLUE }}>{step.n}</span>
              <h3 className="mt-3 text-2xl" style={{ ...display, color: NAVY }}>{step.title}</h3>
              <p className="mt-2 leading-relaxed" style={{ color: MUTED }}>{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="pricing" className="relative py-24" style={{ background: TINT }}>
        <div className="mx-auto max-w-6xl px-6">
          <p className="font-mono text-xs uppercase tracking-[0.16em]" style={{ color: BLUE }}>Pricing</p>
          <h2 className="mt-3 text-4xl md:text-5xl" style={{ ...display, color: NAVY }}>Simple plans, paid monthly.</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            {PLANS.map((plan) => (
              <div key={plan.name} className={`flex flex-col rounded-2xl p-7 ${plan.featured ? 'bg-[#ef6b4a] text-[#1f1d1a]' : 'bg-[#fffdf8]'}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold">{plan.name}</h3>
                  {plan.featured && <span className="rounded-full bg-[#fffdf8] px-2.5 py-0.5 text-xs font-medium text-[#1f1d1a]">Most popular</span>}
                </div>
                <p className={`mt-2 text-sm ${plan.featured ? 'text-[#1f1d1a]/80' : ''}`} style={plan.featured ? undefined : { color: MUTED }}>{plan.description}</p>
                <div className="mt-6 flex items-baseline gap-1">
                  <span className="text-4xl tracking-tight" style={display}>{plan.price}</span>
                  <span className={`text-sm ${plan.featured ? 'text-[#1f1d1a]/80' : ''}`} style={plan.featured ? undefined : { color: MUTED }}>/ month</span>
                </div>
                <ul className={`mt-6 flex-1 space-y-3 text-sm ${plan.featured ? 'text-[#1f1d1a]' : ''}`} style={plan.featured ? undefined : { color: NAVY }}>
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex gap-2.5">
                      <span className={`mt-1.5 h-1 w-1 shrink-0 rounded-full ${plan.featured ? 'bg-[#1f1d1a]' : 'bg-[#ef6b4a]'}`} />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link
                  href={loggedIn ? '/billing' : '/signup'}
                  className={`mt-8 rounded-full px-4 py-2.5 text-center text-sm font-medium transition ${
                    plan.featured ? 'bg-[#1f1d1a] text-[#fffdf8] hover:opacity-90' : 'text-[#fffdf8] hover:opacity-90'
                  }`}
                  style={plan.featured ? undefined : { background: BLUE }}
                >
                  {loggedIn ? 'Manage plan' : 'Get started'}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="relative py-28">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 className="text-5xl md:text-6xl" style={{ ...display, color: NAVY }}>Start with one sentence.</h2>
          <p className="mx-auto mt-4 max-w-xl" style={{ color: MUTED }}>Describe what you are building and let Venture-Pro take it from there.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href={loggedIn ? '/dashboard' : '/signup'} className="rounded-full px-6 py-3 text-sm font-medium text-[#fffdf8] transition hover:opacity-90" style={{ background: BLUE }}>
              {loggedIn ? 'Open app' : 'Start building'}
            </Link>
            <Link href="/login" className="rounded-full bg-[#fffdf8] px-6 py-3 text-sm font-medium transition hover:bg-[#f4f1e8]" style={{ color: BLUE }}>Log in</Link>
          </div>
        </div>
      </section>

      <footer className="relative py-10" style={{ background: TINT }}>
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-sm md:flex-row" style={{ color: MUTED }}>
          <span>© {new Date().getFullYear()} Venture-Pro</span>
          <div className="flex flex-wrap gap-6">
            <Link href="/login" className="transition hover:opacity-70">Log in</Link>
            <Link href="/signup" className="transition hover:opacity-70">Sign up</Link>
            <Link href="/privacy" className="transition hover:opacity-70">Privacy</Link>
            <Link href="/terms" className="transition hover:opacity-70">Terms</Link>
            <Link href="/cookies" className="transition hover:opacity-70">Cookies</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
