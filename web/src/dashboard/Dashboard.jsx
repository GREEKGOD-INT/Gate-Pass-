import { useEffect, useState } from 'react';
import './dashboard.css';

const API = import.meta.env.VITE_USE_MOCK === 'false' ? import.meta.env.VITE_API_BASE_URL : ''; // empty = mock data
const now = Math.floor(Date.now() / 1000);
const MOCK = {
  head: { count: 2, recent: [
    { scanId: '1', name: 'Asha', scannerId: 'gate-1', scanTime: now },
    { scanId: '2', name: 'Ravi', scannerId: 'gate-2', scanTime: now - 40 }] },
  flags: { flags: [{ type: 'Possible proxy', message: 'Device dev-9 checked in 3 passes within 60 s', time: now }] },
};
const clock = s => new Date(s * 1000).toLocaleTimeString();

export default function Dashboard({ eventId, groups = [], getToken }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const allowed = groups.some(g => g === 'warden' || g === 'faculty');

  async function api(path, options = {}) {
    const r = await fetch(API + path, { ...options, headers: { Authorization: `${await getToken()}` } });
    if (!r.ok) throw new Error(`Request failed (${r.status})`);
    return r.json();
  }

  useEffect(() => {
    if (!allowed) return;
    let live = true, timer;
    async function poll() {
      try {
        const q = `?eventId=${encodeURIComponent(eventId)}`;
        const [head, f] = API ? await Promise.all([api('/headcount' + q), api('/flags' + q)]) : [MOCK.head, MOCK.flags];
        if (live) { setData({ ...head, flags: f.flags }); setError(''); }
      } catch (e) { if (live) setError(`${e.message}. Retrying.`); }
      if (live) timer = setTimeout(poll, 4000);
    }
    setData(null);
    poll();
    return () => { live = false; clearTimeout(timer); };
  }, [eventId, allowed]);

  async function sendExport() {
    setNote('Sending…');
    try {
      if (API) await api(`/export?eventId=${encodeURIComponent(eventId)}`, { method: 'POST' });
      setNote(API ? 'Export sent' : 'Mock mode: nothing sent');
    } catch (e) { setNote(e.message); }
  }

  if (!allowed) return <p className="dash">Only wardens and faculty can see this page.</p>;
  if (!data) return <p className="dash">{error || 'Loading…'}</p>;

  return (
    <main className="dash">
      <header>
        <p><strong>{data.count}</strong> checked in</p>
        <button onClick={sendExport}>Email attendance</button>
        <span role="status">{note || error}</span>
      </header>
      <section className="flags">
        <h2>Flags</h2>
        {!data.flags.length && <p>No flags so far.</p>}
        <ul>{data.flags.map((f, i) => (
          <li key={i}><b>{f.type}</b><br />{f.message} ({clock(f.time)})</li>))}</ul>
      </section>
      <section>
        <h2>Recent scans</h2>
        {!data.recent.length && <p>Scans appear here as people arrive.</p>}
        <ul>{data.recent.map(s => (
          <li key={s.scanId}>{s.name}, {s.scannerId}, {clock(s.scanTime)}</li>))}</ul>
      </section>
    </main>
  );
}
