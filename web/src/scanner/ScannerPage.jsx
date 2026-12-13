import { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { api } from '../api';
import ResultScreen from './ResultScreen';
import { queueScan, SyncSlot } from './syncAdapter';

function getScannerId() {
  let id = localStorage.getItem('gp_scanner_id');
  if (!id) {
    id = 'SCN-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    localStorage.setItem('gp_scanner_id', id);
  }
  return id;
}

export default function ScannerPage() {
  const [scannerId] = useState(getScannerId);
  const [outcome, setOutcome] = useState(null); // {result, student}
  const [camError, setCamError] = useState('');
  const locked = useRef(false); // true while a result is on screen or a check-in is in flight

  const handleDecode = useCallback(async (text) => {
    if (locked.current) return;
    locked.current = true;
    try {
      const res = await api.checkin({ payload: text, scannerId });
      setOutcome({ result: res.result || 'invalid', student: res.student });
    } catch {
      // Network problem: hand the scan to Person D's offline queue if it exists.
      const q = await queueScan(text, scannerId).catch(() => ({ queued: false }));
      setOutcome({ result: q.queued ? 'queued' : 'invalid' });
    }
  }, [scannerId]);

  const decodeRef = useRef(handleDecode);
  decodeRef.current = handleDecode;

  useEffect(() => {
    const scanner = new Html5Qrcode('qr-reader');
    let cancelled = false;
    const started = scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: (w, h) => ({ width: Math.min(w, h) * 0.7, height: Math.min(w, h) * 0.7 }) },
        (text) => decodeRef.current(text),
        () => {}, // per-frame "no QR found" noise
      )
      .catch((e) => !cancelled && setCamError(String(e?.message || e)));
    return () => {
      cancelled = true;
      started.then(() => scanner.stop()).then(() => scanner.clear()).catch(() => {});
    };
  }, []);

  function next() {
    setOutcome(null);
    locked.current = false;
  }

  return (
    <section className="scanner">
      <div className="scanner-bar">
        <strong>Scanner {scannerId}</strong>
        <SyncSlot />
      </div>
      <div id="qr-reader" className="reader" />
      {camError && (
        <p className="error" role="alert">
          Camera unavailable: {camError}. Allow camera access and open the app over HTTPS.
        </p>
      )}
      {outcome && <ResultScreen {...outcome} scannerId={scannerId} onNext={next} />}
    </section>
  );
}
