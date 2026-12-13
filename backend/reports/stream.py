"""DynamoDB Stream on ScanLogs -> live headcount. Safe to retry: adding to a set is idempotent."""
from common import table

def handler(event, _):
    for record in event["Records"]:
        if record["eventName"] not in ("INSERT", "MODIFY"):
            continue
        item = record["dynamodb"]["NewImage"]
        if item.get("result", {}).get("S") != "ok":
            continue
        table("HEADCOUNT_TABLE").update_item(
            Key={"eventId": "all"},
            UpdateExpression="ADD passIds :p",
            ExpressionAttributeValues={":p": {item["passId"]["S"]}})
