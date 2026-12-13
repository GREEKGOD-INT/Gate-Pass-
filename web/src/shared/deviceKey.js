// Device key pair (WebCrypto ECDSA P-256). The private key is non-extractable and kept in IndexedDB,
// so it never leaves this phone. Only the public key is sent to POST /device.
const DB_NAME = 'gatepass';
const STORE = 'keys';
const ID = 'device';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(ID);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));

// Returns {privateKey, publicKey, registered}. Creates the pair on first use.
export async function getOrCreateDeviceKey() {
  const existing = await idbGet();
  if (existing) return existing;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const record = { privateKey: pair.privateKey, publicKey: pair.publicKey, registered: false };
  await idbPut(record);
  return record;
}

export async function markRegistered(record) {
  await idbPut({ ...record, registered: true });
}

// Public key as base64 SPKI, which is easy for the backend to import.
export async function exportPublicKey(publicKey) {
  return toB64(await crypto.subtle.exportKey('spki', publicKey));
}

// Signature as base64 (raw r||s, 64 bytes). Backend must verify with ECDSA P-256 / SHA-256 (IEEE P1363 format).
export async function signText(privateKey, text) {
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(text));
  return toB64(sig);
}
