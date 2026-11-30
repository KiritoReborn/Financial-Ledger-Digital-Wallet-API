import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { currencyExponents } from '../currencies.js';
import { api } from './api.js';
import RecentActivity from './RecentActivity.jsx';
import { formatMinor } from './money.js';

export default function Wallets() {
  const [wallets, setWallets] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api('/wallets', { signal: controller.signal })
      .then(({ data }) => setWallets(data.wallets))
      .catch(err => {
        if (!controller.signal.aborted) setError([err.code, err.message].filter(Boolean).join(' · '));
      });
    return () => controller.abort();
  }, []);

  async function create(event) {
    event.preventDefault();
    const currency = new FormData(event.currentTarget).get('currency');
    setCreating(true);
    setError('');
    try {
      const { data } = await api('/wallets', { method: 'POST', body: { currency } });
      setWallets(current => [...current, data]);
    } catch (err) {
      setError([err.code, err.message].filter(Boolean).join(' · '));
    } finally {
      setCreating(false);
    }
  }

  const available = Object.keys(currencyExponents).filter(code => !wallets?.some(w => w.currency === code));
  return <section className="wallet-overview"><h1>Your wallets</h1>
    {error && <p role="alert">{error}</p>}
    {!wallets && !error && <p role="status">Loading wallets…</p>}
    {wallets?.length === 0 && <p>No wallets yet.</p>}
    <div className="wallet-grid">{wallets?.map(wallet => <article className="wallet-card" key={wallet.id}>
      <div className="wallet-face"><h2>{wallet.currency} wallet</h2>
      <p className="wallet-balance">{formatMinor(wallet.balance_minor, wallet.currency)} <small>{wallet.currency}</small></p></div>
      <label>Wallet ID
        <input readOnly value={wallet.id} onFocus={event => event.target.select()} />
      </label>
      <div className="wallet-actions"><Link to={'/wallets/' + wallet.id + '/history'}>History</Link>
      <Link to={'/deposit?wallet_id=' + encodeURIComponent(wallet.id)}>Deposit</Link></div>
    </article>)}</div>
    {wallets && available.length > 0 && <form onSubmit={create}>
      <label>New wallet currency
        <select name="currency">{available.map(code => <option key={code}>{code}</option>)}</select>
      </label>
      <button disabled={creating}>{creating ? 'Creating…' : 'Create wallet'}</button>
    </form>}
    {wallets?.length > 0 && <RecentActivity wallets={wallets} />}
  </section>;
}
