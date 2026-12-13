import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { signPayload } from './device';

// Builds the QR text: KMS-signed credential + timestamp + device signature over both.
// Refreshes every `refreshMs`, and immediately when the phone wakes from sleep.
export function usePassQr(refreshMs = 20000) {
  const [qr, setQr] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(refreshMs / 1000));
  const [error, setError] = useState('');
  const nextAt = useRef(0);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const pass = await api.getPass();
      const ts = Date.now();
      if (pass.passId) {
        // Real pass, see docs/pass-format.md
        const t = Math.floor(ts / 1000);
        const d = await signPayload(`${pass.passId}.${t}`);
        setQr(JSON.stringify({ v: 1, c: pass.credential, s: pass.signature, t, d }));
      } else {
        const signature = await signPayload(`${pass.credential}.${ts}`);
        setQr(JSON.stringify({ c: pass.credential, t: ts, s: signature }));
      }
      setError('');
      nextAt.current = ts + refreshMs;
    } catch (e) {
      setError(e.message || 'Could not load your pass');
      nextAt.current = Date.now() + 5000; // retry in 5 s
    } finally {
      busy.current = false;
    }
  }, [refreshMs]);

  useEffect(() => {
    refresh();
    const tick = setInterval(() => {
      const left = Math.ceil((nextAt.current - Date.now()) / 1000);
      if (nextAt.current && left > 0) setSecondsLeft(left);
      else refresh();
    }, 1000);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  return { qr, secondsLeft, error, refresh };
}
