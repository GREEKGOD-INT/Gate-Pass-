"""POST /export: CSV to S3, link emailed through SES"""
import csv, io, os, time
from datetime import datetime, timezone
import boto3
from common import query_all, reply, allowed

s3, ses = boto3.client("s3"), boto3.client("ses")

def safe(value):  # stop spreadsheet formula injection
    text = str(value)
    return "'" + text if text.startswith(("=", "+", "-", "@")) else text

def handler(event, _):
    if not allowed(event):
        return reply(403, {"error": "Not allowed"})
    event_id = (event.get("queryStringParameters") or {}).get("eventId")
    if not event_id:
        return reply(400, {"error": "eventId is required"})

    first = {}
    for s in sorted(query_all("SCANLOGS_TABLE", event_id), key=lambda s: s["scanTime"]):
        if s.get("result", "OK") == "OK":
            first.setdefault(s["passId"], s)

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["name", "id", "time (UTC)", "scanner"])
    for s in first.values():
        when = datetime.fromtimestamp(int(s["scanTime"]), timezone.utc).isoformat()
        writer.writerow(map(safe, [s.get("name", ""), s.get("studentId", s["passId"]), when, s["scannerId"]]))

    bucket, key = os.environ["EXPORT_BUCKET"], f"exports/{event_id}/{int(time.time())}.csv"
    s3.put_object(Bucket=bucket, Key=key, Body=out.getvalue().encode("utf-8-sig"), ContentType="text/csv")
    url = s3.generate_presigned_url("get_object", Params={"Bucket": bucket, "Key": key}, ExpiresIn=3600)
    ses.send_email(
        Source=os.environ["SES_FROM"],
        Destination={"ToAddresses": os.environ["FACULTY_EMAILS"].split(",")},
        Message={"Subject": {"Data": f"Attendance for {event_id}"},
                 "Body": {"Text": {"Data": f"{len(first)} attendees. Download within 1 hour:\n{url}"}}})
    return reply(200, {"count": len(first)})
