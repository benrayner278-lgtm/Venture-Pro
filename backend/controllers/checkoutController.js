const { getStripe } = require('../lib/stripe');

const prisma = require('../lib/prisma');
const { PAID_PLANS, yearlyAmount, accessPlanKey, PAID_ACCESS, BADGE_ADDON } = require('../lib/plans');
const { subscriptionChange } = require('../lib/subscriptionAccess');
const { recordPaidSession } = require('./shopController');
const { CREDIT_PACKS, packById, fulfilCreditPurchase, addBoughtCredits } = require('../lib/credits');
const { vatRegistered } = require('../lib/vat');
const appOrigin = () => (process.env.FRONTEND_URL || 'http://localhost:3000').split(',')[0].trim();

// VAT_REGISTERED is off unless it is set. Off is today's behaviour: no tax is calculated.
// On adds Stripe Tax, collects a tax id, and treats the price as before VAT.
const taxSettings = () => {
  if (!vatRegistered()) {
    return { managed_payments: { enabled: false }, automatic_tax: { enabled: false } };
  }
  return {
    managed_payments: { enabled: false },
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    customer_update: { address: 'auto', name: 'auto' },
  };
};

const priceTax = () => (vatRegistered() ? { tax_behavior: 'exclusive' } : {});

// Buys credits for the basket. One Checkout session for the whole quantity, paid once.
const createCreditCheckout = async (req, res) => {
  try {
    const pack = packById(req.body?.packId);
    if (!pack) return res.status(400).json({ error: 'Choose a credit pack' });

    const userId = req.userId;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    let stripeCustomerId = user.stripeCustomerId;
    if (!stripeCustomerId) {
      const customer = await getStripe().customers.create({
        email: user.email,
        name: user.name,
        metadata: { userId },
      });
      stripeCustomerId = customer.id;
      await prisma.user.update({ where: { id: userId }, data: { stripeCustomerId } });
    }

    const base = appOrigin();
    const session = await getStripe().checkout.sessions.create({
      customer: stripeCustomerId,
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            product_data: {
              name: `Venture-Pro credits – ${pack.label}`,
              description: 'Credits for website changes (12 each) and chatbot messages (1 each). Bought credits never expire.',
              tax_code: 'txcd_10000000', // Same SaaS tax code as the plan subscriptions. Confirm it with your accountant.
            },
            unit_amount: pack.amountPence,
            ...priceTax(),
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      billing_address_collection: 'required',
      ...taxSettings(),
      success_url: `${base}/billing?credits=success`,
      cancel_url: `${base}/billing?credits=canceled`,
      metadata: { kind: 'credits', userId, packId: pack.id },
    });

    res.json({ url: session.url });
  } catch (error) {
    console.error('Credit checkout error:', error);
    res.status(500).json({ error: 'Failed to start the credit checkout' });
  }
};

const createCheckoutSession = async (req, res) => {
  try {
    const { planId, interval } = req.body || {};
    const userId = req.userId;

    if (!planId) {
      return res.status(400).json({ error: 'Plan ID is required' });
    }

    if (typeof planId !== 'string' || !Object.hasOwn(PAID_PLANS, planId)) {
      return res.status(400).json({ error: 'Invalid plan ID' });
    }
    if (interval !== undefined && interval !== 'month' && interval !== 'year') {
      return res.status(400).json({ error: 'Choose a monthly or yearly plan' });
    }
    const yearly = interval === 'year';

    const plan = PAID_PLANS[planId];

    // Create or retrieve customer
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Create Stripe customer if not exists
    let stripeCustomerId = user.stripeCustomerId;
    if (!stripeCustomerId) {
      const customer = await getStripe().customers.create({
        email: user.email,
        name: user.name,
        metadata: { userId },
      });
      stripeCustomerId = customer.id;

      // Save Stripe customer ID to database
      await prisma.user.update({
        where: { id: userId },
        data: { stripeCustomerId },
      });
    }

    // Where the account came from, copied onto the subscription so it shows in Stripe next to the payment.
    const source = Object.fromEntries(
      ['signupRef', 'utmSource', 'utmMedium', 'utmCampaign', 'utmContent']
        .filter((key) => typeof user[key] === 'string' && user[key])
        .map((key) => [key, user[key]]),
    );

    // Create checkout session
    const session = await getStripe().checkout.sessions.create({
      customer: stripeCustomerId,
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            product_data: {
              name: `Venture-Pro ${plan.name} Plan`,
              description: plan.features.join(', '),
              tax_code: 'txcd_10000000', // SaaS tax code
            },
            unit_amount: yearly ? yearlyAmount(plan.price) : plan.price,
            recurring: {
              interval: yearly ? 'year' : 'month',
            },
            ...priceTax(),
          },
          quantity: 1,
        },
      ],
      mode: 'subscription',
      // Shows an "Add promotion code" box, so launch codes such as MUM50 work. The codes themselves are made in the Stripe dashboard.
      // Yearly plans already include two months free, so codes are only offered on monthly plans.
      ...(yearly ? {} : { allow_promotion_codes: true }),
      billing_address_collection: 'required',
      ...taxSettings(),
      success_url: `${appOrigin()}${req.body?.returnTo === 'builder' ? '/website-builder?live=1' : '/billing?success=true&session_id={CHECKOUT_SESSION_ID}'}`,
      cancel_url: `${appOrigin()}${req.body?.returnTo === 'builder' ? '/website-builder' : '/billing?canceled=true'}`,
      metadata: {
        userId,
        planId,
        interval: yearly ? 'year' : 'month',
      },
      subscription_data: {
        metadata: { userId, planId, interval: yearly ? 'year' : 'month', ...source },
      },
    });

    res.json({ sessionId: session.id, url: session.url });
  } catch (error) {
    console.error('Checkout error:', error);
    res.status(500).json({ error: 'Failed to create checkout session' });
  }
};

// Starter only. The price is set here. A plan subscription is left alone.
const createBadgeCheckout = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (accessPlanKey(user) !== 'lite' || !PAID_ACCESS.has(user.subscriptionStatus)) {
      return res.status(403).json({ error: 'The hide-link option is for an active Starter plan' });
    }
    if (user.badgeRemoved) return res.status(400).json({ error: 'The link is already hidden on your site' });

    let stripeCustomerId = user.stripeCustomerId;
    if (!stripeCustomerId) {
      const customer = await getStripe().customers.create({ email: user.email, name: user.name, metadata: { userId: user.id } });
      stripeCustomerId = customer.id;
      await prisma.user.update({ where: { id: user.id }, data: { stripeCustomerId } });
    }

    const session = await getStripe().checkout.sessions.create({
      customer: stripeCustomerId,
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            product_data: {
              name: BADGE_ADDON.name,
              description: 'Removes the Made with Venture-Pro link from your Starter website.',
              tax_code: 'txcd_10000000',
            },
            unit_amount: BADGE_ADDON.price,
            recurring: { interval: 'month' },
            ...priceTax(),
          },
          quantity: 1,
        },
      ],
      mode: 'subscription',
      billing_address_collection: 'required',
      ...taxSettings(),
      success_url: `${appOrigin()}/billing?badge=success`,
      cancel_url: `${appOrigin()}/billing?badge=canceled`,
      metadata: { kind: 'badge', userId: user.id },
      subscription_data: { metadata: { kind: 'badge', userId: user.id } },
    });
    res.json({ url: session.url });
  } catch (error) {
    console.error('Badge checkout error:', error);
    res.status(500).json({ error: 'Failed to start the add-on checkout' });
  }
};

const findSubscriber = async ({ userId, customerId, subscriptionId }) => {
  if (userId) {
    const byId = await prisma.user.findUnique({ where: { id: userId } });
    if (byId) return byId;
  }
  if (subscriptionId) {
    const bySubscription = await prisma.user.findFirst({ where: { stripeSubscriptionId: subscriptionId } });
    if (bySubscription) return bySubscription;
    const byBadge = await prisma.user.findFirst({ where: { badgeSubscriptionId: subscriptionId } });
    if (byBadge) return byBadge;
  }
  if (customerId) return prisma.user.findFirst({ where: { stripeCustomerId: customerId } });
  return null;
};

// Writes the subscription and, on an upgrade, the extra credits for the month already granted.
// The plan check is part of the credit update, so a repeated webhook cannot add the difference twice.
const applySubscription = async (user, change) => {
  const { data, creditIncrease } = change;
  if (creditIncrease > 0 && data.plan) {
    const toppedUp = await prisma.user.updateMany({
      where: { id: user.id, plan: user.plan || 'free', creditsGrantedFor: user.creditsGrantedFor },
      data: { ...data, creditBalance: { increment: creditIncrease } },
    });
    if (toppedUp.count === 1) return;
  }
  await prisma.user.update({ where: { id: user.id }, data });
};

const syncBadge = async (subscription) => {
  const user = await findSubscriber({
    userId: subscription.metadata?.userId,
    customerId: subscription.customer,
    subscriptionId: subscription.id,
  });
  if (!user) {
    console.error(`Badge subscription ${subscription.id} did not match an account`);
    return;
  }
  const on = subscription.status === 'active' || subscription.status === 'trialing';
  await prisma.user.update({
    where: { id: user.id },
    data: { badgeSubscriptionId: subscription.id, badgeRemoved: on },
  });
  console.log(`Badge add-on ${subscription.status} for user ${user.id}`);
};

const syncSubscription = async (subscription) => {
  if (subscription.metadata?.kind === 'badge') {
    await syncBadge(subscription);
    return;
  }
  const user = await findSubscriber({
    userId: subscription.metadata?.userId,
    customerId: subscription.customer,
    subscriptionId: subscription.id,
  });
  if (!user) {
    console.error(`Subscription ${subscription.id} did not match an account`);
    return;
  }
  if (user.badgeSubscriptionId && user.badgeSubscriptionId === subscription.id) {
    await syncBadge(subscription);
    return;
  }

  const amount = subscription.items?.data?.[0]?.price?.unit_amount;
  const change = subscriptionChange(user, { amount, status: subscription.status, subscriptionId: subscription.id });
  if (change.unknownAmount != null) {
    console.error(`Unknown subscription amount ${change.unknownAmount} for user ${user.id}; plan left unchanged`);
  }
  await applySubscription(user, change);
  if (change.data.plan && (subscription.status === 'active' || subscription.status === 'trialing')) {
    await rewardReferral(user.id);
  }
  console.log(`Subscription ${subscription.status} for user ${user.id}, plan: ${change.data.plan || '(unchanged)'}`);
};

// Both people get 100 credits once, when the referred account starts a paid plan. A second invoice adds nothing.
const REFERRAL_CREDITS = 100;
const rewardReferral = async (userId) => {
  const buyer = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, referredById: true, referralRewarded: true, emailVerified: true },
  });
  if (!buyer || buyer.referralRewarded || !buyer.referredById || buyer.emailVerified === false || buyer.referredById === buyer.id) return;
  const referrer = await prisma.user.findUnique({ where: { id: buyer.referredById }, select: { id: true, emailVerified: true } });
  if (!referrer || referrer.emailVerified === false) return;
  const marked = await prisma.user.updateMany({ where: { id: buyer.id, referralRewarded: false }, data: { referralRewarded: true } });
  if (marked.count !== 1) return;
  await addBoughtCredits(buyer.id, REFERRAL_CREDITS);
  await addBoughtCredits(referrer.id, REFERRAL_CREDITS);
};

const markSubscriptionStatus = async (invoice, status) => {
  if (!invoice.subscription) return;
  try {
    const subscription = await getStripe().subscriptions.retrieve(invoice.subscription);
    if (subscription.metadata?.kind === 'badge') {
      await syncBadge({ ...subscription, status: status === 'active' ? subscription.status : status });
      return;
    }
  } catch (error) {
    console.error(`Could not read subscription for invoice ${invoice.id}:`, error.message);
  }
  const user = await findSubscriber({ customerId: invoice.customer, subscriptionId: invoice.subscription });
  if (!user) {
    console.error(`Invoice ${invoice.id} did not match an account`);
    return;
  }
  if (user.badgeSubscriptionId && user.badgeSubscriptionId === invoice.subscription) {
    await prisma.user.update({ where: { id: user.id }, data: { badgeRemoved: status === 'active' } });
    return;
  }
  const charged = invoice.amount_paid || invoice.total || invoice.amount_due;
  if (charged === BADGE_ADDON.price) return;
  await prisma.user.update({ where: { id: user.id }, data: { subscriptionStatus: status, stripeSubscriptionId: invoice.subscription } });
  console.log(`Subscription ${status} for user ${user.id} after invoice ${invoice.id}`);
};

// Each Stripe destination has its own signing secret. The platform destination and the
// connected-account destination both post here, so either secret is valid.
const webhookSecrets = () =>
  [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET].filter(Boolean);

const constructWebhookEvent = (body, sig) => {
  const secrets = webhookSecrets();
  if (secrets.length === 0) throw new Error('No Stripe webhook secret is configured');
  let lastError;
  for (const secret of secrets) {
    try {
      return getStripe().webhooks.constructEvent(body, sig, secret);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
};

const handleWebhook = async (req, res) => {
  const sig = req.headers['stripe-signature'];

  try {
    const event = constructWebhookEvent(req.body, sig);

    console.log(`✅ Webhook received: ${event.type}`);

    switch (event.type) {
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        await syncSubscription(event.data.object);
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object;
        if (subscription.metadata?.kind === 'badge') {
          const userId = subscription.metadata?.userId;
          if (userId) {
            await prisma.user.update({
              where: { id: userId },
              data: { badgeRemoved: false, badgeSubscriptionId: null },
            });
          }
          console.log(`Badge add-on canceled for user ${userId || 'unknown'}`);
          break;
        }
        const userId = subscription.metadata?.userId;

        if (userId) {
          await prisma.user.update({
            where: { id: userId },
            data: {
              plan: 'free',
              subscriptionStatus: 'canceled',
              stripeSubscriptionId: null,
            },
          });

          console.log(`✅ Subscription canceled for user ${userId}`);
        }
        break;
      }

      case 'invoice.payment_succeeded': {
        await markSubscriptionStatus(event.data.object, 'active');
        break;
      }

      case 'invoice.payment_failed': {
        await markSubscriptionStatus(event.data.object, 'past_due');
        break;
      }

      // Shop payments are made on the owner's connected account, so the event carries event.account.
      case 'checkout.session.completed': {
        const session = event.data.object;
        if (session.metadata?.kind === 'shop' && event.account) {
          await recordPaidSession(session, event.account);
          console.log(`✅ Shop order recorded for session ${session.id}`);
        }
        if (session.metadata?.kind === 'credits' && session.payment_status === 'paid') {
          const added = await fulfilCreditPurchase(session);
          console.log(added ? `✅ Credits added for session ${session.id}` : `Credits already added for session ${session.id}`);
        }
        if (session.metadata?.kind === 'badge' && session.subscription && session.metadata?.userId) {
          await prisma.user.update({
            where: { id: session.metadata.userId },
            data: { badgeSubscriptionId: session.subscription, badgeRemoved: session.status === 'complete' },
          });
        }
        break;
      }

      case 'payment_intent.succeeded': {
        const paymentIntent = event.data.object;
        console.log(`✅ Payment intent succeeded: ${paymentIntent.id}`);
        break;
      }

      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(400).json({ error: 'Webhook verification failed' });
  }
};

const getPlans = async (req, res) => {
  res.json(PAID_PLANS);
};

// Public prices for the landing page and billing. Pack prices and the VAT switch live on the server.
const getOffers = async (req, res) => {
  res.json({
    vatRegistered: vatRegistered(),
    packs: CREDIT_PACKS.map((pack) => ({
      id: pack.id,
      credits: pack.credits,
      amountPence: pack.amountPence,
      label: pack.label,
      popular: Boolean(pack.popular),
      best: Boolean(pack.best),
    })),
    badge: { pricePence: BADGE_ADDON.price, name: BADGE_ADDON.name },
  });
};

module.exports = { createCheckoutSession, createCreditCheckout, createBadgeCheckout, handleWebhook, getPlans, getOffers };
