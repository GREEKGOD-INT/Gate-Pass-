"""POST /requests (student): create a pass request."""
import time
import uuid

from auth.http import HttpError, api, json_body
from auth.roles import STUDENT, claims, require_role
from passes.db import table

MAX_WINDOW_SECONDS = 7 * 24 * 3600
TYPES = {"outpass", "event"}


@api
def handler(event, context):
    student_id = require_role(event, STUDENT)
    body = json_body(event)

    reason = str(body.get("reason", "")).strip()
    if not 3 <= len(reason) <= 300:
        raise HttpError(400, "reason must be 3 to 300 characters")
    pass_type = body.get("type", "outpass")
    if pass_type not in TYPES:
        raise HttpError(400, "type must be 'outpass' or 'event'")
    try:
        valid_from, valid_to = int(body["validFrom"]), int(body["validTo"])
    except (KeyError, TypeError, ValueError):
        raise HttpError(400, "validFrom and validTo must be Unix timestamps in seconds")

    now = int(time.time())
    if valid_to <= valid_from:
        raise HttpError(400, "validTo must be after validFrom")
    if valid_to <= now:
        raise HttpError(400, "That time window is already over")
    if valid_to - valid_from > MAX_WINDOW_SECONDS:
        raise HttpError(400, "A pass can cover at most 7 days")

    user = claims(event)
    email = user.get("email", "")
    item = {
        "requestId": str(uuid.uuid4()),
        "studentId": student_id,
        "studentEmail": email,
        "studentName": user.get("name") or email or student_id,
        "reason": reason,
        "type": pass_type,
        "validFrom": valid_from,
        "validTo": valid_to,
        "status": "PENDING",
        "createdAt": now,
    }
    table("REQUESTS_TABLE").put_item(Item=item)
    return 201, item
