"""GET /requests: students see their own, wardens see pending (or ?status=) requests."""
from boto3.dynamodb.conditions import Key

from auth.http import HttpError, api
from auth.roles import STUDENT, WARDEN, groups, user_id
from passes.db import table

STATUSES = {"PENDING", "APPROVED", "REJECTED"}


@api
def handler(event, context):
    roles = groups(event)
    me = user_id(event)
    requests_table = table("REQUESTS_TABLE")

    if WARDEN in roles:
        status = ((event.get("queryStringParameters") or {}).get("status") or "PENDING").upper()
        if status not in STATUSES:
            raise HttpError(400, "status must be PENDING, APPROVED or REJECTED")
        result = requests_table.query(
            IndexName="StatusIndex",
            KeyConditionExpression=Key("status").eq(status),
            ScanIndexForward=False,
            Limit=100,
        )
    elif STUDENT in roles:
        result = requests_table.query(
            IndexName="StudentIndex",
            KeyConditionExpression=Key("studentId").eq(me),
            ScanIndexForward=False,
            Limit=50,
        )
    else:
        raise HttpError(403, "Requires role: student or warden", "FORBIDDEN")
    return {"items": result["Items"]}
