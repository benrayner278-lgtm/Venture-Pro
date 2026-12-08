'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import { apiFetch } from '@/lib/api';
import { PageHeader } from '@/components/theme';

interface Plan {
  name: string;
  price: number;
  interval: string;
  summary?: string;
  features: string[];
}

interface Plans {
  [key: string]: Plan;
}

interface BillingInfo {
  id: string;
  email: string;
  name: string;
  plan: string;
  subscriptionStatus: string;
  creditBalance?: number;
  planCredits?: number;
}

// Kept in step with backend/lib/credits.js.
const MIN_CREDITS = 10;
const creditQuantityOk = (qty: number) => Number.isInteger(qty) && qty >= MIN_CREDITS && qty <= 1000 && qty % 10 === 0;
const MAX_CREDITS = 1000;
const CREDIT_PRICE_POUNDS = 0.15;

interface Invoice {
  id: string;
  number: string;
  amount: number;
  status: string;
  date: string;
  pdfUrl?: string;
}

export default function BillingPage() {
  const [plans, setPlans] = useState<Plans>({});
  const [billingInfo, setBillingInfo] = useState<BillingInfo | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'plans'>('dashboard');
  const [creditQty, setCreditQty] = useState(50);
  const [yearly, setYearly] = useState(false);
  const [buyingCredits, setBuyingCredits] = useState(false);
  const searchParams = useSearchParams();
  const success = searchParams.get('success');
  const canceled = searchParams.get('canceled');
  const creditsResult = searchParams.get('credits');
  // Set when the owner follows a locked step on Start here, so the page explains which plan unlocks it.
  const needs = searchParams.get('needs');
  const NEEDS_TEXT: Record<string, string> = {
    domain: 'Your own domain needs the Standard plan or above.',
    email: 'A business email address needs the Standard plan or above.',
    booking: 'Online booking needs the Premium plan or above.',
    payments: 'Taking card payments needs the Premium plan or above, the same as the shop.',
  };

  const userId = typeof window !== 'undefined' ? localStorage.getItem('userId') : null;

  useEffect(() => {
    // Fetch billing info and plans
    const fetchData = async () => {
      try {
        if (userId) {
          const billingResponse = await apiFetch('/api/billing/me');
          if (billingResponse.ok) {
            const billingData = await billingResponse.json();
            setBillingInfo(billingData);
          }

          const invoicesResponse = await apiFetch('/api/billing/me/invoices');
          if (invoicesResponse.ok) {
            const invoicesData = await invoicesResponse.json();
            setInvoices(invoicesData || []);
          }
        }

        const plansResponse = await apiFetch('/api/checkout/plans');
        const plansData = await plansResponse.json();
        setPlans(plansData);
      } catch (error) {
        console.error('Failed to fetch data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [userId]);

  const handleCheckout = async (planId: string) => {
    setCheckoutLoading(planId);

    try {
      if (!userId) {
        alert('Please log in first');
        return;
      }

      const response = await apiFetch('/api/checkout/create-session', {
        method: 'POST',
        json: { planId, interval: yearly ? 'year' : 'month' },
      });

      if (!response.ok) {
        const error = await response.json();
        alert(`Checkout error: ${error.error}`);
        return;
      }

      const data = await response.json();

      if (data.url) {
        window.location.href = data.url;
      } else {
        alert('Failed to create checkout session');
      }
    } catch (error) {
      console.error('Checkout error:', error);
      alert('Failed to start checkout. Please try again.');
    } finally {
      setCheckoutLoading(null);
    }
  };

  const handleCancelSubscription = async () => {
    if (!userId) return;
    if (!confirm('Are you sure you want to cancel your subscription?')) return;

    setCanceling(true);
    try {
      const response = await apiFetch('/api/billing/me/cancel', {
        method: 'POST',
      });

      if (response.ok) {
        alert('Subscription canceled successfully');
        if (billingInfo) {
          setBillingInfo({ ...billingInfo, plan: 'free', subscriptionStatus: 'canceled' });
        }
      } else {
        const error = await response.json();
        alert(`Error: ${error.error}`);
      }
    } catch (error) {
      console.error('Cancel error:', error);
      alert('Failed to cancel subscription');
    } finally {
      setCanceling(false);
    }
  };

  const buyCredits = async () => {
    if (!creditQuantityOk(creditQty)) return;
    setBuyingCredits(true);
    try {
      const response = await apiFetch('/api/billing/me/credits/checkout', {
        method: 'POST',
        json: { credits: creditQty },
      });
      if (!response.ok) {
        const error = await response.json();
        alert(`Error: ${error.error}`);
        return;
      }
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert('Failed to start checkout');
      }
    } catch (error) {
      console.error('Credit checkout error:', error);
      alert('Failed to start checkout. Please try again.');
    } finally {
      setBuyingCredits(false);
    }
  };

  return (
    <div className="min-h-dvh app-bg flex pt-14 md:pt-0">
      <Sidebar />

      <div className="flex-1 flex flex-col">
        {/* Header */}
        <PageHeader title="Billing & Plans" subtitle="Manage your subscription and billing" accent="butter" />

        {/* Messages */}
        {success && (
          <div className="mx-8 mt-6 bg-green-900/30 border border-green-700/50 rounded-lg p-4 max-w-4xl">
            <p className="text-green-300 font-medium">✅ Payment successful! Your subscription is now active.</p>
          </div>
        )}
        {needs && NEEDS_TEXT[needs] && (
          <div className="mx-8 mt-6 bg-amber-900/20 border border-amber-700/50 rounded-lg p-4 max-w-4xl">
            <p className="text-amber-200 font-medium">{NEEDS_TEXT[needs]}</p>
            <p className="text-amber-200/80 text-sm mt-1">Choose a plan below that includes it. You can change or cancel at any time.</p>
          </div>
        )}
        {canceled && (
          <div className="mx-8 mt-6 bg-yellow-900/30 border border-yellow-700/50 rounded-lg p-4 max-w-4xl">
            <p className="text-yellow-300 font-medium">⚠️ Checkout was canceled. Please try again.</p>
          </div>
        )}
        {creditsResult === 'success' && (
          <div className="mx-8 mt-6 bg-green-900/30 border border-green-700/50 rounded-lg p-4 max-w-4xl">
            <p className="text-green-300 font-medium">✅ Payment received. Your credits will show here once they have been added, which can take a few seconds. Refresh the page if they don&apos;t appear.</p>
          </div>
        )}
        {creditsResult === 'canceled' && (
          <div className="mx-8 mt-6 bg-yellow-900/30 border border-yellow-700/50 rounded-lg p-4 max-w-4xl">
            <p className="text-yellow-300 font-medium">No credits were bought.</p>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 p-8 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center items-center h-96">
              <div className="text-gray-400">Loading billing information...</div>
            </div>
          ) : (
            <div className="max-w-6xl mx-auto">
              {/* Tabs */}
              <div className="flex gap-4 mb-8 border-b border-gray-800">
                <button
                  onClick={() => setActiveTab('dashboard')}
                  className={`px-4 py-3 font-medium border-b-2 transition ${
                    activeTab === 'dashboard'
                      ? 'text-white border-white/40'
                      : 'text-gray-400 border-transparent hover:text-gray-300'
                  }`}
                >
                  Billing Dashboard
                </button>
                <button
                  onClick={() => setActiveTab('plans')}
                  className={`px-4 py-3 font-medium border-b-2 transition ${
                    activeTab === 'plans'
                      ? 'text-white border-white/40'
                      : 'text-gray-400 border-transparent hover:text-gray-300'
                  }`}
                >
                  Upgrade Plan
                </button>
              </div>

              {/* Dashboard Tab */}
              {activeTab === 'dashboard' && billingInfo && (
                <div className="space-y-8">
                  {/* Credits */}
                  <div className="bg-gray-900/50 border border-gray-800/50 rounded-2xl p-8">
                    <h2 className="text-xl font-bold text-white mb-2">Credits</h2>
                    <p className="text-gray-400 text-sm mb-6">
                      Each chatbot message uses 1 credit and each website change uses 12. Your plan&apos;s credits are added on the 1st of each month, and unused credits roll over. Credits you buy never expire.
                    </p>
                    <div className="mb-6">
                      <p className="text-gray-400 text-sm mb-1">Your balance</p>
                      <p className="text-3xl font-bold text-white">{billingInfo.creditBalance ?? 0} <span className="text-base font-medium text-gray-400">credits</span></p>
                      {billingInfo.planCredits ? <p className="text-gray-400 text-sm mt-2">Includes {billingInfo.planCredits.toLocaleString('en-GB')} credits a month from your plan.</p> : null}
                    </div>
                    <div className="border-t border-gray-800 pt-6">
                      <p className="text-white font-medium mb-3">Add credits to your basket</p>
                      <div className="flex flex-wrap gap-2 mb-3">
                        {[50, 200, 500].map((pack) => (
                          <button key={pack} type="button" onClick={() => setCreditQty(pack)} className={`rounded-lg px-3 py-1.5 text-sm ${creditQty === pack ? 'bg-white text-black' : 'bg-gray-800 text-gray-200'}`}>
                            {pack} · £{(pack * CREDIT_PRICE_POUNDS).toFixed(2)}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-3 mb-3">
                        <button
                          type="button"
                          onClick={() => setCreditQty((q) => Math.max(MIN_CREDITS, q - 10))}
                          className="w-10 h-10 rounded-lg bg-gray-800 text-white text-lg hover:bg-gray-700"
                          aria-label="Remove 10 credits"
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min={MIN_CREDITS}
                          max={MAX_CREDITS}
                          step={10}
                          value={Number.isFinite(creditQty) ? creditQty : ''}
                          onChange={(e) => setCreditQty(Number(e.target.value))}
                          onBlur={() => setCreditQty((qty) => {
                            if (!Number.isFinite(qty)) return MIN_CREDITS;
                            const stepped = Math.round(qty / 10) * 10;
                            return Math.min(1000, Math.max(MIN_CREDITS, stepped));
                          })}
                          className="w-28 h-10 rounded-lg bg-gray-800 text-white text-center border border-gray-700"
                        />
                        <button
                          type="button"
                          onClick={() => setCreditQty((q) => Math.min(MAX_CREDITS, q + 10))}
                          className="w-10 h-10 rounded-lg bg-gray-800 text-white text-lg hover:bg-gray-700"
                          aria-label="Add 10 credits"
                        >
                          +
                        </button>
                      </div>
                      {creditQuantityOk(creditQty) && (
                      <p className="text-gray-300 text-sm mb-4">
                        {creditQty} credits × £{CREDIT_PRICE_POUNDS.toFixed(2)} = <span className="font-semibold text-white">£{(creditQty * CREDIT_PRICE_POUNDS).toFixed(2)}</span>
                      </p>
                      )}
                      <p className="text-gray-500 text-xs mb-4">Between {MIN_CREDITS} and {MAX_CREDITS} credits at a time.</p>
                      <button
                        type="button"
                        onClick={buyCredits}
                        disabled={buyingCredits || !creditQuantityOk(creditQty)}
                        className="bg-white text-gray-900 font-semibold px-6 py-3 rounded-lg hover:bg-gray-100 disabled:opacity-50"
                      >
                        {buyingCredits ? 'Opening checkout...' : 'Checkout'}
                      </button>
                    </div>
                  </div>

                  {/* Current Plan */}
                  <div className="bg-gray-900/50 border border-gray-800/50 rounded-2xl p-8">
                    <h2 className="text-xl font-bold text-white mb-6">Current Plan</h2>
                    <div className="grid grid-cols-2 gap-6">
                      <div>
                        <p className="text-gray-400 text-sm mb-2">Plan</p>
                        <p className="text-2xl font-bold text-white capitalize">{billingInfo.plan}</p>
                      </div>
                      <div>
                        <p className="text-gray-400 text-sm mb-2">Status</p>
                        <p className={`text-lg font-semibold ${
                          billingInfo.subscriptionStatus === 'active'
                            ? 'text-green-400'
                            : billingInfo.subscriptionStatus === 'past_due'
                              ? 'text-red-400'
                              : 'text-gray-400'
                        }`}>
                          {billingInfo.subscriptionStatus === 'active'
                            ? '✓ Active'
                            : billingInfo.subscriptionStatus === 'past_due'
                              ? 'Payment failed'
                              : billingInfo.subscriptionStatus === 'canceled'
                                ? 'Canceled'
                                : 'Inactive'}
                        </p>
                      </div>
                    </div>
                    {billingInfo.subscriptionStatus === 'past_due' && (
                      <p className="text-red-300 text-sm mt-4">The last payment failed, so publishing, email, bookings and the shop are paused until it succeeds.</p>
                    )}

                    {(billingInfo.subscriptionStatus === 'active' || billingInfo.subscriptionStatus === 'past_due') && billingInfo.plan !== 'free' && (
                      <button
                        onClick={handleCancelSubscription}
                        disabled={canceling}
                        className="mt-6 px-6 py-2 bg-red-600/20 hover:bg-red-600/30 text-red-400 rounded-lg font-semibold text-sm transition disabled:opacity-60"
                      >
                        {canceling ? 'Canceling...' : 'Cancel Subscription'}
                      </button>
                    )}
                  </div>

                  {/* Invoices */}
                  <div className="bg-gray-900/50 border border-gray-800/50 rounded-2xl p-8">
                    <h2 className="text-xl font-bold text-white mb-6">Billing History</h2>
                    {invoices.length === 0 ? (
                      <p className="text-gray-400">No invoices yet</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead>
                            <tr className="border-b border-gray-800">
                              <th className="text-left py-3 px-4 text-gray-400 text-sm font-medium">Invoice</th>
                              <th className="text-left py-3 px-4 text-gray-400 text-sm font-medium">Date</th>
                              <th className="text-left py-3 px-4 text-gray-400 text-sm font-medium">Amount</th>
                              <th className="text-left py-3 px-4 text-gray-400 text-sm font-medium">Status</th>
                              <th className="text-left py-3 px-4 text-gray-400 text-sm font-medium">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {invoices.map((invoice) => (
                              <tr key={invoice.id} className="border-b border-gray-800/50 hover:bg-gray-800/20 transition">
                                <td className="py-4 px-4 text-white text-sm">{invoice.number || 'N/A'}</td>
                                <td className="py-4 px-4 text-gray-300 text-sm">
                                  {new Date(invoice.date).toLocaleDateString()}
                                </td>
                                <td className="py-4 px-4 text-white text-sm font-medium">
                                  £{(invoice.amount / 100).toFixed(2)}
                                </td>
                                <td className="py-4 px-4 text-sm">
                                  <span className={`px-2 py-1 rounded text-xs font-semibold ${
                                    invoice.status === 'paid'
                                      ? 'bg-green-600/20 text-green-400'
                                      : 'bg-yellow-600/20 text-yellow-400'
                                  }`}>
                                    {invoice.status}
                                  </span>
                                </td>
                                <td className="py-4 px-4">
                                  {invoice.pdfUrl ? (
                                    <a
                                      href={invoice.pdfUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-white hover:text-white text-sm font-semibold"
                                    >
                                      Download
                                    </a>
                                  ) : (
                                    <span className="text-gray-500 text-sm">-</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Plans Tab */}
              {activeTab === 'plans' && (
                <div>
                <div className="mb-6 inline-flex rounded-full bg-gray-900 p-1 text-sm">
                  <button type="button" onClick={() => setYearly(false)} className={`rounded-full px-4 py-2 ${yearly ? 'text-gray-300' : 'bg-white text-black'}`}>Monthly</button>
                  <button type="button" onClick={() => setYearly(true)} className={`rounded-full px-4 py-2 ${yearly ? 'bg-white text-black' : 'text-gray-300'}`}>Yearly, 2 months free</button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-8">
                  {Object.entries(plans).map(([planId, plan]) => (
                    <div
                      key={planId}
                      className={`rounded-2xl p-8 flex flex-col transition ${
                        planId === 'premium'
                          ? 'bg-gradient-to-br from-white/10 to-white/5 border border-white/20 ring-2 ring-white/25'
                          : 'bg-gray-900/50 border border-gray-800/50 hover:border-gray-700'
                      }`}
                    >
                      {planId === 'premium' && (
                        <div className="mb-4">
                          <span className="text-xs font-bold text-white bg-white/10 px-3 py-1 rounded-full">
                            RECOMMENDED
                          </span>
                        </div>
                      )}

                      <h3 className="text-2xl font-bold text-white mb-1">{plan.name}</h3>
                      {plan.summary && <p className="text-sm text-gray-400 mb-5 min-h-[2.5rem]">{plan.summary}</p>}
                      <div className="mb-6">
                        <span className="text-4xl font-bold text-white">
                          £{((yearly ? plan.price * 10 : plan.price) / 100).toFixed(2)}
                        </span>
                        <span className="text-gray-400 ml-2">/ {yearly ? 'year' : 'month'}</span>
                      </div>

                      <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-3">Includes</p>
                      <ul className="flex-1 space-y-3 mb-8">
                        {plan.features.map((feature, idx) => (
                          <li key={idx} className="text-gray-300 text-sm flex items-start gap-2">
                            <span className="text-emerald-300 mt-0.5">✓</span>
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>

                      <button
                        onClick={() => handleCheckout(planId)}
                        disabled={checkoutLoading === planId}
                        className={`w-full py-3 rounded-lg font-semibold text-sm transition ${
                          planId === 'premium'
                            ? 'bg-white hover:bg-gray-200 text-black'
                            : 'bg-gray-800 hover:bg-gray-700 text-white border border-gray-700'
                        } disabled:opacity-60 disabled:cursor-not-allowed`}
                      >
                        {checkoutLoading === planId ? 'Loading...' : 'Get Started'}
                      </button>
                    </div>
                  ))}
                </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
