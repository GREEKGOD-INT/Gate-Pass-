"""POST /requests/{id}/decision (warden): approve or reject.

Approve = check the student has a registered device, mark APPROVED (only if still PENDING),
KMS-sign the credential, store the pass, email it.
"""
import logging
import os
import time

import boto3
from botocore.exceptions import ClientError

from auth.http import HttpError, api, json_body
from auth.roles import WARDEN, require_role
from passes.db import table
from passes.email_pass import send_pass_email
from passes.issue_pass import issue_pass

log = logging.getLogger()


def _mark_decided(requests_table, request_id, status, warden_id, note, now):
    try:
        requests_table.update_item(
            Key={"requestId": request_id},
            UpdateExpression="SET #s = :new, decidedBy = :by, decidedAt = :at, note = :note",
            ConditionExpression="#s = :pending",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":new": status, ":by": warden_id, ":at": now, ":note": note, ":pending": "PENDING"},
        )
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise HttpError(409, "This request was already decided", "ALREADY_DECIDED")
        raise


def _revert_to_pending(requests_table, request_id):
    requests_table.update_item(
        Key={"requestId": request_id},
        UpdateExpression="SET #s = :pending REMOVE decidedBy, decidedAt, note",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={":pending": "PENDING"},
    )


def _email_student(item, pass_item):
    to_addr, sender = item.get("studentEmail"), os.environ.get("SENDER_EMAIL")
    if not to_addr or not sender:
        return False
    try:
        send_pass_email(
            boto3.client("ses"), sender, to_addr, item.get("studentName") or to_addr, pass_item,
            os.environ.get("APP_URL", ""),
        )
        return True
    except Exception:  # noqa: BLE001  (SES sandbox / unverified address must not undo an approval)
        log.exception("SES send failed")
        return False


@api
def handler(event, context):
    warden_id = require_role(event, WARDEN)
    request_id = (event.get("pathParameters") or {}).get("id")
    body = json_body(event)
    decision = str(body.get("decision", "")).lower()
    if decision not in ("approve", "reject"):
        raise HttpError(400, "decision must be 'approve' or 'reject'")
    note = str(body.get("note", ""))[:300]

    requests_table = table("REQUESTS_TABLE")
    item = requests_table.get_item(Key={"requestId": request_id}).get("Item")
    if not item:
        raise HttpError(404, "Request not found")
    if item["status"] != "PENDING":
        raise HttpError(409, "This request was already decided", "ALREADY_DECIDED")
    now = int(time.time())

    if decision == "reject":
        _mark_decided(requests_table, request_id, "REJECTED", warden_id, note, now)
        return {"requestId": request_id, "status": "REJECTED"}

    device = table("DEVICES_TABLE").get_item(Key={"studentId": item["studentId"]}).get("Item")
    if not device:
        raise HttpError(409, "The student has not registered a device yet", "NO_DEVICE")
    if int(item["validTo"]) <= now:
        raise HttpError(409, "The requested time window is already over", "WINDOW_OVER")

    _mark_decided(requests_table, request_id, "APPROVED", warden_id, note, now)
    try:
        pass_item = issue_pass(item, device["publicKey"])
        pass_item["approvedBy"] = warden_id
        table("PASSES_TABLE").put_item(Item=pass_item)
        requests_table.update_item(
            Key={"requestId": request_id},
            UpdateExpression="SET passId = :p",
            ExpressionAttributeValues={":p": pass_item["passId"]},
        )
    except Exception:  # noqa: BLE001
        log.exception("Issuing pass failed; reverting request to PENDING")
        _revert_to_pending(requests_table, request_id)
        raise HttpError(502, "Could not issue the pass. The request is still pending, try again.", "ISSUE_FAILED")

    return {
        "requestId": request_id,
        "status": "APPROVED",
        "passId": pass_item["passId"],
        "emailSent": _email_student(item, pass_item),
    }
