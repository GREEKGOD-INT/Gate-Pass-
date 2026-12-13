import json, os, re
import boto3
from boto3.dynamodb.conditions import Key

ddb = boto3.resource("dynamodb")

def table(env):
    return ddb.Table(os.environ[env])

def query_all(env, event_id):
    args = {"KeyConditionExpression": Key("eventId").eq(event_id)}
    items = []
    while True:
        page = table(env).query(**args)
        items += page["Items"]
        if "LastEvaluatedKey" not in page:
            return items
        args["ExclusiveStartKey"] = page["LastEvaluatedKey"]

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
