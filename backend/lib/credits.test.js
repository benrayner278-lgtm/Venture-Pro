const test = require('node:test');
const assert = require('node:assert/strict');
const { nextGrant, spendSplit } = require('./credits');
const { planKeyForAmount } = require('./plans');

test('carry is capped at one month of plan credits', () => {
  const next = nextGrant(500, 0, 60);
  assert.equal(next.balance, 120);
  assert.equal(next.purchased, 0);
});

test('bought credits are not capped by the monthly grant', () => {
  const next = nextGrant(500, 500, 60);
  assert.equal(next.balance, 560);
  assert.equal(next.purchased, 500);
});

test('a mix of plan and bought credits caps only the plan part', () => {
  const next = nextGrant(200, 50, 60);
  assert.equal(next.balance, 170);
  assert.equal(next.purchased, 50);
});

test('plan credits are spent before bought credits', () => {
  const taken = spendSplit(100, 40, 70);
  assert.deepEqual(taken, { balance: 30, purchased: 30, fromPurchased: 10 });
});

test('a spend that fits in plan credits leaves bought credits untouched', () => {
  const taken = spendSplit(80, 10, 20);
  assert.deepEqual(taken, { balance: 60, purchased: 10, fromPurchased: 0 });
});

test('bought credits are spent only after plan credits are gone', () => {
  const taken = spendSplit(50, 50, 20);
  assert.deepEqual(taken, { balance: 30, purchased: 30, fromPurchased: 20 });
});

test('the badge add-on price is not treated as a plan', () => {
  assert.equal(planKeyForAmount(499), null);
});
