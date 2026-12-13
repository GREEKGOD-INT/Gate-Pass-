"""Shared pass verification. Pure Python, no AWS calls, so it works offline.

Used by Person B (/checkin, /sync) and Person D. Checks, in order:
  1. QR is well formed
  2. credential was signed by our KMS key (tampering fails here)
  3. validity window (validFrom <= now <= validTo)
  4. the 20-second device signature matches the device key inside the credential
     (a pass shown from another phone fails here)
  5. the device signature is fresh (a screenshot fails after 20 seconds)
Single-use is NOT checked here; Person B enforces it with a DynamoDB conditional write.
"""
import json
import time

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec

from passes import credential as cred

DEVICE_SIG_TTL = 20  # seconds a live QR stays valid
CLOCK_SKEW = 5  # seconds the phone clock may run ahead of the scanner


class PassError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def verify_pass(qr_payload, kms_public_key, *, now=None, device_ttl=DEVICE_SIG_TTL, clock_skew=CLOCK_SKEW):
    """Return the verified pass details or raise PassError(code, message).

    Codes: BAD_FORMAT, BAD_KEY, BAD_SIGNATURE, NOT_YET_VALID, EXPIRED,
           DEVICE_SIGNATURE_INVALID, QR_STALE
    """
    now = int(time.time()) if now is None else int(now)

    # 1. parse the QR
    try:
        payload = json.loads(qr_payload) if isinstance(qr_payload, (str, bytes)) else dict(qr_payload)
        if payload.get("v") != cred.QR_VERSION:
            raise ValueError("unsupported version")
        credential_bytes = cred.b64d(payload["c"])
        kms_signature = cred.b64d(payload["s"])
        timestamp = int(payload["t"])
        device_signature = cred.b64d(payload["d"])
    except (KeyError, ValueError, TypeError, AttributeError) as err:
        raise PassError("BAD_FORMAT", "This QR code is not a valid Gate Pass") from err

    # 2. issuer signature over the exact credential bytes
    try:
        issuer_key = cred.load_public_key(kms_public_key)
    except (ValueError, TypeError) as err:
        raise PassError("BAD_KEY", "Scanner has no valid issuer public key") from err
    try:
        issuer_key.verify(cred.raw_to_der(kms_signature), credential_bytes, ec.ECDSA(hashes.SHA256()))
    except (InvalidSignature, ValueError) as err:
        raise PassError("BAD_SIGNATURE", "Pass was not issued by Gate Pass or has been altered") from err

    # 3. credential contents
    try:
        credential = json.loads(credential_bytes)
        if not isinstance(credential, dict) or any(f not in credential for f in cred.REQUIRED_FIELDS):
            raise ValueError("missing fields")
        valid_from = int(credential["validFrom"])
        valid_to = int(credential["validTo"])
    except (ValueError, TypeError) as err:
        raise PassError("BAD_FORMAT", "Pass credential is malformed") from err

    # 4. validity window
    if now < valid_from:
        raise PassError("NOT_YET_VALID", "Pass is not valid yet")
    if now > valid_to:
        raise PassError("EXPIRED", "Pass has expired")

    # 5. device signature (binds the pass to one phone)
    try:
        device_key = cred.load_public_key(credential["devicePublicKey"])
        device_key.verify(
            cred.raw_to_der(device_signature),
            cred.device_message(credential["passId"], timestamp),
            ec.ECDSA(hashes.SHA256()),
        )
    except (InvalidSignature, ValueError, TypeError) as err:
        raise PassError("DEVICE_SIGNATURE_INVALID", "Pass is not being shown from the registered device") from err

    # 6. freshness (kills screenshots)
    age = now - timestamp
    if age > device_ttl or age < -clock_skew:
        raise PassError("QR_STALE", "QR code is out of date, ask the student to refresh it")

    return {
        "passId": credential["passId"],
        "studentId": credential["studentId"],
        "type": credential["type"],
        "validFrom": valid_from,
        "validTo": valid_to,
        "deviceTimestamp": timestamp,
    }
