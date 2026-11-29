// B05 deposit and transfer screens (FR-1.6, FR-1.7, FR-2.4 to FR-2.9).
//
// Both follow the net-banking pattern: 1 Details, 2 Review, 3 Receipt. The
// Idempotency-Key is created only when the user confirms on the Review step;
// "Send again with same key" resends that stored operation; after an uncertain
// outcome nothing new can start until the user resends or discards.
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api.js';
import { toMinorUnits } from './money.js';
import Icon from './money-icons.jsx';
import {
  avatarHue, balanceAfter, exceedsBalance, explainError, formatAmount, maskId, quickAmounts,
  readActivity, recentRecipients, recordActivity,
} from './money-ui.js';
import { newOperation, sendOperation } from './operation.js';
import './money-pages.css';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DESCRIPTION_LIMIT = 200;
const STEPS = ['Details', 'Review', 'Receipt'];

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

// One operation at a time: a new key per confirmation, the same key for "Send again".
function useOperation(kind, onDone) {
  const [operation, setOperation] = useState(null);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [activity, setActivity] = useState(() => readActivity());

  async function run(next, details) {
    setOperation({ ...next, details });
    setResult(null);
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
    clear: () => { setOperation(null); setResult(null); },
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

function useToast() {
  const [message, setMessage] = useState('');
  const timer = useRef(null);
  const notify = useCallback(text => {
    setMessage(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(''), 1800);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const toast = <div className={'mp-toast' + (message ? ' is-visible' : '')} role="status"
    aria-live="polite">{message && <><Icon name="check" size={16}/>{message}</>}</div>;
  return { notify, toast };
}

function CopyButton({ value, label, notify }) {
  if (!navigator.clipboard) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      notify(`${label} copied`);
    } catch { notify('Copy was blocked by the browser'); }
  }
  return <button type="button" className="mp-icon-button" onClick={copy} aria-label={`Copy ${label}`}>
    <Icon name="copy" size={14}/></button>;
}

function SafetyStrip() {
  return <p className="mp-safety"><Icon name="shield" size={16}/>
    <span>Simulated funds only. This app asks for your access token on the Sign in page and
      nowhere else.</span></p>;
}

function PageHeader({ title, lede }) {
  // A div, not <header>: the shell styles every <header> as its navigation bar.
  return <div className="mp-header">
    <p className="mp-eyebrow">Payments</p>
    <h1>{title}</h1>
    <p className="mp-lede">{lede}</p>
  </div>;
}

function Stepper({ step }) {
  const current = STEPS.indexOf(step);
  return <ol className="mp-stepper" aria-label="Progress">
    {STEPS.map((label, index) => <li key={label}
      className={index < current ? 'is-done' : index === current ? 'is-current' : ''}
      aria-current={index === current ? 'step' : undefined}>
      <span className="mp-step-dot">{index < current ? <Icon name="check" size={14}/> : index + 1}</span>
      <span>{label}</span>
    </li>)}
  </ol>;
}

function Avatar({ id }) {
  return <span className="mp-avatar" style={{ '--hue': avatarHue(id) }} aria-hidden="true">
    {String(id).replace(/-/g, '').slice(-2).toUpperCase()}</span>;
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
          aria-label={`${wallet.currency} wallet ending ${maskId(wallet.id).slice(-4)}, balance `
            + formatAmount(wallet.balance_minor, wallet.currency)}/>
        <span className="mp-wallet-top"><span className="mp-currency">{wallet.currency}</span>
          <span className="mp-wallet-id">{maskId(wallet.id)}</span></span>
        <span className="mp-wallet-label">Available balance</span>
        <span className="mp-wallet-balance">{formatAmount(wallet.balance_minor, wallet.currency)}</span>
        <span className="mp-wallet-tick" aria-hidden="true"><Icon name="check" size={14}/></span>
      </label>)}
    </div>
  </fieldset>;
}

function AmountField({ amount, currency, quick }) {
  const helpId = useId();
  return <div className="mp-field">
    <label htmlFor="amount">Amount</label>
    <div className={'mp-amount' + (amount.error ? ' has-error' : '')}>
      <span className="mp-amount-currency" aria-hidden="true">{currency}</span>
      <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0.00"
        value={amount.text} onChange={event => amount.setText(event.target.value)}
        aria-invalid={Boolean(amount.error)} aria-describedby={helpId}/>
    </div>
    {quick.length > 0 && <div className="mp-chips" role="group" aria-label="Quick amounts">
      {quick.map(option => <button type="button" key={option.label} className="mp-chip"
        onClick={() => amount.setText(option.text)}>{option.label}</button>)}
    </div>}
    <p id={helpId} className={amount.error ? 'mp-help is-error' : 'mp-help'}>
      {amount.error || (amount.minor !== null
        ? `${amount.minor.toLocaleString('en-US')} minor units will be sent.`
        : currency === 'JPY' ? 'Whole yen only.' : 'Up to two decimal places.')}
    </p>
  </div>;
}

function NeedsWallets({ state, children }) {
  if (!state.wallets) {
    return <div className="mp-card mp-skeleton" role="status" aria-label="Loading your wallets">
      <span/><span/><span/></div>;
  }
  if (state.error) {
    return <div className="mp-card"><p role="alert" className="mp-help is-error">
      {state.error.code || 'REQUEST_FAILED'} · {state.error.message}</p></div>;
  }
  if (!state.wallets.length) {
    return <div className="mp-card mp-empty">
      <Icon name="wallet" size={28}/>
      <p><strong>You have no wallets yet.</strong></p>
      <p>Create one on the <Link to="/wallets">Wallets</Link> page, then come back.</p>
    </div>;
  }
  return children;
}

function Row({ label, children, tone }) {
  return <div className={'mp-row' + (tone ? ' is-' + tone : '')}><dt>{label}</dt><dd>{children}</dd></div>;
}

function Review({ amountText, rows, warning, onBack, onConfirm, verb }) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <div className="mp-card mp-review mp-enter">
    <h2 tabIndex={-1} ref={heading}>Review before you confirm</h2>
    <p className="mp-review-amount">{amountText}</p>
    <dl className="mp-details">{rows}</dl>
    {warning && <p className="mp-callout is-warning"><Icon name="alert" size={16}/>{warning}</p>}
    <p className="mp-help">Confirming creates a new Idempotency-Key. If the connection drops, you can
      send again with that key and the money still moves only once.</p>
    <div className="mp-actions">
      <button type="button" className="mp-secondary" onClick={onBack}>
        <Icon name="arrowLeft" size={16}/>Edit details</button>
      <button type="button" className="mp-primary" onClick={onConfirm}>
        {verb}<Icon name="arrowRight" size={16}/></button>
    </div>
  </div>;
}

function ProgressRing() {
  return <svg className="mp-ring" viewBox="0 0 48 48" aria-hidden="true">
    <circle cx="24" cy="24" r="20" className="mp-ring-track"/>
    <circle cx="24" cy="24" r="20" className="mp-ring-arc"/>
  </svg>;
}

function Receipt({ op, title, notify, onNew, onEdit, newLabel }) {
  const { operation, result, pending } = op;
  const heading = useRef(null);
  useEffect(() => { if (result && !pending) heading.current?.focus(); }, [result, pending]);
  if (!operation) return null;
  const { details } = operation;
  const amount = `${details.currency} ${formatAmount(operation.body.amount_minor, details.currency)}`;
  if (pending || !result) {
    return <div className="mp-card mp-receipt is-pending" role="status" aria-live="polite">
      <ProgressRing/>
      <div><p><strong>Sending {amount}</strong></p>
        <p className="mp-help">Keep this page open. Nothing is sent twice.</p></div>
    </div>;
  }
  const tone = result.outcome;
  function print() {
    document.body.classList.add('mp-print');
    const done = () => { document.body.classList.remove('mp-print'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }
  return <div className={'mp-card mp-receipt mp-enter is-' + tone}>
    <div className="mp-receipt-head">
      <span className="mp-status" aria-hidden="true">
        {tone === 'done' ? <svg viewBox="0 0 52 52" className="mp-check-draw">
          <circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-15"/></svg>
          : <Icon name={tone === 'uncertain' ? 'alert' : 'x'} size={22}/>}
      </span>
      <div>
        <h2 tabIndex={-1} ref={heading}>
          {tone === 'done' ? title : tone === 'uncertain' ? 'Outcome not confirmed' : 'Not sent'}
          {result.replayed && <span className="mp-badge"><Icon name="repeat" size={12}/>Replayed</span>}
        </h2>
        <p className="mp-receipt-amount">{amount}</p>
      </div>
    </div>
    <p className="mp-receipt-note">{tone === 'done'
      ? result.replayed
        ? 'The server returned the stored result for this key. No money moved again.'
        : 'Recorded once in the ledger.'
      : <><strong>{result.code}</strong> · {explainError(result.code)}</>}</p>
    <dl className="mp-details">
      {details.rows}
      {result.data?.id && <Row label="Reference">
        <code>{result.data.id}</code><CopyButton value={result.data.id} label="Reference" notify={notify}/>
      </Row>}
      <Row label="Idempotency-Key">
        <code>{operation.key}</code><CopyButton value={operation.key} label="Key" notify={notify}/>
      </Row>
      {result.data?.created_at && <Row label="Date and time">
        {new Date(result.data.created_at).toLocaleString()}</Row>}
    </dl>
    <div className="mp-actions mp-no-print">
      {tone !== 'rejected' && <button type="button" className={tone === 'done' ? 'mp-secondary' : 'mp-primary'}
        onClick={op.resend}><Icon name="repeat" size={16}/>Send again with same key</button>}
      {tone === 'done' && <button type="button" className="mp-secondary" onClick={print}>
        <Icon name="printer" size={16}/>Print receipt</button>}
      {tone === 'done' && <button type="button" className="mp-primary" onClick={onNew}>
        <Icon name="plus" size={16}/>{newLabel}</button>}
      {tone === 'uncertain' && <button type="button" className="mp-secondary" onClick={onNew}>
        Discard and start a new operation</button>}
      {tone === 'rejected' && <button type="button" className="mp-primary" onClick={onEdit}>
        <Icon name="arrowLeft" size={16}/>Edit details</button>}
    </div>
  </div>;
}

function Activity({ entries }) {
  if (!entries.length) return null;
  return <section className="mp-card mp-activity" aria-labelledby="activity-heading">
    <h2 id="activity-heading">Recent activity in this tab</h2>
    <ol>
      {entries.map(entry => <li key={entry.at + entry.key}>
        <span className={'mp-activity-icon is-' + entry.outcome} aria-hidden="true">
          <Icon name={entry.kind === 'deposit' ? 'plus' : 'send'} size={15}/></span>
        <span className="mp-activity-what">
          <strong>{entry.kind === 'deposit' ? 'Deposit' : 'Transfer'}
            {entry.to && <> to {maskId(entry.to)}</>}</strong>
          <time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString()}</time>
        </span>
        <span className="mp-activity-amount">{entry.kind === 'deposit' ? '+' : '−'}
          {formatAmount(entry.amount_minor, entry.currency)} {entry.currency}
          <span className={'mp-pill is-' + entry.outcome}>{entry.outcome}</span></span>
      </li>)}
    </ol>
    <p className="mp-help">Kept only in this browser tab. Tokens are never stored here.</p>
  </section>;
}

function QuickLinks() {
  return <nav className="mp-links" aria-label="Related pages">
    {[['/wallets', 'wallet', 'Your wallets', 'Balances and wallet IDs'],
      ['/history', 'history', 'Wallet history', 'Every entry, newest first']].map(
      ([to, icon, label, hint]) => <Link key={to} to={to} className="mp-link-card">
        <span className="mp-link-icon"><Icon name={icon}/></span>
        <span><strong>{label}</strong><span>{hint}</span></span>
        <Icon name="chevronRight" className="mp-link-chevron"/>
      </Link>)}
  </nav>;
}

function Layout({ title, lede, step, form, summary, activity, toast }) {
  return <div className="mp-page">
    <SafetyStrip/>
    <PageHeader title={title} lede={lede}/>
    <Stepper step={step}/>
    <div className="mp-grid">
      <div className="mp-main">{form}</div>
      <aside className="mp-aside" aria-label="Summary">{summary}</aside>
    </div>
    {activity}
    <QuickLinks/>
    {toast}
  </div>;
}

function Summary({ rows, note, warning }) {
  return <div className="mp-card mp-summary">
    <h2>Summary</h2>
    <dl>{rows}</dl>
    {warning && <p className="mp-help is-error" role="status">{warning}</p>}
    <p className="mp-help">{note}</p>
  </div>;
}

export function DepositPage() {
  const wallets = useWallets();
  const { notify, toast } = useToast();
  const [walletId, setWalletId] = useState(
    () => new URLSearchParams(window.location.search).get('wallet_id') || '');
  const [step, setStep] = useState('Details');
  const wallet = wallets.wallets?.find(item => item.id === walletId) || wallets.wallets?.[0];
  const amount = useAmount(wallet?.currency);
  // After a success the form clears, so a second click cannot start a second deposit.
  const op = useOperation('deposit', () => { wallets.reload(); amount.setText(''); });
  const after = wallet ? balanceAfter(wallet.balance_minor, amount.minor, 'deposit') : null;
  const ready = amount.minor !== null && Boolean(wallet) && !op.uncertain;
  const amountText = wallet && amount.minor !== null
    ? `${wallet.currency} ${formatAmount(amount.minor, wallet.currency)}` : '';
  const detailRows = wallet && <>
    <Row label="Into">{wallet.currency} wallet {maskId(wallet.id)}</Row>
    <Row label="Balance after">{after === null ? '—' : formatAmount(after, wallet.currency)}</Row>
  </>;

  function confirm() {
    op.start(`/wallets/${wallet.id}/deposit`, { amount_minor: amount.minor },
      { currency: wallet.currency, rows: <Row label="Into">{wallet.currency} wallet {maskId(wallet.id)}</Row> });
    setStep('Receipt');
  }

  return <Layout title="Deposit" lede="Add simulated funds to one of your wallets." step={step} toast={toast}
    form={<NeedsWallets state={wallets}>
      {step === 'Details' && <form className="mp-card mp-form mp-enter"
        onSubmit={event => { event.preventDefault(); if (ready) setStep('Review'); }}>
        <WalletPicker legend="Into your wallet" wallets={wallets.wallets || []} selected={wallet}
          onSelect={setWalletId}/>
        <AmountField amount={amount} currency={wallet?.currency}
          quick={wallet ? quickAmounts('deposit', wallet.currency) : []}/>
        <button className="mp-primary mp-submit" disabled={!ready}>
          Continue to review<Icon name="arrowRight" size={16}/></button>
        {op.uncertain && <p className="mp-help is-error">Resolve the last operation on its receipt first.</p>}
      </form>}
      {step === 'Review' && <Review amountText={amountText} rows={detailRows} verb="Confirm deposit"
        onBack={() => setStep('Details')} onConfirm={confirm}/>}
      {step === 'Receipt' && <Receipt op={op} title="Deposit successful" notify={notify}
        newLabel="Make another deposit"
        onNew={() => { op.clear(); setStep('Details'); }} onEdit={() => setStep('Details')}/>}
    </NeedsWallets>}
    summary={wallet && <Summary note="Every confirmation gets its own Idempotency-Key, so a retry can never deposit twice."
      rows={<>
        <Row label="Wallet">{wallet.currency} {maskId(wallet.id)}</Row>
        <Row label="Balance now">{formatAmount(wallet.balance_minor, wallet.currency)}</Row>
        <Row label="Deposit">{amount.minor === null ? '—' : '+' + formatAmount(amount.minor, wallet.currency)}</Row>
        <Row label="Balance after" tone="total">{after === null ? '—' : formatAmount(after, wallet.currency)}</Row>
      </>}/>}
    activity={<Activity entries={op.activity}/>}
  />;
}

export function TransferPage() {
  const wallets = useWallets();
  const { notify, toast } = useToast();
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [description, setDescription] = useState('');
  const [step, setStep] = useState('Details');
  const source = wallets.wallets?.find(item => item.id === fromId) || wallets.wallets?.[0];
  const amount = useAmount(source?.currency);
  // After a success the amount and note clear, so a second click cannot send twice.
  const op = useOperation('transfer', () => {
    wallets.reload();
    amount.setText('');
    setDescription('');
  });
  const target = toId.trim().toLowerCase();
  const ownTarget = wallets.wallets?.find(item => item.id === target);
  const targetError = target && !UUID_PATTERN.test(target) ? 'That is not a wallet ID (a UUID).'
    : target && target === source?.id ? 'Choose a different wallet from the sender.'
      : ownTarget && ownTarget.currency !== source?.currency
        ? `Your ${ownTarget.currency} wallet cannot receive ${source?.currency}.` : null;
  const tooMuch = source ? exceedsBalance(source.balance_minor, amount.minor) : false;
  const after = source ? balanceAfter(source.balance_minor, amount.minor, 'transfer') : null;
  const ready = amount.minor !== null && Boolean(source) && Boolean(target) && !targetError
    && !op.uncertain;
  const recent = recentRecipients(op.activity, (wallets.wallets || []).map(item => item.id));
  const amountText = source && amount.minor !== null
    ? `${source.currency} ${formatAmount(amount.minor, source.currency)}` : '';
  const routeRows = source && <>
    <Row label="From">{source.currency} wallet {maskId(source.id)}</Row>
    <Row label="To">{target && !targetError ? <><Avatar id={target}/>{maskId(target)}</> : '—'}</Row>
  </>;

  async function paste() {
    try {
      setToId((await navigator.clipboard.readText()).trim());
      notify('Wallet ID pasted');
    } catch { notify('Paste was blocked by the browser'); }
  }

  function confirm() {
    const body = { from_wallet_id: source.id, to_wallet_id: target,
      amount_minor: amount.minor, currency: source.currency };
    const note = description.trim();
    if (note) body.description = note;
    op.start('/transfers', body, { currency: source.currency, to: target, rows: <>
      {routeRows}{note && <Row label="Note">{note}</Row>}</> });
    setStep('Receipt');
  }

  return <Layout title="Transfer"
    lede="Send simulated funds from your wallet to any wallet in the same currency." step={step} toast={toast}
    form={<NeedsWallets state={wallets}>
      {step === 'Details' && <form className="mp-card mp-form mp-enter"
        onSubmit={event => { event.preventDefault(); if (ready) setStep('Review'); }}>
        <WalletPicker legend="From your wallet" wallets={wallets.wallets || []} selected={source}
          onSelect={setFromId}/>
        <div className="mp-field">
          <label htmlFor="to">To wallet ID</label>
          <div className="mp-inline">
            <input id="to" value={toId} autoComplete="off" spellCheck="false"
              placeholder="Paste the receiver's wallet ID"
              onChange={event => setToId(event.target.value)} aria-invalid={Boolean(targetError)}
              aria-describedby="to-help"/>
            {navigator.clipboard?.readText && <button type="button" className="mp-secondary"
              onClick={paste}><Icon name="paste" size={16}/>Paste</button>}
          </div>
          {recent.length > 0 && <div className="mp-recipients" role="group" aria-label="Recent recipients">
            {recent.map(id => <button type="button" key={id} className="mp-recipient"
              onClick={() => setToId(id)} aria-label={`Use recent recipient ${maskId(id)}`}>
              <Avatar id={id}/><span>{maskId(id)}</span></button>)}
          </div>}
          <p id="to-help" className={targetError ? 'mp-help is-error' : 'mp-help'}>
            {targetError || (target && UUID_PATTERN.test(target)
              ? `Valid wallet ID. The server checks that it exists and holds ${source?.currency}.`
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
        <button className="mp-primary mp-submit" disabled={!ready}>
          Continue to review<Icon name="arrowRight" size={16}/></button>
        {op.uncertain && <p className="mp-help is-error">Resolve the last operation on its receipt first.</p>}
      </form>}
      {step === 'Review' && <Review amountText={amountText} verb="Confirm and send"
        rows={<>{routeRows}{description.trim() && <Row label="Note">{description.trim()}</Row>}
          <Row label="Balance after" tone={tooMuch ? 'warning' : undefined}>
            {after === null ? '—' : formatAmount(after, source.currency)}</Row></>}
        warning={tooMuch ? 'This is more than the wallet holds, so the server will refuse it.' : null}
        onBack={() => setStep('Details')} onConfirm={confirm}/>}
      {step === 'Receipt' && <Receipt op={op} title="Transfer successful" notify={notify}
        newLabel="Make another transfer"
        onNew={() => { op.clear(); setToId(''); setStep('Details'); }} onEdit={() => setStep('Details')}/>}
    </NeedsWallets>}
    summary={source && <Summary
      note="Every confirmation gets its own Idempotency-Key, so a retry can never send twice."
      warning={tooMuch ? 'This is more than the wallet holds, so the server will refuse it.' : null}
      rows={<>
        <Row label="From">{source.currency} {maskId(source.id)}</Row>
        <Row label="To">{target && !targetError ? maskId(target) : '—'}</Row>
        <Row label="Balance now">{formatAmount(source.balance_minor, source.currency)}</Row>
        <Row label="Sending">{amount.minor === null ? '—' : '−' + formatAmount(amount.minor, source.currency)}</Row>
        <Row label="Balance after" tone={tooMuch ? 'warning' : 'total'}>
          {after === null ? '—' : formatAmount(after, source.currency)}</Row>
      </>}/>}
    activity={<Activity entries={op.activity}/>}
  />;
}
