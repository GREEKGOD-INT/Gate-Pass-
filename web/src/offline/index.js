import { useEffect, useState } from 'react';
import { tx } from './db';
import { verifyPass } from '../lib/verify_pass'; // Person A

const TTL = 20;      // seconds
const BATCH = 25;
let cfg = { apiUrl: '', getToken: async () => '' };
let flushing = false, delay = 2000, timer;
const bus = new EventTarget();
const changed = () => bus.dispatchEvent(new Event('change'));

export async function cachePublicKey(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Could not download the public key');
  const pem = await r.text();
  await tx(['kv'], 'readwrite', t => t.objectStore('kv').put(pem, 'publicKey'));
}

export async function queueScan(credential, scannerId) {
  const key = await tx(['kv'], 'readonly', t => t.objectStore('kv').get('publicKey'));
  if (!key) return { ok: false, reason: 'Connect once to download the public key' };

  const scanTime = Math.floor(Date.now() / 1000);
  let v;
  try { v = await verifyPass(credential, key, scanTime); }
  catch { return { ok: false, reason: 'Unreadable pass' }; }
  if (!v.valid) return { ok: false, reason: v.reason || 'Invalid signature' };

  const { passId, issuedAt } = v.payload;
  if (!issuedAt || scanTime - issuedAt > TTL) return { ok: false, reason: 'Pass expired' };

  try {
    // add() fails if the pass is already used, and then nothing is queued
    await tx(['used', 'queue'], 'readwrite', t => {
      t.objectStore('queue').add({ scanId: crypto.randomUUID(), credential, scannerId, scanTime });
      return t.objectStore('used').add({ passId, scanTime });
    });
  } catch (e) {
    if (e?.name === 'ConstraintError') return { ok: false, reason: 'Already used', passId };
    throw e;
  }
  changed();
  flush();
  return { ok: true, passId };
}

export async function flush() {
  if (flushing || !navigator.onLine || !cfg.apiUrl) return;
  flushing = true;
  clearTimeout(timer);
  try {
    for (;;) {
      const scans = await tx(['queue'], 'readonly', t => t.objectStore('queue').getAll(null, BATCH));
      if (!scans.length) break;
      const r = await fetch(`${cfg.apiUrl}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await cfg.getToken()}` },
        body: JSON.stringify({ scans }),
      });
      if (!r.ok) throw new Error(`Sync failed: ${r.status}`);
      const { results } = await r.json();
      if (!results?.length) throw new Error('No scans acknowledged');
      await tx(['queue'], 'readwrite', t => {
        results.forEach(x => t.objectStore('queue').delete(x.scanId));
      });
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

export function initSync(options) {
  cfg = { ...cfg, ...options };
  window.addEventListener('online', flush);
  flush();
}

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
