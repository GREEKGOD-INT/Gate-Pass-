// Hand-off point for Person D (web/src/offline/). Nothing here breaks if their files are missing.
//   offline/index.js     -> export async function queueScan(payload, scannerId)
//   offline/SyncBadge.jsx -> export default function SyncBadge()   (online/offline + pending count)
import { lazy, Suspense, useEffect, useState } from 'react';

const offlineIndex = Object.values(import.meta.glob('../offline/index.js'))[0];
const badgeLoader = Object.values(import.meta.glob('../offline/SyncBadge.jsx'))[0];

export async function queueScan(payload, scannerId) {
  if (offlineIndex) {
    const mod = await offlineIndex();
    if (mod.queueScan) return mod.queueScan(payload, scannerId);
  }
  return { queued: false };
}

function FallbackBadge() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return <span className={`sync ${online ? 'on' : 'off'}`}>{online ? 'Online' : 'Offline'}</span>;
}

const SyncBadge = badgeLoader ? lazy(badgeLoader) : FallbackBadge;

// Slot for Person D's sync badge.
export function SyncSlot() {
  return (
    <Suspense fallback={null}>
      <SyncBadge />
    </Suspense>
  );
}
