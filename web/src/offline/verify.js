// Browser version of backend/passes/verify_pass.py, following docs/pass-format.md
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const load = raw => crypto.subtle.importKey('raw', bytes(raw), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
const check = async (key, sig, data) =>
  crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await load(key), bytes(sig), data);

export async function verifyOffline(qr, issuerKey, now) {
  const q = JSON.parse(qr);
  const data = bytes(q.c);
  if (q.v !== 1) return { code: 'BAD_FORMAT' };
  if (!(await check(issuerKey, q.s, data))) return { code: 'BAD_SIGNATURE' };
  const c = JSON.parse(new TextDecoder().decode(data));
  if (now < c.validFrom) return { code: 'NOT_YET_VALID' };
  if (now > c.validTo) return { code: 'EXPIRED' };
  const message = new TextEncoder().encode(`${c.passId}.${q.t}`);
  if (!(await check(c.devicePublicKey, q.d, message))) return { code: 'DEVICE_SIGNATURE_INVALID' };
  if (now - q.t > 20 || now - q.t < -5) return { code: 'QR_STALE' };
  return { passId: c.passId };
}
