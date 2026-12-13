import { QRCodeSVG } from 'qrcode.react';
import { usePassQr } from './usePassQr';

export default function PassScreen({ refreshMs = 20000 }) {
  const { qr, secondsLeft, error } = usePassQr(refreshMs);
  const total = Math.ceil(refreshMs / 1000);

  return (
    <section className="pass">
      <h2>Your pass</h2>
      {qr ? (
        <div className="qr-box">
          <QRCodeSVG value={qr} size={256} level="M" marginSize={2} />
        </div>
      ) : (
        <div className="qr-box qr-empty">{error ? '' : 'Loading…'}</div>
      )}
      <div className="countdown" aria-live="off">
        <div className="bar"><div className="bar-fill" style={{ width: `${(secondsLeft / total) * 100}%` }} /></div>
        <p data-testid="countdown">New code in {secondsLeft}s</p>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="note">Keep this screen open and show it to the guard. The code changes on its own.</p>
    </section>
  );
}
