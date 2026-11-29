// B05 deposit and transfer screens (FR-1.6, FR-1.7, FR-2.4 to FR-2.9).
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api.js';
import { toMinorUnits } from './money.js';
import {
  balanceAfter, exceedsBalance, explainError, formatAmount, quickAmounts, readActivity,
  recentRecipients, recordActivity, shortId,
} from './money-ui.js';
import { newOperation, sendOperation } from './operation.js';
import './money-pages.css';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DESCRIPTION_LIMIT = 200;

function useWallets() {
  const [state, setState] = useState({ wallets: null, error: null });
  const load = useCallback(signal => api('/wallets', { signal })
    .then(({ data }) => setState({ wallets: data.wallets, error: null }))
    .catch(error => { if (!signal?.aborted) setState({ wallets: [], error }); }), []);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);
  return { ...state, reload: () => load() };
}

// One operation at a time: a new key per submit, the same key for "Send again".
function useOperation(kind, onDone) {
  const [operation, setOperation] = useState(null);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [activity, setActivity] = useState(() => readActivity());

  async function run(next, details) {
    setOperation({ ...next, details });
    setPending(true);
    const outcome = await sendOperation(next);
    setPending(false);
    setResult(outcome);
    const status = outcome.outcome === 'done' && outcome.replayed ? 'replayed' : outcome.outcome;
    setActivity(recordActivity({
      at: new Date().toISOString(), kind, outcome: status, code: outcome.code || null,
      amount_minor: next.body.amount_minor, currency: details.currency, to: details.to || null,
      txn: outcome.data?.id || null, key: next.key,
    }));
    if (outcome.outcome === 'done') onDone();
  }

  return {
    operation, result, pending, activity,
    uncertain: result?.outcome === 'uncertain',
    start: (path, body, details) => run(newOperation(path, body), details),
    resend: () => run(operation, operation.details),
    discard: () => { setOperation(null); setResult(null); },
  };
}

function useAmount(currency) {
  const [text, setText] = useState('');
  let minor = null;
  let error = null;
  if (text && currency) {
    try { minor = toMinorUnits(text, currency); } catch (problem) { error = problem.message; }
  }
  return { text, setText, minor, error };
}

function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);
  if (!navigator.clipboard) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* Clipboard permission refused; the value stays selectable. */ }
  }
  return <button type="button" className="mp-icon-button" onClick={copy}
    aria-label={copied ? `${label} copied` : `Copy ${label}`}>{copied ? 'Copied' : 'Copy'}</button>;
}

function PageHeader({ title, lede }) {
  // A div, not <header>: the shell styles every <header> as its navigation bar.
  return <div className="mp-header">
    <p className="mp-eyebrow">Simulated funds · no real money</p>
    <h1>{title}</h1>
    <p className="mp-lede">{lede}</p>
  </div>;
}

function WalletPicker({ legend, wallets, selected, onSelect }) {
  const name = useId();
  return <fieldset className="mp-fieldset">
    <legend>{legend}</legend>
    <div className="mp-wallets">
      {wallets.map(wallet => <label key={wallet.id}
        className={'mp-wallet' + (wallet.id === selected?.id ? ' is-selected' : '')}>
        <input type="radio" name={name} value={wallet.id} checked={wallet.id === selected?.id}
          onChange={() => onSelect(wallet.id)}
          aria-label={`${wallet.currency} wallet, balance ${formatAmount(wallet.balance_minor,
            wallet.currency)}, ID ${shortId(wallet.id)}`}/>
        <span className="mp-currency">{wallet.currency}</span>
        <span className="mp-wallet-balance">{formatAmount(wallet.balance_minor, wallet.currency)}</span>
        <span className="mp-wallet-id">ID {shortId(wallet.id)}…</span>
      </label>)}
    </div>
  </fieldset>;
}

function AmountField({ amount, currency, quick }) {
  const helpId = useId();
  return <div className="mp-field">
    <label htmlFor="amount">Amount</label>
    <div className={'mp-amount' + (amount.error ? ' has-error' : '')}>
      <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0"
        value={amount.text} onChange={event => amount.setText(event.target.value)}
        aria-invalid={Boolean(amount.error)} aria-describedby={helpId}/>
      <span className="mp-amount-currency" aria-hidden="true">{currency}</span>
    </div>
    {quick.length > 0 && <div className="mp-chips" role="group" aria-label="Quick amounts">
      {quick.map(option => <button type="button" key={option.label} className="mp-chip"
        onClick={() => amount.setText(option.text)}>{option.label}</button>)}
    </div>}
    <p id={helpId} className={amount.error ? 'mp-help is-error' : 'mp-help'}>
      {amount.error || (amount.minor !== null
        ? `${amount.minor.toLocaleString('en-US')} minor units are sent to the API.`
        : currency === 'JPY' ? 'Whole yen only.' : 'Up to two decimal places.')}
    </p>
  </div>;
}

function NeedsWallets({ state, children }) {
  if (!state.wallets) return <div className="mp-card"><p role="status">Loading your wallets…</p></div>;
  if (state.error) {
    return <div className="mp-card"><p role="alert" className="mp-help is-error">
      {state.error.code || 'REQUEST_FAILED'} · {state.error.message}</p></div>;
  }
  if (!state.wallets.length) {
    return <div className="mp-card mp-empty">
      <p><strong>You have no wallets yet.</strong></p>
      <p>Create one on the <Link to="/wallets">Wallets</Link> page, then come back.</p>
    </div>;
  }
  return children;
}

function SummaryRow({ label, children, tone }) {
  return <div className={'mp-row' + (tone ? ' is-' + tone : '')}><dt>{label}</dt><dd>{children}</dd></div>;
}

function Receipt({ op, title }) {
  const { operation, result, pending } = op;
  const heading = useRef(null);
  useEffect(() => { if (result && !pending) heading.current?.focus(); }, [result, pending]);
  if (!operation) return null;
  const { details } = operation;
  const amount = `${formatAmount(operation.body.amount_minor, details.currency)} ${details.currency}`;
  if (pending) {
    return <div className="mp-receipt is-pending" role="status" aria-live="polite">
      <span className="mp-spinner" aria-hidden="true"/>
      <p><strong>Sending {amount}…</strong> Keep this page open.</p>
    </div>;
  }
  const tone = result.outcome === 'done' ? 'done' : result.outcome;
  const icon = { done: '✓', uncertain: '!', rejected: '×' }[tone];
  return <div className={'mp-receipt is-' + tone} aria-live="polite">
    <div className="mp-receipt-head">
      <span className="mp-status-icon" aria-hidden="true">{icon}</span>
      <h2 tabIndex={-1} ref={heading}>
        {tone === 'done' ? title(amount) : tone === 'uncertain' ? 'Outcome unknown' : 'Not sent'}
        {result.replayed && <span className="mp-badge">Replayed</span>}
      </h2>
    </div>
    {tone === 'done' && <p className="mp-receipt-note">{result.replayed
      ? 'The server returned the stored result for this key. No money moved again.'
      : 'Recorded once in the ledger.'}</p>}
    {tone !== 'done' && <p className="mp-receipt-note"><strong>{result.code}</strong> · {explainError(result.code)}</p>}
    <dl className="mp-details">
      {result.data?.id && <SummaryRow label="Transaction">
        <code>{result.data.id}</code><CopyButton value={result.data.id} label="transaction ID"/>
      </SummaryRow>}
      <SummaryRow label="Idempotency-Key">
        <code>{operation.key}</code><CopyButton value={operation.key} label="idempotency key"/>
      </SummaryRow>
      {result.data?.created_at && <SummaryRow label="Recorded">
        {new Date(result.data.created_at).toLocaleString()}</SummaryRow>}
    </dl>
    {tone !== 'rejected' && <div className="mp-actions">
      <button type="button" onClick={op.resend}>Send again with same key</button>
      {op.uncertain && <button type="button" className="mp-secondary" onClick={op.discard}>
        Discard and start a new operation</button>}
    </div>}
  </div>;
}

function Activity({ entries }) {
  if (!entries.length) return null;
  return <section className="mp-card mp-activity" aria-labelledby="activity-heading">
    <h2 id="activity-heading">Recent activity in this tab</h2>
    <ol>
      {entries.map(entry => <li key={entry.at + entry.key}>
        <span className={'mp-pill is-' + entry.outcome}>{entry.outcome}</span>
        <span className="mp-activity-what">
          {entry.kind === 'deposit' ? 'Deposit' : 'Transfer'}{' '}
          {formatAmount(entry.amount_minor, entry.currency)} {entry.currency}
          {entry.to && <> to {shortId(entry.to)}…</>}
        </span>
        <time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString()}</time>
      </li>)}
    </ol>
    <p className="mp-help">Kept only in this browser tab. Tokens are never stored here.</p>
  </section>;
}

function Layout({ header, form, summary, after }) {
  return <div className="mp-page">
    {header}
    <div className="mp-grid">
      <div className="mp-main">{form}</div>
      <aside className="mp-aside" aria-label="Summary">{summary}</aside>
    </div>
    {after}
  </div>;
}

export function DepositPage() {
  const wallets = useWallets();
  const [walletId, setWalletId] = useState(
    () => new URLSearchParams(window.location.search).get('wallet_id') || '');
  const wallet = wallets.wallets?.find(item => item.id === walletId) || wallets.wallets?.[0];
  const amount = useAmount(wallet?.currency);
  // After a success the form clears, so a second click cannot start a second deposit.
  const op = useOperation('deposit', () => { wallets.reload(); amount.setText(''); });
  const after = wallet ? balanceAfter(wallet.balance_minor, amount.minor, 'deposit') : null;
  const blocked = op.pending || op.uncertain || amount.minor === null || !wallet;

  function submit(event) {
    event.preventDefault();
    if (blocked) return;
    op.start(`/wallets/${wallet.id}/deposit`, { amount_minor: amount.minor },
      { currency: wallet.currency });
  }

  return <Layout
    header={<PageHeader title="Deposit" lede="Add simulated funds to one of your wallets."/>}
    form={<NeedsWallets state={wallets}>
      <form className="mp-card mp-form" onSubmit={submit}>
        <WalletPicker legend="Into your wallet" wallets={wallets.wallets || []} selected={wallet}
          onSelect={setWalletId}/>
        <AmountField amount={amount} currency={wallet?.currency}
          quick={wallet ? quickAmounts('deposit', wallet.currency) : []}/>
        <button className="mp-submit" disabled={blocked}>
          {op.pending ? 'Depositing…' : amount.minor !== null && wallet
            ? `Deposit ${formatAmount(amount.minor, wallet.currency)} ${wallet.currency}` : 'Deposit'}
        </button>
        {op.uncertain && <p className="mp-help">Resolve the last operation before starting a new one.</p>}
      </form>
      <Receipt op={op} title={value => `Deposited ${value}`}/>
    </NeedsWallets>}
    summary={wallet && <div className="mp-card mp-summary">
      <h2>Summary</h2>
      <dl>
        <SummaryRow label="Wallet">{wallet.currency} · {shortId(wallet.id)}…</SummaryRow>
        <SummaryRow label="Balance now">{formatAmount(wallet.balance_minor, wallet.currency)}</SummaryRow>
        <SummaryRow label="Deposit">{amount.minor === null ? '—'
          : '+' + formatAmount(amount.minor, wallet.currency)}</SummaryRow>
        <SummaryRow label="Balance after" tone="total">
          {after === null ? '—' : formatAmount(after, wallet.currency)}</SummaryRow>
      </dl>
      <p className="mp-help">Each click gets its own Idempotency-Key, so a retry can never deposit twice.</p>
    </div>}
    after={<Activity entries={op.activity}/>}
  />;
}

export function TransferPage() {
  const wallets = useWallets();
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [description, setDescription] = useState('');
  const source = wallets.wallets?.find(item => item.id === fromId) || wallets.wallets?.[0];
  const amount = useAmount(source?.currency);
  // After a success the amount and note clear, so a second click cannot send twice.
  const op = useOperation('transfer', () => {
    wallets.reload();
    amount.setText('');
    setDescription('');
  });
  const target = toId.trim();
  const ownTarget = wallets.wallets?.find(item => item.id === target.toLowerCase());
  const targetError = target && !UUID_PATTERN.test(target) ? 'That is not a wallet ID (a UUID).'
    : target && target.toLowerCase() === source?.id ? 'Choose a different wallet from the sender.'
      : ownTarget && ownTarget.currency !== source?.currency
        ? `Your ${ownTarget.currency} wallet cannot receive ${source?.currency}.` : null;
  const tooMuch = source ? exceedsBalance(source.balance_minor, amount.minor) : false;
  const after = source ? balanceAfter(source.balance_minor, amount.minor, 'transfer') : null;
  const blocked = op.pending || op.uncertain || amount.minor === null || !source || !target
    || Boolean(targetError);
  const recent = recentRecipients(op.activity, (wallets.wallets || []).map(item => item.id));

  async function paste() {
    try { setToId((await navigator.clipboard.readText()).trim()); } catch { /* Permission refused. */ }
  }

  function submit(event) {
    event.preventDefault();
    if (blocked) return;
    const body = { from_wallet_id: source.id, to_wallet_id: target.toLowerCase(),
      amount_minor: amount.minor, currency: source.currency };
    if (description.trim()) body.description = description.trim();
    op.start('/transfers', body, { currency: source.currency, to: body.to_wallet_id });
  }

  return <Layout
    header={<PageHeader title="Transfer"
      lede="Send simulated funds from your wallet to any wallet in the same currency."/>}
    form={<NeedsWallets state={wallets}>
      <form className="mp-card mp-form" onSubmit={submit}>
        <WalletPicker legend="From your wallet" wallets={wallets.wallets || []} selected={source}
          onSelect={setFromId}/>
        <div className="mp-field">
          <label htmlFor="to">To wallet ID</label>
          <div className="mp-inline">
            <input id="to" value={toId} autoComplete="off" spellCheck="false"
              placeholder="00000000-0000-4000-8000-000000000000"
              onChange={event => setToId(event.target.value)} aria-invalid={Boolean(targetError)}
              aria-describedby="to-help"/>
            {navigator.clipboard?.readText && <button type="button" className="mp-secondary"
              onClick={paste}>Paste</button>}
          </div>
          {recent.length > 0 && <div className="mp-chips" role="group" aria-label="Recent recipients">
            {recent.map(id => <button type="button" key={id} className="mp-chip"
              onClick={() => setToId(id)}>{shortId(id)}…</button>)}
          </div>}
          <p id="to-help" className={targetError ? 'mp-help is-error' : 'mp-help'}>
            {targetError || (target && UUID_PATTERN.test(target)
              ? '✓ Valid wallet ID. The server checks that it exists and holds ' + source?.currency + '.'
              : `Ask the receiver for the ID of their ${source?.currency || ''} wallet.`)}
          </p>
        </div>
        <AmountField amount={amount} currency={source?.currency}
          quick={source ? quickAmounts('transfer', source.currency, source.balance_minor) : []}/>
        <div className="mp-field">
          <label htmlFor="description">Note <span className="mp-optional">optional</span></label>
          <input id="description" maxLength={DESCRIPTION_LIMIT} value={description}
            placeholder="What is it for?" onChange={event => setDescription(event.target.value)}
            aria-describedby="description-count"/>
          <p id="description-count" className="mp-help mp-count">
            {description.length}/{DESCRIPTION_LIMIT}</p>
        </div>
        <button className="mp-submit" disabled={blocked}>
          {op.pending ? 'Sending…' : amount.minor !== null && source
            ? `Send ${formatAmount(amount.minor, source.currency)} ${source.currency}` : 'Send'}
        </button>
        {op.uncertain && <p className="mp-help">Resolve the last operation before starting a new one.</p>}
      </form>
      <Receipt op={op} title={value => `Sent ${value}`}/>
    </NeedsWallets>}
    summary={source && <div className="mp-card mp-summary">
      <h2>Summary</h2>
      <dl>
        <SummaryRow label="From">{source.currency} · {shortId(source.id)}…</SummaryRow>
        <SummaryRow label="To">{target && !targetError ? shortId(target) + '…' : '—'}</SummaryRow>
        <SummaryRow label="Balance now">{formatAmount(source.balance_minor, source.currency)}</SummaryRow>
        <SummaryRow label="Sending">{amount.minor === null ? '—'
          : '−' + formatAmount(amount.minor, source.currency)}</SummaryRow>
        <SummaryRow label="Balance after" tone={tooMuch ? 'warning' : 'total'}>
          {after === null ? '—' : formatAmount(after, source.currency)}</SummaryRow>
      </dl>
      {tooMuch && <p className="mp-help is-error" role="status">
        This is more than the wallet holds, so the server will refuse it.</p>}
      <p className="mp-help">Each click gets its own Idempotency-Key, so a retry can never send twice.</p>
    </div>}
    after={<Activity entries={op.activity}/>}
  />;
}
