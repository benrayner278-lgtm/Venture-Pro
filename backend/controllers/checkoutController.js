const { getStripe } = require('../lib/stripe');

const prisma = require('../lib/prisma');
const { PAID_PLANS } = require('../lib/plans');
const { subscriptionChange } = require('../lib/subscriptionAccess');
const { recordPaidSession } = require('./shopController');
const { CREDIT_PRICE_PENCE, MIN_CREDIT_PURCHASE, MAX_CREDIT_PURCHASE, fulfilCreditPurchase } = require('../lib/credits');

// Buys credits for the basket. One Checkout session for the whole quantity, paid once.
const createCreditCheckout = async (req, res) => {
  try {
    const credits = Number(req.body?.credits);
    if (!Number.isInteger(credits) || credits < MIN_CREDIT_PURCHASE || credits > MAX_CREDIT_PURCHASE) {
      return res.status(400).json({ error: `Buy between ${MIN_CREDIT_PURCHASE} and ${MAX_CREDIT_PURCHASE} credits at a time` });
    }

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

    const base = process.env.FRONTEND_URL || 'http://localhost:3000';
    const session = await getStripe().checkout.sessions.create({
      customer: stripeCustomerId,
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            product_data: {
              name: 'Venture-Pro credits',
              description: 'Credits for website changes (12 each) and chatbot messages (1 each). Bought credits never expire.',
              tax_code: 'txcd_10000000', // Same SaaS tax code as the plan subscriptions. Confirm it with your accountant.
            },
            unit_amount: CREDIT_PRICE_PENCE,
          },
          quantity: credits,
        },
      ],
      mode: 'payment',
      billing_address_collection: 'required',
      // Not VAT registered: no tax is calculated or added to credit packs.
      managed_payments: { enabled: false },
      automatic_tax: { enabled: false },
      success_url: `${base}/billing?credits=success`,
      cancel_url: `${base}/billing?credits=canceled`,
      metadata: { kind: 'credits', userId, credits: String(credits) },
    });

    res.json({ url: session.url });
  } catch (error) {
    console.error('Credit checkout error:', error);
    res.status(500).json({ error: 'Failed to start the credit checkout' });
  }
};

const createCheckoutSession = async (req, res) => {
  try {
    const { planId } = req.body || {};
    const userId = req.userId;

    if (!planId) {
      return res.status(400).json({ error: 'Plan ID is required' });
    }

    if (!PAID_PLANS[planId]) {
      return res.status(400).json({ error: 'Invalid plan ID' });
    }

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
            unit_amount: plan.price,
            recurring: {
              interval: plan.interval,
            },
          },
          quantity: 1,
        },
      ],
      mode: 'subscription',
      billing_address_collection: 'required',
      // Not VAT registered: no tax is calculated or added to subscriptions.
      managed_payments: { enabled: false },
      automatic_tax: { enabled: false },
      success_url: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/billing?success=true&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/billing?canceled=true`,
      metadata: {
        userId,
        planId,
      },
      subscription_data: {
        metadata: { userId, planId },
      },
    });

    res.json({ sessionId: session.id, url: session.url });
  } catch (error) {
    console.error('Checkout error:', error);
    res.status(500).json({ error: 'Failed to create checkout session' });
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

const syncSubscription = async (subscription) => {
  const user = await findSubscriber({
    userId: subscription.metadata?.userId,
    customerId: subscription.customer,
    subscriptionId: subscription.id,
  });
  if (!user) {
    console.error(`Subscription ${subscription.id} did not match an account`);
    return;
  }

  const amount = subscription.items?.data?.[0]?.price?.unit_amount;
  const change = subscriptionChange(user, { amount, status: subscription.status, subscriptionId: subscription.id });
  if (change.unknownAmount != null) {
    console.error(`Unknown subscription amount ${change.unknownAmount} for user ${user.id}; plan left unchanged`);
  }
  await applySubscription(user, change);
  console.log(`Subscription ${subscription.status} for user ${user.id}, plan: ${change.data.plan || '(unchanged)'}`);
};

const markSubscriptionStatus = async (invoice, status) => {
  if (!invoice.subscription) return;
  const user = await findSubscriber({ customerId: invoice.customer, subscriptionId: invoice.subscription });
  if (!user) {
    console.error(`Invoice ${invoice.id} did not match an account`);
    return;
  }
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

module.exports = { createCheckoutSession, createCreditCheckout, handleWebhook, getPlans };
