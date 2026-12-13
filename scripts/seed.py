"""Reset one demo event and load scripted scenarios straight into DynamoDB.
These are records only: they are not signed passes. Run: python scripts/seed.py"""
import os, time, uuid
import boto3
from boto3.dynamodb.conditions import Key

EVENT = "demo-event"
ddb = boto3.resource("dynamodb")
T = lambda env: ddb.Table(os.environ[env])

def clear(env):
    t = T(env)
    args = {"KeyConditionExpression": Key("eventId").eq(EVENT)}
    while True:
        page = t.query(**args)
        with t.batch_writer() as batch:
            for i in page["Items"]:
                batch.delete_item(Key={"eventId": EVENT, "scanId": i["scanId"]})
        if "LastEvaluatedKey" not in page:
            return
        args["ExclusiveStartKey"] = page["LastEvaluatedKey"]

def scan(env, n, scanner, device, at):
    T(env).put_item(Item={"eventId": EVENT, "scanId": str(uuid.uuid4()), "passId": f"pass-{n:02}",
        "studentId": f"S{n:03}", "name": f"Student {n}", "scannerId": scanner,
        "deviceId": device, "scanTime": at, "result": "OK" if env == "SCANLOGS_TABLE" else "DUPLICATE"})

clear("SCANLOGS_TABLE")
clear("DUPLICATES_TABLE")
T("HEADCOUNT_TABLE").delete_item(Key={"eventId": EVENT})
T("EVENTS_TABLE").put_item(Item={"eventId": EVENT, "title": "Demo event"})
for n in range(1, 21):
    T("PASSES_TABLE").put_item(Item={"passId": f"pass-{n:02}", "eventId": EVENT, "studentId": f"S{n:03}"})

now = int(time.time())
scan("SCANLOGS_TABLE", 1, "gate-1", "phone-1", now - 300)    # normal scan
scan("DUPLICATES_TABLE", 1, "gate-1", "phone-1", now - 280)  # screenshot replay
scan("SCANLOGS_TABLE", 2, "gate-2", "phone-2", now - 200)    # offline scan, synced later
for i, n in enumerate((3, 4, 5)):                            # proxy: one phone, three passes
    scan("SCANLOGS_TABLE", n, "gate-1", "phone-9", now - 100 + i * 10)
print("Seeded", EVENT, "with 20 passes")
