"""POST /export: CSV to S3, link emailed through SES"""
import csv, io, os, time
import boto3
from common import scan_all, seconds, person, reply, allowed

s3, ses = boto3.client("s3"), boto3.client("ses")

def safe(value):  # stop spreadsheet formula injection
    text = str(value)
    return "'" + text if text.startswith(("=", "+", "-", "@")) else text

def handler(event, _):
    if not allowed(event):
        return reply(403, {"error": "Not allowed"})
    first = {}
    for s in sorted(scan_all("SCANLOGS_TABLE"), key=lambda s: s["scannedAt"]):
        if s.get("result") == "ok":
            first.setdefault(s["passId"], s)

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["name", "id", "time (UTC)", "scanner"])
    for s in first.values():
        who = person(s["passId"])
        writer.writerow(map(safe, [who["name"], who["studentId"], s["scannedAt"], s["scannerId"]]))

    bucket, key = os.environ["EXPORT_BUCKET"], f"exports/{int(time.time())}.csv"
    s3.put_object(Bucket=bucket, Key=key, Body=out.getvalue().encode("utf-8-sig"), ContentType="text/csv")
    url = s3.generate_presigned_url("get_object", Params={"Bucket": bucket, "Key": key}, ExpiresIn=3600)
    ses.send_email(
        Source=os.environ["SES_FROM"],
        Destination={"ToAddresses": os.environ["FACULTY_EMAILS"].split(",")},
        Message={"Subject": {"Data": "Gate Pass attendance"},
                 "Body": {"Text": {"Data": f"{len(first)} attendees. Download within 1 hour:\n{url}"}}})
    return reply(200, {"count": len(first)})
