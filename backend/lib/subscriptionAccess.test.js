const test = require('node:test');
const assert = require('node:assert/strict');
const { accessPlanKey } = require('./plans');
const { upgradeCredits, subscriptionChange } = require('./subscriptionAccess');

const month = '2026-12';

test('a failed payment does not keep paid features', () => {
  assert.equal(accessPlanKey({ plan: 'premium', subscriptionStatus: 'past_due' }), 'free');
  assert.equal(accessPlanKey({ plan: 'premium', subscriptionStatus: 'active' }), 'premium');
  assert.equal(accessPlanKey({ plan: 'free', subscriptionStatus: 'inactive' }), 'free');
});

test('an upgrade adds only the credit difference for a month already granted', () => {
  assert.equal(upgradeCredits('standard', 'premium', month, month), 1530 - 840);
  assert.equal(upgradeCredits('premium', 'standard', month, month), 0);
  assert.equal(upgradeCredits('standard', 'premium', '2026-11', month), 0);
});

test('an unknown Stripe price does not change the plan', () => {
  const user = { plan: 'premium', subscriptionStatus: 'active', creditsGrantedFor: month };
  const change = subscriptionChange(user, { amount: 1234, status: 'active', subscriptionId: 'sub_123', now: new Date('2026-12-03T00:00:00Z') });
  assert.equal(change.unknownAmount, 1234);
  assert.equal(change.data.plan, undefined);
  assert.equal(change.creditIncrease, 0);
  assert.equal(change.data.subscriptionStatus, 'active');
});

test('a past due subscription keeps the stored plan but adds no credits', () => {
  const user = { plan: 'premium', subscriptionStatus: 'active', creditsGrantedFor: month };
  const change = subscriptionChange(user, { amount: 4499, status: 'past_due', subscriptionId: 'sub_123', now: new Date('2026-12-03T00:00:00Z') });
  assert.equal(change.data.plan, undefined);
  assert.equal(change.data.subscriptionStatus, 'past_due');
  assert.equal(change.creditIncrease, 0);
});

test('an active upgrade records the new plan and the credit difference', () => {
  const user = { plan: 'standard', subscriptionStatus: 'active', creditsGrantedFor: month };
  const change = subscriptionChange(user, { amount: 4499, status: 'active', subscriptionId: 'sub_123', now: new Date('2026-12-03T00:00:00Z') });
  assert.equal(change.data.plan, 'premium');
  assert.equal(change.creditIncrease, 690);
});
