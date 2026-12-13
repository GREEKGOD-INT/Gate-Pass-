const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('gatepass-offline', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('queue', { keyPath: 'scanId' });
    r.result.createObjectStore('used', { keyPath: 'passId' });
    r.result.createObjectStore('kv');
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});

// Runs fn in one transaction and resolves with its request result after commit.
export async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(stores, mode);
    const req = fn(t);
    t.oncomplete = () => { db.close(); res(req?.result); };
    t.onabort = () => { db.close(); rej(req?.error || t.error); };
  });
}
