"""End-to-end handler flow on mocked AWS (moto): device -> request -> approve -> pass -> verify."""
import json
import time

import boto3
import pytest
from moto import mock_aws

from helpers import event, new_key, sign_raw
from passes import credential as cred
from passes import db
from passes.verify_pass import verify_pass

STUDENT_EMAIL = "student@example.com"


def _table(ddb, name, hash_key, hash_type="S", gsis=()):
    attrs = {hash_key: hash_type}
    indexes = []
    for idx, (pk, pk_type, sk, sk_type) in gsis:
        attrs[pk], attrs[sk] = pk_type, sk_type
        indexes.append({
            "IndexName": idx,
            "KeySchema": [{"AttributeName": pk, "KeyType": "HASH"}, {"AttributeName": sk, "KeyType": "RANGE"}],
            "Projection": {"ProjectionType": "ALL"},
        })
    kwargs = dict(
        TableName=name, BillingMode="PAY_PER_REQUEST",
        AttributeDefinitions=[{"AttributeName": k, "AttributeType": t} for k, t in attrs.items()],
        KeySchema=[{"AttributeName": hash_key, "KeyType": "HASH"}],
    )
    if indexes:
        kwargs["GlobalSecondaryIndexes"] = indexes
    ddb.create_table(**kwargs)


@pytest.fixture
def aws(monkeypatch):
    with mock_aws():
        env = {
            "AWS_DEFAULT_REGION": "ap-south-1", "AWS_ACCESS_KEY_ID": "x", "AWS_SECRET_ACCESS_KEY": "x",
            "REQUESTS_TABLE": "Requests", "PASSES_TABLE": "Passes", "DEVICES_TABLE": "Devices",
            "SENDER_EMAIL": "sender@example.com", "APP_URL": "https://example.test",
        }
        for key, value in env.items():
            monkeypatch.setenv(key, value)
        ddb = boto3.client("dynamodb")
        _table(ddb, "Requests", "requestId", gsis=[
            ("StudentIndex", ("studentId", "S", "createdAt", "N")),
            ("StatusIndex", ("status", "S", "createdAt", "N")),
        ])
        _table(ddb, "Passes", "passId", gsis=[("StudentIndex", ("studentId", "S", "issuedAt", "N"))])
        _table(ddb, "Devices", "studentId")
        key_id = boto3.client("kms").create_key(KeySpec="ECC_NIST_P256", KeyUsage="SIGN_VERIFY")["KeyMetadata"]["KeyId"]
        monkeypatch.setenv("SIGNING_KEY_ID", key_id)
        ses = boto3.client("ses")
        for address in ("sender@example.com", STUDENT_EMAIL):
            ses.verify_email_identity(EmailAddress=address)
        db.table.cache_clear()
        from passes import public_key
        public_key._cache.clear()
        yield
        db.table.cache_clear()
        public_key._cache.clear()


def call(module, ev):
    result = module.handler(ev, None)
    return result["statusCode"], json.loads(result["body"])


def test_full_flow(aws):
    from passes import create_request, decision, list_requests, my_pass, public_key, register_device

    device_key = new_key()
    now = int(time.time())
    student = lambda body=None, **kw: event("stu-1", "student", body, email=STUDENT_EMAIL, **kw)  # noqa: E731
    warden = lambda body=None, **kw: event("war-1", "warden", body, **kw)  # noqa: E731

    # a warden cannot register a device; a student can
    status, _ = call(register_device, warden({"publicKey": "x"}))
    assert status == 403
    status, _ = call(register_device, student({"publicKey": "garbage"}))
    assert status == 400
    pub = cred.b64e(cred.public_key_raw(device_key.public_key()))
    status, _ = call(register_device, student({"publicKey": pub}))
    assert status == 201

    # student requests a pass
    status, req = call(create_request, student({"reason": "Doctor visit", "validFrom": now, "validTo": now + 7200}))
    assert status == 201 and req["status"] == "PENDING"
    status, _ = call(create_request, student({"reason": "x", "validFrom": now, "validTo": now + 7200}))
    assert status == 400

    # role-based listing
    _, mine = call(list_requests, student())
    assert [r["requestId"] for r in mine["items"]] == [req["requestId"]]
    _, pending = call(list_requests, warden())
    assert [r["requestId"] for r in pending["items"]] == [req["requestId"]]
    assert call(list_requests, event("g", "guard"))[0] == 403

    # only a warden can approve
    path = {"id": req["requestId"]}
    assert call(decision, student({"decision": "approve"}, path=path))[0] == 403
    status, approved = call(decision, warden({"decision": "approve"}, path=path))
    assert status == 200 and approved["status"] == "APPROVED"
    assert approved["emailSent"] is True
    assert call(decision, warden({"decision": "approve"}, path=path))[0] == 409  # already decided

    # student fetches the credential and shows a live QR; a scanner verifies it offline
    _, mine = call(my_pass, student())
    pass_ = mine["passes"][0]
    assert pass_["passId"] == approved["passId"]
    ts = int(time.time())
    qr = cred.build_qr_payload(
        cred.b64d(pass_["credential"]), cred.b64d(pass_["signature"]), ts,
        sign_raw(device_key, cred.device_message(pass_["passId"], ts)),
    )
    _, key_info = call(public_key, {})
    assert verify_pass(qr, key_info["publicKey"])["studentId"] == "stu-1"


def test_approve_needs_registered_device_and_reject_works(aws):
    from passes import create_request, decision

    now = int(time.time())
    _, req = call(create_request, event("stu-2", "student", {"reason": "Home visit", "validFrom": now, "validTo": now + 3600}))
    path = {"id": req["requestId"]}
    status, body = call(decision, event("war-1", "warden", {"decision": "approve"}, path=path))
    assert status == 409 and body["error"] == "NO_DEVICE"
    status, body = call(decision, event("war-1", "warden", {"decision": "reject", "note": "no"}, path=path))
    assert status == 200 and body["status"] == "REJECTED"
