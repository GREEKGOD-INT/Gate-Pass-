import { useState } from 'react';
import { api } from '../api';

const today = () => new Date().toISOString().slice(0, 10);

export default function RequestPass({ onDone }) {
  const [form, setForm] = useState({ reason: '', date: today(), from: '09:00', to: '18:00' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (form.to <= form.from) return setError('End time must be after start time.');
    setBusy(true);
    setError('');
    try {
      await api.createRequest(form);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <h2>Request a pass</h2>
      <label>Reason
        <textarea value={form.reason} onChange={set('reason')} rows={3} required />
      </label>
      <label>Date
        <input type="date" value={form.date} min={today()} onChange={set('date')} required />
      </label>
      <div className="row">
        <label>From <input type="time" value={form.from} onChange={set('from')} required /></label>
        <label>To <input type="time" value={form.to} onChange={set('to')} required /></label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
    </form>
  );
}
