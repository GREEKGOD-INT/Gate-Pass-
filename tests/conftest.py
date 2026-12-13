import pytest

from helpers import NOW, FakeKms, new_key, sign_raw
from passes import credential as cred


@pytest.fixture
def kms_key():
    return new_key()


@pytest.fixture
def device_key():
    return new_key()


@pytest.fixture
def fake_kms(kms_key):
    return FakeKms(kms_key)


@pytest.fixture
def kms_public(kms_key):
    return cred.public_key_raw(kms_key.public_key())


@pytest.fixture
def make_qr(kms_key, device_key):
    """Build a QR the way the real system does. Override pieces to simulate attacks."""

    def _make(*, valid_from=NOW - 3600, valid_to=NOW + 3600, issuer=None, holder=None,
              bound_device=None, ts=NOW, tamper=None, pass_id="pass-1", student_id="stu-1"):
        bound = bound_device or device_key
        credential = cred.build_credential(
            pass_id=pass_id, student_id=student_id,
            device_public_key=cred.b64e(cred.public_key_raw(bound.public_key())),
            valid_from=valid_from, valid_to=valid_to, pass_type="outpass",
        )
        kms_sig = sign_raw(issuer or kms_key, credential)
        if tamper:
            credential = tamper(credential)
        device_sig = sign_raw(holder or device_key, cred.device_message(pass_id, ts))
        return cred.build_qr_payload(credential, kms_sig, ts, device_sig)

    return _make
