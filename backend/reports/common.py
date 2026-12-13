import json, os, re
from datetime import datetime
import boto3

ddb = boto3.resource("dynamodb")

def table(env):
    return ddb.Table(os.environ[env])

def scan_all(env):
    args, items = {}, []
    while True:
        page = table(env).scan(**args)
        items += page["Items"]
        if "LastEvaluatedKey" not in page:
            return items
        args["ExclusiveStartKey"] = page["LastEvaluatedKey"]

def seconds(iso):
    return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp())

def person(pass_id):
    """ScanLogs only has passId, so look up the pass and then the student."""
    p = table("PASSES_TABLE").get_item(Key={"passId": pass_id}).get("Item", {})
    sid = p.get("studentId", "")
    st = table("STUDENTS_TABLE").get_item(Key={"studentId": sid}).get("Item", {}) if sid else {}
    return {"studentId": sid, "name": st.get("name") or sid or pass_id,
            "deviceId": p.get("devicePublicKey")}

def reply(status, body):
    return {"statusCode": status,
            "headers": {"Content-Type": "application/json",
                        "Access-Control-Allow-Origin": os.environ.get("ALLOWED_ORIGIN", "*")},
            "body": json.dumps(body)}

def allowed(event):
    auth = event.get("requestContext", {}).get("authorizer", {})
    claims = auth.get("jwt", {}).get("claims") or auth.get("claims", {})
    groups = re.split(r"[\[\], ]+", str(claims.get("cognito:groups", "")))
    return bool({"warden", "faculty"} & set(groups))
