'use strict';
/** Node version of Person A's backend/passes/verify_pass.py (see docs/pass-format.md). */
const { subtle } = require('node:crypto').webcrypto;
const bytes = s => Buffer.from(s, 'base64url');
const load = raw => subtle.importKey('raw', bytes(raw), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
const check = async (key, sig, data) => subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await load(key), bytes(sig), data);
const bad = reason => ({ valid: false, reason });

async function verifyPass(qr, now = Math.floor(Date.now() / 1000)) {
  if (process.env.PERSON_A_ADAPTER === 'mock') {
    return String(qr).startsWith('mock:') ? { valid: true, passId: qr.slice(5) } : bad('invalid');
  }
  const issuerKey = process.env.ISSUER_PUBLIC_KEY;
  if (!issuerKey) throw Object.assign(new Error('ISSUER_PUBLIC_KEY is not set'), { statusCode: 503 });
  try {
    const q = JSON.parse(qr);
    const data = bytes(q.c);
    if (q.v !== 1 || !(await check(issuerKey, q.s, data))) return bad('BAD_SIGNATURE');
    const c = JSON.parse(data.toString('utf8'));
    if (now < c.validFrom || now > c.validTo) return bad('EXPIRED');
    if (!(await check(c.devicePublicKey, q.d, Buffer.from(`${c.passId}.${q.t}`)))) return bad('DEVICE_SIGNATURE_INVALID');
    if (now - q.t > 20 || now - q.t < -5) return bad('QR_STALE');
    return { valid: true, passId: c.passId };
  } catch {
    return bad('BAD_FORMAT');
  }
}
module.exports = { verifyPass };
