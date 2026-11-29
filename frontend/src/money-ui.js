// B05: display helpers for the deposit and transfer screens. Pure functions, so
// node --test covers them; balances may be BigInt (see api.js), so every
// comparison and subtraction goes through BigInt.
import { exponentOf, formatMinor, MAX_MINOR } from './money.js';

const toBig = value => (typeof value === 'bigint' ? value : BigInt(value));

// 1254050 INR -> "12,540.50"; 1500 JPY -> "1,500".
export function formatAmount(minor, currency) {
  const plain = formatMinor(minor, currency);
  const sign = plain.startsWith('-') ? '-' : '';
  const [whole, fraction] = plain.replace('-', '').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sign + grouped + (fraction === undefined ? '' : '.' + fraction);
}

export function shortId(id) {
  return String(id).slice(0, 8);
}

// Banks show only the end of an account number; wallets get the same treatment.
export function maskId(id) {
  return '•••• ' + String(id).replace(/-/g, '').slice(-4);
}

// A stable hue for a wallet's monogram avatar, so the same recipient keeps its colour.
export function avatarHue(id) {
  let hash = 0;
  for (const character of String(id)) hash = (hash * 31 + character.charCodeAt(0)) % 360;
  return hash;
}

// The balance a wallet would have after this operation; null when unknown.
export function balanceAfter(balance, amountMinor, kind) {
  if (balance === undefined || balance === null || amountMinor === null) return null;
  const change = toBig(amountMinor);
  return kind === 'deposit' ? toBig(balance) + change : toBig(balance) - change;
}

export function exceedsBalance(balance, amountMinor) {
  if (balance === undefined || balance === null || amountMinor === null) return false;
  return toBig(amountMinor) > toBig(balance);
}

// Quick amounts: whole units for deposits, shares of the balance for transfers.
// Each value is a plain amount string that toMinorUnits accepts.
export function quickAmounts(kind, currency, balance) {
  const exponent = exponentOf(currency);
  const scale = 10n ** BigInt(exponent);
  const cap = BigInt(MAX_MINOR);
  const options = kind === 'deposit'
    ? [100n, 500n, 1000n].map(units => ({ label: units.toLocaleString('en-US'), minor: units * scale }))
    : balance === undefined || balance === null || toBig(balance) <= 0n
      ? []
      : [['25%', 4n], ['50%', 2n], ['Max', 1n]].map(([label, divisor]) => ({
        label, minor: toBig(balance) / divisor,
      }));
  return options
    .filter(option => option.minor >= 1n && option.minor <= cap)
    .map(option => ({ label: option.label, text: formatMinor(option.minor, currency) }));
}

const EXPLANATIONS = {
  INSUFFICIENT_FUNDS: 'The sending wallet does not hold enough. Lower the amount or deposit first.',
  CURRENCY_MISMATCH: 'Both wallets must hold the currency of the transfer. Check the receiving wallet ID.',
  NOT_FOUND: 'No wallet has that ID. Ask the receiver to copy it from their Wallets page.',
  FORBIDDEN: 'You can only send from, or deposit into, your own wallets.',
  VALIDATION_ERROR: 'Something in the form is not valid. Check the amount and wallet IDs.',
  IDEMPOTENCY_CONFLICT: 'This key was already used for a different request. Start a new operation.',
  IDEMPOTENCY_KEY_MISSING: 'The request had no Idempotency-Key. Start a new operation.',
  UNAUTHENTICATED: 'Your session token was not accepted. Sign out and sign in again.',
  DATABASE_BUSY: 'The ledger was busy. Send again with the same key; nothing moves twice.',
  INTERNAL_ERROR: 'The server failed. Send again with the same key; nothing moves twice.',
  TIMEOUT: 'No answer arrived in time. Send again with the same key; nothing moves twice.',
  NETWORK_ERROR: 'The API could not be reached. Send again with the same key once it is back.',
};

export function explainError(code) {
  return EXPLANATIONS[code] || 'The request did not complete. Check the details and try again.';
}

// Activity in this browser tab: amounts, IDs and keys only, never tokens.
export const activityKey = 'ledger.moneyActivity';
const ACTIVITY_LIMIT = 8;

export function readActivity(storage = globalThis.sessionStorage) {
  try {
    const entries = JSON.parse(storage?.getItem(activityKey) || '[]');
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
}

export function recordActivity(entry, storage = globalThis.sessionStorage) {
  const entries = [{ ...entry, amount_minor: String(entry.amount_minor) },
    ...readActivity(storage)].slice(0, ACTIVITY_LIMIT);
  storage?.setItem(activityKey, JSON.stringify(entries));
  return entries;
}

export function recentRecipients(entries, ownWalletIds = []) {
  const own = new Set(ownWalletIds);
  const seen = [];
  for (const entry of entries) {
    if (entry.kind === 'transfer' && entry.outcome === 'done' && entry.to
      && !own.has(entry.to) && !seen.includes(entry.to)) seen.push(entry.to);
  }
  return seen.slice(0, 3);
}
