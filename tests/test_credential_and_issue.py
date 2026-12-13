import json

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from helpers import NOW, new_key, sign_raw
from passes import credential as cred
from passes.issue_pass import get_public_key_raw, issue_pass
from passes.verify_pass import verify_pass


def test_signature_der_raw_roundtrip():
    key = new_key()
    sig = sign_raw(key, b"hello")
    assert len(sig) == 64 and len(cred.raw_to_der(sig)) > 64


def test_load_public_key_accepts_raw_and_spki_and_rejects_other_curves():
    key = new_key().public_key()
    raw = cred.public_key_raw(key)
    spki = key.public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    assert cred.public_key_raw(cred.load_public_key(raw)) == raw
    assert cred.public_key_raw(cred.load_public_key(spki)) == raw
    assert cred.public_key_raw(cred.load_public_key(cred.b64e(raw))) == raw
    p384 = ec.generate_private_key(ec.SECP384R1()).public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    with pytest.raises(ValueError):
        cred.load_public_key(p384)
    with pytest.raises(Exception):
        cred.load_public_key("not-a-key")


def test_issued_pass_is_kms_signed_and_verifies(fake_kms, device_key):
    device_pub = cred.b64e(cred.public_key_raw(device_key.public_key()))
    request = {"requestId": "r1", "studentId": "stu-1", "type": "outpass",
               "validFrom": NOW - 60, "validTo": NOW + 3600}
    item = issue_pass(request, device_pub, kms_client=fake_kms, key_id="k")

    assert item["status"] == "ACTIVE" and item["used"] is False
    assert json.loads(cred.b64d(item["credential"]))["studentId"] == "stu-1"

    # the phone adds the 20-second signature, a scanner verifies with only the KMS public key
    sig = sign_raw(device_key, cred.device_message(item["passId"], NOW))
    qr = cred.build_qr_payload(cred.b64d(item["credential"]), cred.b64d(item["signature"]), NOW, sig)
    public = get_public_key_raw(fake_kms, "k")
    assert verify_pass(qr, public, now=NOW)["passId"] == item["passId"]
