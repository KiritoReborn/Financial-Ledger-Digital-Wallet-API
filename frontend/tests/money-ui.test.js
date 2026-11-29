// B05: display helpers for the deposit and transfer screens.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activityKey, avatarHue, balanceAfter, exceedsBalance, explainError, formatAmount, maskId,
  quickAmounts, readActivity, recentRecipients, recordActivity, shortId,
} from '../src/money-ui.js';
import { toMinorUnits } from '../src/money.js';

function memoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
}

test('groups thousands for each currency, including BigInt balances', () => {
  assert.equal(formatAmount(1254050, 'INR'), '12,540.50');
  assert.equal(formatAmount(5, 'USD'), '0.05');
  assert.equal(formatAmount(1500, 'JPY'), '1,500');
  assert.equal(formatAmount(-123456789, 'INR'), '-1,234,567.89');
  assert.equal(formatAmount(9007199254740993n, 'JPY'), '9,007,199,254,740,993');
});

test('shortens wallet and transaction IDs', () => {
  assert.equal(shortId('07dabe09-6353-48d5-9920-a510fe46dbfd'), '07dabe09');
});

test('masks wallet IDs like account numbers, showing the last four characters', () => {
  assert.equal(maskId('07dabe09-6353-48d5-9920-a510fe46dbfd'), '•••• dbfd');
  assert.equal(maskId('5c170642-d367-4307-9aa2-20b9708097b7'), '•••• 97b7');
});

test('avatar hues are stable per wallet and within the colour wheel', () => {
  const id = '5c170642-d367-4307-9aa2-20b9708097b7';
  assert.equal(avatarHue(id), avatarHue(id));
  assert.notEqual(avatarHue(id), avatarHue('07dabe09-6353-48d5-9920-a510fe46dbfd'));
  for (const sample of [id, 'a', '']) assert.ok(avatarHue(sample) >= 0 && avatarHue(sample) < 360);
});

test('computes the balance after with BigInt, for numbers and BigInts alike', () => {
  assert.equal(balanceAfter(1000, 250, 'transfer'), 750n);
  assert.equal(balanceAfter(1000, 250, 'deposit'), 1250n);
  assert.equal(balanceAfter(9007199254740993n, 1, 'deposit'), 9007199254740994n);
  assert.equal(balanceAfter(1000, null, 'transfer'), null);
  assert.equal(balanceAfter(undefined, 5, 'transfer'), null);
});

test('flags an amount above the balance', () => {
  assert.equal(exceedsBalance(100, 101), true);
  assert.equal(exceedsBalance(100, 100), false);
  assert.equal(exceedsBalance(9007199254740993n, 9007199254740992), false);
  assert.equal(exceedsBalance(100, null), false);
});

test('deposit chips are whole units in the currency exponent', () => {
  assert.deepEqual(quickAmounts('deposit', 'INR'), [
    { label: '100', text: '100.00' }, { label: '500', text: '500.00' },
    { label: '1,000', text: '1000.00' },
  ]);
  assert.deepEqual(quickAmounts('deposit', 'JPY').map(option => option.text), ['100', '500', '1000']);
});

test('transfer chips are shares of the balance and parse back exactly', () => {
  const options = quickAmounts('transfer', 'INR', 1254050);
  assert.deepEqual(options.map(option => option.label), ['25%', '50%', 'Max']);
  assert.deepEqual(options.map(option => toMinorUnits(option.text, 'INR')), [313512, 627025, 1254050]);
});

test('transfer chips are hidden for an empty wallet and capped at the API limit', () => {
  assert.deepEqual(quickAmounts('transfer', 'INR', 0), []);
  assert.deepEqual(quickAmounts('transfer', 'INR', null), []);
  // 25% of 3 yen rounds down to 0 and is dropped; 50% is 1 yen, still valid.
  assert.deepEqual(quickAmounts('transfer', 'JPY', 3).map(option => option.label), ['50%', 'Max']);
  const huge = quickAmounts('transfer', 'JPY', 4_000_000_000_000n);
  assert.deepEqual(huge.map(option => option.label), ['25%']);
});

test('every API error code has a plain explanation, with a fallback', () => {
  for (const code of ['INSUFFICIENT_FUNDS', 'CURRENCY_MISMATCH', 'NOT_FOUND', 'FORBIDDEN',
    'VALIDATION_ERROR', 'IDEMPOTENCY_CONFLICT', 'UNAUTHENTICATED', 'DATABASE_BUSY', 'TIMEOUT',
    'NETWORK_ERROR', 'INTERNAL_ERROR']) {
    assert.doesNotMatch(explainError(code), /did not complete/, code);
  }
  assert.match(explainError('SOMETHING_NEW'), /did not complete/);
  assert.match(explainError('TIMEOUT'), /same key/);
});

test('activity keeps the newest eight entries and stores no token', () => {
  const storage = memoryStorage();
  for (let index = 0; index < 10; index += 1) {
    recordActivity({ at: String(index), kind: 'deposit', outcome: 'done',
      amount_minor: 10n ** 15n, currency: 'INR', key: 'k' + index }, storage);
  }
  const entries = readActivity(storage);
  assert.equal(entries.length, 8);
  assert.equal(entries[0].at, '9');
  assert.equal(entries[0].amount_minor, '1000000000000000');
  assert.doesNotMatch(storage.getItem(activityKey), /token|Bearer/i);
});

test('unreadable activity storage is treated as empty', () => {
  assert.deepEqual(readActivity(memoryStorage({ [activityKey]: '{not json' })), []);
  assert.deepEqual(readActivity(memoryStorage({ [activityKey]: '{"a":1}' })), []);
  assert.deepEqual(readActivity(undefined), []);
});

test('recent recipients are distinct, successful, other people\'s wallets', () => {
  const entries = [
    { kind: 'transfer', outcome: 'done', to: 'bob' },
    { kind: 'transfer', outcome: 'rejected', to: 'eve' },
    { kind: 'transfer', outcome: 'done', to: 'bob' },
    { kind: 'transfer', outcome: 'done', to: 'mine' },
    { kind: 'deposit', outcome: 'done' },
    { kind: 'transfer', outcome: 'done', to: 'carol' },
  ];
  assert.deepEqual(recentRecipients(entries, ['mine']), ['bob', 'carol']);
});
