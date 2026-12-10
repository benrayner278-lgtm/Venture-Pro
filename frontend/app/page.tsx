'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import SpinningGlobe from '../components/SpinningGlobe';
import TileField from '../components/TileField';
import MakeStrip from '../components/MakeStrip';

const PROMPTS = [
  'Dog groomer with online booking',
  'Photographer portfolio',
  'Cleaning company with prices',
  'Personal trainer with class times',
  'Café with a menu',
];

const FEATURES = [
  { title: 'Plan it', body: 'Talk through the business and keep a plan you can come back to.' },
  { title: 'Build it', body: 'The website is designed around your services, then you correct it before it goes anywhere.' },
  { title: 'Get found', body: 'A business email address, and your own domain, on a paid plan.' },
  { title: 'Get paid', body: 'Bookings and card payments from Premium. The money goes straight to your Stripe account.' },
];

const STEPS = [
  { n: '01', title: 'Describe it', body: 'Tell us what your business does and what you want to show people.' },
  { n: '02', title: 'Refine it', body: 'Ask for changes in plain language until it reads the way you want.' },
  { n: '03', title: 'Go live', body: 'Publish on your own domain in a few clicks, or download it if you would rather host it yourself.' },
];

const FAQS = [
  { q: 'Is there a free plan?', a: 'Yes. Confirm your email and you can build and preview the whole site, with 60 credits a month. That is one website build and a few changes. Going live needs a paid plan.' },
  { q: 'Do I need a card to start?', a: 'No. The free plan does not ask for a card.' },
  { q: 'What is a credit?', a: 'A chat message uses 1 credit. A website build or change uses 12. A failed attempt is not charged. Up to one month\'s plan credits roll over. Bought credits never expire. Top up from 13p each on the Billing page.' },
  { q: 'Can I use my own domain?', a: 'Yes, on any paid plan. You point the domain at your site after you have paid.' },
  { q: 'Can I take payments?', a: 'On Premium and above, through Stripe. The money goes to your account, not through Venture-Pro.' },
  { q: 'Do I own my site?', a: 'Yes. You can download the HTML on a paid plan and host it yourself.' },
  { q: 'Is VAT added?', a: 'No VAT is added to the prices shown.' },
  { q: 'How do I cancel?', a: 'Cancel from Billing. The terms include a 14-day refund.' },
];

// Keep in step with backend/lib/plans.js.
const PLANS = [
  { name: 'Free', price: '£0', yearly: '£0', pence: 0, description: 'Build and preview the whole site. Publishing needs a paid plan.', features: ['60 credits a month, after you confirm your email', 'One website build and a few changes', 'Preview the whole website', 'No card needed'], featured: false, free: true },
  { name: 'Starter', price: '£12.99', yearly: '£129.90', pence: 1299, description: 'Publish one website. The Made with Venture-Pro link stays, unless you hide it.', features: ['300 credits a month', 'Publish 1 live website', 'The Made with Venture-Pro link stays on the page', 'Hide that link for £4.99 a month', 'No business email address'], featured: false },
  { name: 'Standard', price: '£29.99', yearly: '£299.90', pence: 2999, description: 'Your business online, with one live website.', features: ['840 credits a month: about 70 website changes or 840 chatbot messages', 'Up to one month\'s plan credits roll over. Bought credits never expire.', 'Publish 1 live website on your own address', '1 business email address', 'The Made with Venture-Pro link is removed', 'AI website design, with fonts, colours and style controls', 'AI logo builder', 'A business plan from the assistant', 'Extra credits from 13p each: 1 per chat message, 12 per website change'], featured: false },
  { name: 'Premium', price: '£44.99', yearly: '£449.90', pence: 4499, description: 'Bookings and card payments, plus a portfolio.', features: ['Bookings and card payments on your website', '1,530 credits a month', 'Up to one month\'s plan credits roll over. Bought credits never expire.', 'Publish 1 live website', '3 business email addresses', 'Portfolio maker with photo uploads', 'Extra credits from 13p each', 'Everything in Standard'], featured: true },
  { name: 'Business', price: '£59.99', yearly: '£599.90', pence: 5999, description: 'Run up to three live websites.', features: ['2,070 credits a month', 'Up to one month\'s plan credits roll over. Bought credits never expire.', 'Publish up to 3 live websites', '5 business email addresses', 'Extra credits from 13p each', 'Everything in Premium'], featured: false },
  { name: 'Corporate', price: '£119.99', yearly: '£1,199.90', pence: 11999, description: 'For teams and brands that need five websites.', features: ['4,800 credits a month', 'Up to one month\'s plan credits roll over. Bought credits never expire.', 'Up to 5 live websites', '10 business email addresses', 'Online booking on every website', 'Extra credits from 13p each', 'Everything in Business'], featured: false },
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
  const [yearly, setYearly] = useState(true);
  const [vatOn, setVatOn] = useState(false);
  const [gallery, setGallery] = useState<{ title: string; url: string }[]>([]);

  useEffect(() => {
    setLoggedIn(localStorage.getItem('vp_signed_in') === '1');
    fetch('/api/checkout/offers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setVatOn(Boolean(data?.vatRegistered)))
      .catch(() => setVatOn(false));
    fetch('/api/public/sites/gallery')
      .then((res) => (res.ok ? res.json() : { sites: [] }))
      .then((data) => setGallery(Array.isArray(data.sites) ? data.sites : []))
      .catch(() => setGallery([]));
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
    const text = idea.trim().slice(0, 600);
    try {
      if (text) sessionStorage.setItem('vp:idea', text);
    } catch {
      /* storage can be blocked; sign-up still works */
    }
    router.push(loggedIn ? '/website-builder' : '/signup');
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
            <a href="#pricing" className="transition hover:opacity-70">Start free</a>
            <span className="text-[#8fc1ef]">/</span>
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
              Your business, planned and online – in one conversation.
            </h1>
            <p className="mt-8 max-w-xl text-lg leading-relaxed md:text-xl" style={{ color: BLUE }}>
              Tell Venture-Pro what you do. It writes your business plan, designs your website around your services, and adds bookings and card payments when you are ready. Priced in pounds{vatOn ? ', plus VAT for business customers' : ', with no VAT added'}.
            </p>

            <form onSubmit={startBuilding} className="mt-12 max-w-2xl rounded-2xl bg-[#fffdf8] p-4">
              <textarea
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                maxLength={600}
                placeholder="e.g. A dog grooming business in Leeds. Show services, prices and a booking form."
                rows={3}
                className="w-full resize-none bg-transparent px-2 py-1 text-[15px] outline-none placeholder:text-[#8a93ad]"
                style={{ color: NAVY }}
              />
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-xs text-[#5b6785]">Free to start · No card needed · Takes about a minute</span>
                <button type="submit" className="rounded-full px-5 py-2.5 text-sm font-medium text-[#fffdf8] transition hover:opacity-90" style={{ background: BLUE }}>
                  {loggedIn ? 'Build this' : 'Start free'}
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
            <p className="mt-6 max-w-2xl text-sm" style={{ color: MUTED }}>UK-based · Prices in pounds{vatOn ? ', plus VAT' : ', no VAT added'} · Up to one month&apos;s plan credits roll over · Cancel any time · 14-day refund</p>
          </div>
        </div>
      </header>

      <section className="relative py-24" style={{ background: TINT }}>
        <div className="mx-auto max-w-6xl px-6">
          <p className="font-mono text-xs uppercase tracking-[0.16em]" style={{ color: BLUE }}>What you can make</p>
          <h2 className="mt-3 text-4xl md:text-5xl" style={{ ...display, color: NAVY }}>Start from a real kind of business.</h2>
          <p className="mt-3 max-w-2xl" style={{ color: MUTED }}>Plans, websites, logos, bookings and a business email address, all started from a plain request.</p>
        </div>
        <div className="mt-12">
          <MakeStrip />
        </div>
      </section>

      <section id="features" className="relative py-24">
        <div className="mx-auto max-w-6xl px-6">
          <p className="font-mono text-xs uppercase tracking-[0.16em]" style={{ color: BLUE }}>Features</p>
          <h2 className="mt-3 text-4xl md:text-5xl" style={{ ...display, color: NAVY }}>Everything you need to start trading, in one place.</h2>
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
            <h2 className="mt-3 text-4xl md:text-5xl" style={{ ...display, color: NAVY }}>Take bookings and card payments on your own site.</h2>
            <p className="mt-4 max-w-md leading-relaxed" style={{ color: MUTED }}>
              On Premium and above, through Stripe. The money goes straight to your account.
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
          <h2 className="mt-3 text-4xl md:text-5xl" style={{ ...display, color: NAVY }}>Start free. Upgrade when you are ready to go live.</h2>
          <div className="mt-8 inline-flex rounded-full bg-[#fffdf8] p-1 text-sm">
            <button type="button" onClick={() => setYearly(false)} className={`rounded-full px-4 py-2 ${yearly ? '' : 'bg-[#1f1d1a] text-[#fffdf8]'}`}>Monthly</button>
            <button type="button" onClick={() => setYearly(true)} className={`rounded-full px-4 py-2 ${yearly ? 'bg-[#1f1d1a] text-[#fffdf8]' : ''}`}>Yearly, 2 months free</button>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {PLANS.map((plan) => (
              <div key={plan.name} className={`flex flex-col rounded-2xl p-7 ${plan.featured ? 'bg-[#ef6b4a] text-[#1f1d1a]' : 'bg-[#fffdf8]'}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold">{plan.name}</h3>
                  {plan.featured && <span className="rounded-full bg-[#fffdf8] px-2.5 py-0.5 text-xs font-medium text-[#1f1d1a]">Most popular</span>}
                </div>
                <p className={`mt-2 text-sm ${plan.featured ? 'text-[#1f1d1a]/80' : ''}`} style={plan.featured ? undefined : { color: MUTED }}>{plan.description}</p>
                <div className="mt-6">
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl tracking-tight" style={display}>{yearly && plan.pence ? `£${(Math.round((plan.pence * 10) / 12) / 100).toFixed(2)}` : plan.price}</span>
                    <span className={`text-sm ${plan.featured ? 'text-[#1f1d1a]/80' : ''}`} style={plan.featured ? undefined : { color: MUTED }}>{plan.free ? '' : `/ month${vatOn ? ' + VAT' : ''}`}</span>
                  </div>
                  {yearly && plan.yearly && !plan.free && (
                    <p className={`mt-1 text-sm ${plan.featured ? 'text-[#1f1d1a]/80' : ''}`} style={plan.featured ? undefined : { color: MUTED }}>billed yearly, 2 months free · {plan.yearly} a year</p>
                  )}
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
                  {plan.free ? 'Start free' : loggedIn ? 'Manage plan' : 'Get started'}
                </Link>
              </div>
            ))}
          </div>
          <p className="mt-8 text-sm" style={{ color: MUTED }}>Extra credits from 13p each, in packs of 100, 300 or 1,000. Up to one month&apos;s plan credits roll over. Bought credits never expire. {vatOn ? 'Prices are before VAT.' : 'No VAT added.'}</p>
        </div>
      </section>

      <section id="gallery" className="relative py-24">
        <div className="mx-auto max-w-6xl px-6">
          <p className="font-mono text-xs uppercase tracking-[0.16em]" style={{ color: BLUE }}>Built with Venture-Pro</p>
          <h2 className="mt-3 text-4xl" style={{ ...display, color: NAVY }}>Sites their owners chose to show.</h2>
          {gallery.length === 0 ? (
            <p className="mt-6" style={{ color: MUTED }}>No sites are listed yet. Owners can opt in from the website builder.</p>
          ) : (
            <ul className="mt-8 grid gap-4 md:grid-cols-3">
              {gallery.map((site) => (
                <li key={site.url}>
                  <a href={site.url} className="block rounded-2xl bg-[#fffdf8] p-6 hover:opacity-80" rel="noopener noreferrer">
                    <span className="text-lg font-semibold" style={{ color: NAVY }}>{site.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section id="faq" className="relative py-24">
        <div className="mx-auto max-w-3xl px-6">
          <p className="font-mono text-xs uppercase tracking-[0.16em]" style={{ color: BLUE }}>Questions</p>
          <h2 className="mt-3 text-4xl" style={{ ...display, color: NAVY }}>Before you pay.</h2>
          <div className="mt-10 space-y-6">
            {FAQS.map((item) => (
              <div key={item.q}>
                <h3 className="text-lg font-semibold" style={{ color: NAVY }}>{item.q}</h3>
                <p className="mt-1 leading-relaxed" style={{ color: MUTED }}>
                  {item.q === 'Is VAT added?' && vatOn ? 'Yes. VAT is added for business customers. The prices shown are before VAT.' : item.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="relative py-28">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 className="text-5xl md:text-6xl" style={{ ...display, color: NAVY }}>Start with one sentence.</h2>
          <p className="mx-auto mt-4 max-w-xl" style={{ color: MUTED }}>See your site take shape from what you typed. It is free to start.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href={loggedIn ? '/dashboard' : '/signup'} className="rounded-full px-6 py-3 text-sm font-medium text-[#fffdf8] transition hover:opacity-90" style={{ background: BLUE }}>
              {loggedIn ? 'Open app' : 'Start free'}
            </Link>
            <Link href="/login" className="rounded-full bg-[#fffdf8] px-6 py-3 text-sm font-medium transition hover:bg-[#f4f1e8]" style={{ color: BLUE }}>Log in</Link>
          </div>
        </div>
      </section>

      <footer className="relative py-10" style={{ background: TINT }}>
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-sm md:flex-row" style={{ color: MUTED }}>
          <span>© {new Date().getFullYear()} Venture-Pro · by Benjamin Rayner, UK</span>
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
