import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

export default function WardenApp() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [last, setLast] = useState(null); // result of the latest decision

  const load = useCallback(() => {
    api.listRequests().then((r) => setItems(r.requests)).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function decide(item, decision) {
    setBusyId(item.id);
    setError('');
    try {
      await api.decide(item.id, decision);
      setLast({ decision, student: item.student, reason: item.reason });
      setItems((list) => list.filter((r) => r.id !== item.id));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <section>
      <h2>Pending requests</h2>
      {last && (
        <div className={`banner ${last.decision}`} role="status">
          <strong>{last.decision === 'approved' ? 'Approved' : 'Rejected'}</strong>
          {last.student && <span> {last.student.name} ({last.student.roll}), {last.student.hostel} {last.student.room}</span>}
          <button className="btn small" onClick={() => setLast(null)}>Dismiss</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {!items && !error && <p className="note">Loading…</p>}
      {items && !items.length && <p className="note">No pending requests.</p>}
      <ul className="cards">
        {(items || []).map((r) => (
          <li key={r.id} className="card">
            <div className="card-head"><strong>{r.student?.name}</strong><span>{r.student?.roll}</span></div>
            <p>{r.student?.hostel} · Room {r.student?.room} · {r.student?.phone}</p>
            <p><b>Reason:</b> {r.reason}</p>
            <p>{r.date} · {r.from}–{r.to}</p>
            <div className="row">
              <button className="btn ok" disabled={busyId === r.id} onClick={() => decide(r, 'approved')}>Approve</button>
              <button className="btn bad" disabled={busyId === r.id} onClick={() => decide(r, 'rejected')}>Reject</button>
            </div>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={load}>Refresh</button>
    </section>
  );
}
