"""GET /passes/mine (student): the credential the phone turns into a live QR."""
import time

from boto3.dynamodb.conditions import Key

from auth.http import api
from auth.roles import STUDENT, require_role
from passes.db import table

FIELDS = ("passId", "type", "validFrom", "validTo", "credential", "signature", "devicePublicKey", "used")


@api
def handler(event, context):
    student_id = require_role(event, STUDENT)
    items = table("PASSES_TABLE").query(
        IndexName="StudentIndex",
        KeyConditionExpression=Key("studentId").eq(student_id),
        ScanIndexForward=False,
        Limit=20,
    )["Items"]
    now = int(time.time())
    active = [
        {k: p.get(k) for k in FIELDS}
        for p in items
        if p.get("status") == "ACTIVE" and int(p["validTo"]) >= now
    ]
    return {"passes": active}
