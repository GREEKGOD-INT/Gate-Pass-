"""POST /device (student): register the phone's public key (the private key never leaves the phone)."""
import time

from auth.http import HttpError, api, json_body
from auth.roles import STUDENT, require_role
from passes import credential as cred
from passes.db import table


@api
def handler(event, context):
    student_id = require_role(event, STUDENT)
    body = json_body(event)
    try:
        raw_key = cred.public_key_raw(cred.load_public_key(body.get("publicKey")))
    except Exception:  # noqa: BLE001
        raise HttpError(400, "publicKey must be a base64url ECDSA P-256 public key")

    item = {
        "studentId": student_id,
        "publicKey": cred.b64e(raw_key),
        "label": str(body.get("label", ""))[:60],
        "registeredAt": int(time.time()),
    }
    # One device per student. Re-registering replaces the key; passes issued earlier stay
    # bound to the old key, so they stop working on the new phone (by design).
    table("DEVICES_TABLE").put_item(Item=item)
    return 201, item
