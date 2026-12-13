import pytest

from auth.http import HttpError
from auth.roles import FACULTY, GUARD, STUDENT, WARDEN, groups, require_role
from helpers import event


def test_group_claim_shapes():
    assert groups(event("u", "student")) == ["student"]
    e = event("u", "student")
    e["requestContext"]["authorizer"]["jwt"]["claims"]["cognito:groups"] = "[student warden]"
    assert groups(e) == ["student", "warden"]
    e["requestContext"]["authorizer"]["jwt"]["claims"]["cognito:groups"] = ["guard"]
    assert groups(e) == ["guard"]


def test_right_role_passes():
    assert require_role(event("w1", "warden"), WARDEN) == "w1"
    assert require_role(event("g1", "guard"), GUARD, FACULTY) == "g1"


@pytest.mark.parametrize("role", ["student", "guard", "faculty"])
def test_only_warden_can_approve(role):
    with pytest.raises(HttpError) as err:
        require_role(event("u", role), WARDEN)
    assert err.value.status == 403


def test_student_endpoint_rejects_warden():
    with pytest.raises(HttpError) as err:
        require_role(event("w1", "warden"), STUDENT)
    assert err.value.status == 403


def test_no_token_is_401():
    with pytest.raises(HttpError) as err:
        require_role({}, STUDENT)
    assert err.value.status == 401
