import pytest

from helpers import NOW, new_key
from passes.verify_pass import PassError, verify_pass


def code_of(qr, key, now=NOW):
    with pytest.raises(PassError) as err:
        verify_pass(qr, key, now=now)
    return err.value.code


def test_valid_pass(make_qr, kms_public):
    result = verify_pass(make_qr(), kms_public, now=NOW)
    assert result["passId"] == "pass-1" and result["studentId"] == "stu-1"


def test_expired_pass(make_qr, kms_public):
    assert code_of(make_qr(valid_from=NOW - 7200, valid_to=NOW - 60), kms_public) == "EXPIRED"


def test_not_yet_valid(make_qr, kms_public):
    assert code_of(make_qr(valid_from=NOW + 600, valid_to=NOW + 3600), kms_public) == "NOT_YET_VALID"


def test_changing_one_character_of_the_credential_fails(make_qr, kms_public):
    qr = make_qr(tamper=lambda c: c.replace(b"stu-1", b"stu-2"))
    assert code_of(qr, kms_public) == "BAD_SIGNATURE"


def test_pass_signed_by_someone_else_fails(make_qr, kms_public):
    assert code_of(make_qr(issuer=new_key()), kms_public) == "BAD_SIGNATURE"


def test_pass_for_one_device_fails_on_another(make_qr, kms_public):
    # credential is bound to device_key, but a different phone produces the live signature
    assert code_of(make_qr(holder=new_key()), kms_public) == "DEVICE_SIGNATURE_INVALID"


def test_screenshot_after_20_seconds_fails(make_qr, kms_public):
    qr = make_qr(ts=NOW)
    assert verify_pass(qr, kms_public, now=NOW + 20)["passId"] == "pass-1"
    assert code_of(qr, kms_public, now=NOW + 21) == "QR_STALE"


def test_garbage_qr(kms_public):
    assert code_of("hello", kms_public) == "BAD_FORMAT"
    assert code_of('{"v":1,"c":"x"}', kms_public) == "BAD_FORMAT"
