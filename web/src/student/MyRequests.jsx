import { useEffect, useState } from 'react';
import { api } from '../api';

const LABEL = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' };

export default function MyRequests() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.myRequests().then((r) => setItems(r.requests)).catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!items) return <p className="note">Loading…</p>;
  if (!items.length) return <p className="note">No requests yet. Use "Request" to ask for a pass.</p>;

  return (
    <section>
      <h2>My requests</h2>
      <ul className="cards">
        {items.map((r) => (
          <li key={r.id} className="card">
            <div className="card-head">
              <strong>{r.reason}</strong>
              <span className={`pill ${r.status}`}>{LABEL[r.status] || r.status}</span>
            </div>
            <p>{r.date} · {r.from}–{r.to}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
