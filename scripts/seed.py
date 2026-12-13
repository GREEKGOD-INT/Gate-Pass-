"""WIPES the scan tables, then loads demo scenarios. Use only on a demo stack.
Records only, not signed passes. Run: python scripts/seed.py --wipe"""
import os, sys, time, uuid
from datetime import datetime, timezone
import boto3

if "--wipe" not in sys.argv:
    sys.exit("This deletes all scan records. Add --wipe to confirm.")
ddb = boto3.resource("dynamodb")
T = lambda env: ddb.Table(os.environ[env])

for env, key in (("SCANLOGS_TABLE", "scanId"), ("DUPLICATES_TABLE", "attemptId")):
    t, args = T(env), {}
    while True:
        page = t.scan(**args)
        with t.batch_writer() as batch:
            for i in page["Items"]:
                batch.delete_item(Key={key: i[key]})
        if "LastEvaluatedKey" not in page:
            break
        args["ExclusiveStartKey"] = page["LastEvaluatedKey"]
T("HEADCOUNT_TABLE").delete_item(Key={"eventId": "all"})

now = int(time.time())
iso = lambda t: datetime.fromtimestamp(t, timezone.utc).isoformat()
for n in range(1, 21):
    sid = f"S{n:03}"
    T("STUDENTS_TABLE").put_item(Item={"studentId": sid, "name": f"Student {n}"})
    T("PASSES_TABLE").put_item(Item={"passId": f"pass-{n:02}", "studentId": sid,
        "devicePublicKey": "shared-phone" if n in (3, 4, 5) else f"phone-{n}",
        "validFrom": iso(now - 3600), "validTo": iso(now + 86400)})

def scan(n, scanner, at, source="online"):
    T("SCANLOGS_TABLE").put_item(Item={"scanId": str(uuid.uuid4()), "passId": f"pass-{n:02}",
        "scannerId": scanner, "scannedAt": iso(at), "source": source, "result": "ok"})

scan(1, "gate-1", now - 300)                                  # normal scan
T("DUPLICATES_TABLE").put_item(Item={"attemptId": str(uuid.uuid4()), "passId": "pass-01",
    "scannerId": "gate-1", "attemptedAt": iso(now - 280), "source": "online"})  # replay
scan(2, "gate-2", now - 200, "offline_sync")                  # offline scan, synced later
for i, n in enumerate((3, 4, 5)):                             # proxy: one phone, three passes
    scan(n, "gate-1", now - 100 + i * 10)
print("Seeded 20 passes")
