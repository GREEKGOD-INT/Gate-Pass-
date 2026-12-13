"""GET /headcount and GET /flags"""
from collections import defaultdict
from common import table, query_all, reply, allowed

WINDOW, LIMIT = 60, 3  # 3+ different passes from one attendee device within 60 s

def flags_for(scans, dupes):
    flags = []
    def add(kind, message, time):
        flags.append({"type": kind, "message": message, "time": int(time)})

    devices, passes, repeats = defaultdict(list), defaultdict(list), defaultdict(list)
    for s in scans + dupes:
        passes[s["passId"]].append(s)
    for s in scans:
        if s.get("deviceId"):
            devices[s["deviceId"]].append((int(s["scanTime"]), s["passId"]))
    for d in dupes:
        repeats[d["passId"]].append(int(d["scanTime"]))

    for device, hits in devices.items():
        hits.sort()
        for t, _ in hits:
            ids = {p for u, p in hits if t <= u <= t + WINDOW}
            if len(ids) >= LIMIT:
                add("Possible proxy", f"Device {device} checked in {len(ids)} passes within {WINDOW} s", t)
                break
    for pass_id, times in repeats.items():
        add("Duplicate attempt", f"Pass {pass_id} was tried again {len(times)} time(s)", max(times))
    for pass_id, rows in passes.items():
        scanners = sorted({r["scannerId"] for r in rows})
        if len(scanners) > 1:
            add("Two scanners", f"Pass {pass_id} scanned at {', '.join(scanners)}",
                max(r["scanTime"] for r in rows))
    return sorted(flags, key=lambda f: -f["time"])

def handler(event, _):
    if not allowed(event):
        return reply(403, {"error": "Not allowed"})
    event_id = (event.get("queryStringParameters") or {}).get("eventId")
    if not event_id:
        return reply(400, {"error": "eventId is required"})
    scans = query_all("SCANLOGS_TABLE", event_id)
    path = event.get("rawPath") or event.get("path", "")
    if path.endswith("/flags"):
        return reply(200, {"flags": flags_for(scans, query_all("DUPLICATES_TABLE", event_id))})

    head = table("HEADCOUNT_TABLE").get_item(Key={"eventId": event_id}).get("Item", {})
    recent = sorted(scans, key=lambda s: s["scanTime"], reverse=True)[:10]
    return reply(200, {"count": len(head.get("passIds", [])), "recent": [
        {"scanId": s["scanId"], "name": s.get("name", s["passId"]),
         "scannerId": s["scannerId"], "scanTime": int(s["scanTime"])} for s in recent]})
