// Big full-screen result. Colour is never the only signal: each state also has a word and a symbol.
export const RESULT_VIEW = {
  ok: { tone: 'green', symbol: '✔', title: 'ALLOWED' },
  already_used: { tone: 'amber', symbol: '!', title: 'ALREADY USED' },
  queued: { tone: 'amber', symbol: '⏳', title: 'SAVED OFFLINE' },
  expired: { tone: 'red', symbol: '✖', title: 'EXPIRED' },
  invalid: { tone: 'red', symbol: '✖', title: 'INVALID' },
};

export default function ResultScreen({ result, student, scannerId, onNext }) {
  const view = RESULT_VIEW[result] || RESULT_VIEW.invalid;
  return (
    <div className={`result ${view.tone}`} role="alertdialog" aria-label={view.title} data-tone={view.tone}>
      <div className="result-symbol" aria-hidden="true">{view.symbol}</div>
      <h2 className="result-title">{view.title}</h2>
      {student && <p className="result-student">{student.name}<br />{student.roll}</p>}
      {result === 'queued' && <p>Will sync when the network is back.</p>}
      <p className="result-scanner">Scanner {scannerId}</p>
      <button className="btn big" onClick={onNext}>Scan next</button>
    </div>
  );
}
