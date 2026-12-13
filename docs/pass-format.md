# Pass and QR format

All signatures are **ECDSA P-256 + SHA-256, 64 raw bytes (r||s)**. That is exactly what WebCrypto
produces and verifies, so the phone and the offline scanner need no extra libraries.
KMS returns DER; the backend converts it once when the pass is issued.

## Credential (signed once by KMS at approval)
Canonical JSON (sorted keys, no spaces), signed as-is:
`{"devicePublicKey","passId","studentId","type","validFrom","validTo"}`

## QR text (shown by the phone, refreshed every 20 s)
```json
{"v":1,"c":"<credential b64url>","s":"<KMS signature b64url>","t":1800000000,"d":"<device signature b64url>"}
```
`d` = phone's signature over the UTF-8 text `"<passId>.<t>"`.

A scanner accepts a pass only if: KMS signature valid, now inside `[validFrom, validTo]`,
device signature valid for the key inside the credential, and `0 <= now - t <= 20` (5 s clock skew allowed).
Single use is enforced server-side/after sync by Person B.

## Phone (Person C): key pair, register, live QR
```js
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// first login: private key is non-extractable, store the CryptoKey objects in IndexedDB
const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
const publicKey = b64u(await crypto.subtle.exportKey('raw', keys.publicKey));
// POST /device  { publicKey }

// every 20 seconds
async function liveQr(pass, keys) {            // pass = one item from GET /passes/mine
  const t = Math.floor(Date.now() / 1000);
  const msg = new TextEncoder().encode(`${pass.passId}.${t}`);
  const d = b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, msg));
  return JSON.stringify({ v: 1, c: pass.credential, s: pass.signature, t, d });
}
```

## Scanner (Person B / D): verify offline in the browser
```js
const b64uToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const ecdsa = { name: 'ECDSA', hash: 'SHA-256' };
const imp = (raw) => crypto.subtle.importKey('raw', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);

async function verifyOffline(qrText, kmsPublicKeyB64u) {   // key from GET /public-key, cached on the device
  const q = JSON.parse(qrText);
  const credBytes = b64uToBytes(q.c);
  if (!(await crypto.subtle.verify(ecdsa, await imp(b64uToBytes(kmsPublicKeyB64u)), b64uToBytes(q.s), credBytes)))
    return { ok: false, code: 'BAD_SIGNATURE' };
  const c = JSON.parse(new TextDecoder().decode(credBytes));
  const now = Math.floor(Date.now() / 1000);
  if (now < c.validFrom) return { ok: false, code: 'NOT_YET_VALID' };
  if (now > c.validTo) return { ok: false, code: 'EXPIRED' };
  const msg = new TextEncoder().encode(`${c.passId}.${q.t}`);
  if (!(await crypto.subtle.verify(ecdsa, await imp(b64uToBytes(c.devicePublicKey)), b64uToBytes(q.d), msg)))
    return { ok: false, code: 'DEVICE_SIGNATURE_INVALID' };
  if (now - q.t > 20 || now - q.t < -5) return { ok: false, code: 'QR_STALE' };
  return { ok: true, passId: c.passId, studentId: c.studentId };
}
```
Note: WebCrypto needs HTTPS (Amplify provides it) or localhost.
