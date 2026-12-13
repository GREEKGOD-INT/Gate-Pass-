import { useEffect, useState } from 'react';
import { getSession, USE_MOCK } from '../auth';
import { tx } from './db';
import { verifyOffline } from './verify';

const BASE = import.meta.env.VITE_API_BASE_URL || '';
const BATCH = 25;
let flushing = false, delay = 2000, timer;
const bus = new EventTarget();
const changed = () => bus.dispatchEvent(new Event('change'));
const getKey = () => tx(['kv'], 'readonly', t => t.objectStore('kv').get('publicKey'));

export async function cachePublicKey() {
  if (USE_MOCK || !navigator.onLine) return;
  const r = await fetch(`${BASE}/public-key`);
  if (!r.ok) throw new Error('Could not download the public key');
  const { publicKey } = await r.json();
  await tx(['kv'], 'readwrite', t => t.objectStore('kv').put(publicKey, 'publicKey'));
}

export async function queueScan(qr, scannerId) {
  const key = await getKey();
  if (!key) return { queued: false, reason: 'NO_PUBLIC_KEY' };
  const scannedAt = Math.floor(Date.now() / 1000);
  let v;
  try { v = await verifyOffline(qr, key, scannedAt); }
  catch { return { queued: false, reason: 'BAD_FORMAT' }; }
  if (!v.passId) return { queued: false, reason: v.code };
  try {
    // add() fails if the pass is already used, and then nothing is queued
    await tx(['used', 'queue'], 'readwrite', t => {
      t.objectStore('queue').add({ scanId: crypto.randomUUID(), qr, passId: v.passId, scannerId, scannedAt: new Date(scannedAt * 1000).toISOString() });
      return t.objectStore('used').add({ passId: v.passId, scannedAt });
    });
  } catch (e) {
    if (e?.name === 'ConstraintError') return { queued: false, reason: 'ALREADY_USED' };
    throw e;
  }
  changed();
  flush();
  return { queued: true };
}

export async function flush() {
  if (flushing || USE_MOCK || !navigator.onLine) return;
  flushing = true;
  clearTimeout(timer);
  try {
    for (;;) {
      const rows = await tx(['queue'], 'readonly', t => t.objectStore('queue').getAll(null, BATCH));
      if (!rows.length) break;
      const session = await getSession();
      if (!session) throw new Error('Not signed in');
      const r = await fetch(`${BASE}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: session.token },
        body: JSON.stringify({ scans: rows }),
      });
      if (!r.ok) throw new Error(`Sync failed: ${r.status}`);
      // Assumes a 2xx means Person B processed the whole batch
      await tx(['queue'], 'readwrite', t => rows.forEach(x => t.objectStore('queue').delete(x.scanId)));
      changed();
    }
    delay = 2000;
  } catch (e) {
    console.warn(e);
    timer = setTimeout(flush, delay);
    delay = Math.min(delay * 2, 60000);
  } finally {
    flushing = false;
  }
}

function start() {
  cachePublicKey().catch(console.warn);
  flush();
}
window.addEventListener('online', start);
start();

export function useSyncStatus() {
  const [s, set] = useState({ online: navigator.onLine, pending: 0 });
  useEffect(() => {
    const update = async () => set({
      online: navigator.onLine,
      pending: await tx(['queue'], 'readonly', t => t.objectStore('queue').count()),
    });
    update();
    const events = ['online', 'offline'];
    events.forEach(e => window.addEventListener(e, update));
    bus.addEventListener('change', update);
    return () => {
      events.forEach(e => window.removeEventListener(e, update));
      bus.removeEventListener('change', update);
    };
  }, []);
  return s;
}
