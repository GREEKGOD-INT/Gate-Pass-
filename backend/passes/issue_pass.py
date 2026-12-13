"""Create and KMS-sign a pass credential (called when a warden approves a request)."""
import os
import time
import uuid

import boto3

from passes import credential as cred


def _kms():
    return boto3.client("kms")


def get_public_key_raw(kms_client=None, key_id=None) -> bytes:
    """KMS public key as the 65-byte uncompressed point (what scanners store)."""
    kms_client = kms_client or _kms()
    der = kms_client.get_public_key(KeyId=key_id or os.environ["SIGNING_KEY_ID"])["PublicKey"]
    return cred.public_key_raw(cred.load_public_key(der))


def sign_credential(credential_bytes: bytes, kms_client=None, key_id=None) -> bytes:
    """One KMS Sign call per pass. Returns a 64-byte raw (r||s) signature."""
    kms_client = kms_client or _kms()
    result = kms_client.sign(
        KeyId=key_id or os.environ["SIGNING_KEY_ID"],
        Message=credential_bytes,
        MessageType="RAW",
        SigningAlgorithm="ECDSA_SHA_256",
    )
    return cred.der_to_raw(result["Signature"])


def issue_pass(request, device_public_key, *, kms_client=None, key_id=None, pass_id=None) -> dict:
    """Build + sign the credential and return the item to store in the Passes table."""
    pass_id = pass_id or str(uuid.uuid4())
    pass_type = request.get("type", "outpass")
    credential_bytes = cred.build_credential(
        pass_id=pass_id,
        student_id=request["studentId"],
        device_public_key=device_public_key,
        valid_from=request["validFrom"],
        valid_to=request["validTo"],
        pass_type=pass_type,
    )
    signature = sign_credential(credential_bytes, kms_client, key_id)
    return {
        "passId": pass_id,
        "studentId": request["studentId"],
        "requestId": request["requestId"],
        "type": pass_type,
        "validFrom": int(request["validFrom"]),
        "validTo": int(request["validTo"]),
        "devicePublicKey": device_public_key,
        "credential": cred.b64e(credential_bytes),
        "signature": cred.b64e(signature),
        "status": "ACTIVE",
        "used": False,
        "issuedAt": int(time.time()),
    }
