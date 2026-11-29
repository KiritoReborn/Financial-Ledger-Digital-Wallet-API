import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api.js';
import { reviveHistoryId } from './ledger-demo.js';
import { formatMinor } from './money.js';

const types = { DEPOSIT: 'Deposit', TRANSFER: 'Transfer', REVERSAL: 'Reversal' };
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function RecentActivity({ wallets }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setEntries(null);
    setError('');
    Promise.all(wallets.map(async wallet => {
      const { data } = await api('/wallets/' + wallet.id + '/transactions?limit=5', {
        signal: controller.signal, revive: reviveHistoryId,
      });
      return data.entries;
    })).then(pages => {
      const latest = pages.flat().sort((a, b) => BigInt(a.id) > BigInt(b.id) ? -1 : 1);
      if (!controller.signal.aborted) setEntries(latest.slice(0, 5));
    }).catch(err => {
      if (!controller.signal.aborted) setError([err.code, err.message].filter(Boolean).join(' · '));
    });
    return () => controller.abort();
  }, [wallets]);

  return <section className="recent-activity">
    <div className="activity-heading"><h2>Recent activity</h2><Link to="/history">View history</Link></div>
    {error && <p role="alert">{error}</p>}
    {!entries && !error && <p role="status">Loading activity…</p>}
    {entries?.length === 0 && <p>Your first transaction will appear here.</p>}
    {entries?.map(entry => <Link className="activity-row" key={entry.id} to={'/wallets/' + entry.wallet_id + '/history'}>
      <span><strong>{types[entry.type]}</strong><small>{date.format(new Date(entry.created_at))}</small></span>
      <strong className={entry.direction === 'CREDIT' ? 'ledger-credit' : undefined}>
        {entry.direction === 'CREDIT' ? '+' : '−'}{formatMinor(entry.amount_minor, entry.currency)} {entry.currency}
      </strong>
    </Link>)}
  </section>;
}
