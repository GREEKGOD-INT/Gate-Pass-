"""Pass credential format shared by the issuer (Lambda), the phone and the scanners.

Every signature in the system is ECDSA P-256 / SHA-256 encoded as 64 raw bytes (r || s),
which is exactly what WebCrypto produces and verifies. KMS returns DER, so we convert once
at issue time. Public keys travel as base64url of the 65-byte uncompressed point
(WebCrypto: exportKey("raw")); SPKI DER is also accepted when loading.
"""
import base64
import json

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import (
    decode_dss_signature,
    encode_dss_signature,
)

QR_VERSION = 1
REQUIRED_FIELDS = ("passId", "studentId", "devicePublicKey", "validFrom", "validTo", "type")


def b64e(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def b64d(text) -> bytes:
    if not isinstance(text, str):
        raise ValueError("expected a base64url string")
    padded = text + "=" * (-len(text) % 4)
    return base64.b64decode(padded.replace("-", "+").replace("_", "/"), validate=True)


def canonical_json(obj) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def build_credential(*, pass_id, student_id, device_public_key, valid_from, valid_to, pass_type) -> bytes:
    """The exact bytes that KMS signs. Scanners verify the signature over these same bytes."""
    return canonical_json(
        {
            "passId": pass_id,
            "studentId": student_id,
            "devicePublicKey": device_public_key,
            "validFrom": int(valid_from),
            "validTo": int(valid_to),
            "type": pass_type,
        }
    )


def der_to_raw(signature: bytes) -> bytes:
    r, s = decode_dss_signature(signature)
    return r.to_bytes(32, "big") + s.to_bytes(32, "big")


def raw_to_der(signature: bytes) -> bytes:
    if len(signature) != 64:
        raise ValueError("signature must be 64 bytes (r||s)")
    return encode_dss_signature(int.from_bytes(signature[:32], "big"), int.from_bytes(signature[32:], "big"))


def load_public_key(data):
    """Accept bytes or base64url text; raw uncompressed point or SPKI DER; P-256 only."""
    if isinstance(data, str):
        data = b64d(data)
    if len(data) == 65 and data[0] == 4:
        return ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), data)
    key = serialization.load_der_public_key(data)
    if not isinstance(key, ec.EllipticCurvePublicKey) or not isinstance(key.curve, ec.SECP256R1):
        raise ValueError("key must be an ECDSA P-256 public key")
    return key


def public_key_raw(key) -> bytes:
    return key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def device_message(pass_id: str, timestamp: int) -> bytes:
    """What the phone signs every 20 seconds."""
    return f"{pass_id}.{int(timestamp)}".encode("utf-8")


def build_qr_payload(credential: bytes, kms_signature: bytes, timestamp=None, device_signature=None) -> str:
    """QR text: {"v":1,"c":credential,"s":kmsSig,"t":timestamp,"d":deviceSig}.
    Without t/d it is the 'approval receipt' used in the email."""
    payload = {"v": QR_VERSION, "c": b64e(credential), "s": b64e(kms_signature)}
    if device_signature is not None:
        payload["t"] = int(timestamp)
        payload["d"] = b64e(device_signature)
    return json.dumps(payload, separators=(",", ":"))
